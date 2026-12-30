using System.Diagnostics;
using FlowVision.Actuality;
using FlowVision.Application;
using FlowVision.Domain;
using FlowVision.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Xunit.Abstractions;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Containers;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Hosting;
using Xunit;

public sealed class ApiTests(ITestOutputHelper output) : IAsyncLifetime
{
    private readonly IContainer database = new ContainerBuilder("postgres:17")
        .WithEnvironment("POSTGRES_PASSWORD", "test")
        .WithPortBinding(5432, true)
        .WithWaitStrategy(Wait.ForUnixContainer().UntilCommandIsCompleted("pg_isready", "-h", "127.0.0.1", "-U", "postgres"))
        .Build();
    private WebApplicationFactory<Program> factory = null!;
    private string connection = "";

    public async Task InitializeAsync()
    {
        await database.StartAsync();
        connection = $"Host={database.Hostname};Port={database.GetMappedPublicPort(5432)};Database=postgres;Username=postgres;Password=test;GSS Encryption Mode=Disable";
        factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            builder.UseSetting("ConnectionStrings:FlowVision", connection)
            .UseSetting("MigrateOnStart", "true"));
    }

    public async Task DisposeAsync()
    {
        if (factory is not null) await factory.DisposeAsync();
        await database.DisposeAsync();
    }

    [Fact]
    public async Task AccessFollowsTheAccountAndTheRequestedMap()
    {
        using var secured = factory.WithWebHostBuilder(b => b.UseSetting("Access:AdminPassword", "fixture-admin-password"));
        using var admin = secured.CreateClient();
        using var member = secured.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await member.GetAsync("/api/projects")).StatusCode);
        var actor = Id(await Post(admin, "/api/login", new { login = "admin", password = "fixture-admin-password" }));
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync("/api/admin/users/" + actor, new
        {
            login = "admin", name = "Administrator", admin = false, enabled = true, grants = Array.Empty<object>()
        })).StatusCode);
        var projectId = Id(await Post(admin, "/api/projects", new { name = "Public" }));
        await Post(admin, "/api/projects", new { name = "Private" });
        var path = $"/api/projects/{projectId}";
        var diagramId = Id(await Post(admin, path + "/diagrams", new { name = "One", revision = 0 }));
        var other = Id(await Post(admin, path + "/diagrams", new { name = "Two", revision = 1 }));
        object Account(string level, bool enabled = true, string? password = null) => new
        {
            login = "reader", name = "Reader", admin = false, enabled, password,
            grants = new[] { new { projectId, diagramId, level } }
        };
        var id = Id(await Post(admin, "/api/admin/users", Account("Read", password: "fixture-user-password")));
        await Post(member, "/api/login", new { login = "reader", password = "fixture-user-password" });
        Assert.Single((await member.GetFromJsonAsync<JsonElement>("/api/projects")).EnumerateArray());
        Assert.Single((await member.GetFromJsonAsync<JsonElement>(path)).GetProperty("diagrams").EnumerateArray());
        Assert.Equal(HttpStatusCode.Forbidden, (await member.GetAsync("/api/admin/users")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await member.GetAsync(path + "/export")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await member.GetAsync(path + "/model-context")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await member.GetAsync(path + "/proposals")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await member.PostAsJsonAsync("/api/projects", new { name = "Blocked" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await member.GetAsync(path + "/diagrams/" + other)).StatusCode);
        var map = path + "/diagrams/" + diagramId;
        var rename = new { name = "Renamed", revision = 2 };
        Assert.Equal(HttpStatusCode.Forbidden, (await member.PutAsJsonAsync(map, rename)).StatusCode);
        var user = "/api/admin/users/" + id;
        (await admin.PutAsJsonAsync(user, Account("Edit"))).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Forbidden, (await member.PutAsJsonAsync(path + "/diagrams/" + other, rename)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await member.PostAsJsonAsync(path + "/components",
            new { name = "Shared", diagramId, revision = 2 })).StatusCode);
        (await member.PutAsJsonAsync(map, rename)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Forbidden, (await member.DeleteAsync(map + "?revision=3")).StatusCode);
        (await admin.PutAsJsonAsync(user, Account("Delete"))).EnsureSuccessStatusCode();
        (await member.DeleteAsync(map + "?revision=3")).EnsureSuccessStatusCode();
        Assert.Empty((await member.GetFromJsonAsync<JsonElement>("/api/projects")).EnumerateArray());
        Assert.Equal(HttpStatusCode.Forbidden, (await member.GetAsync(path)).StatusCode);
        (await admin.PutAsJsonAsync(user, new { login = "reader", name = "Reader", enabled = false,
            admin = false, grants = Array.Empty<object>() })).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Unauthorized, (await member.GetAsync(path)).StatusCode);
    }

    [Fact]
    public async Task MapRemainsReadableAndIsScopedToItsProject()
    {
        using var http = factory.CreateClient();
        var project = await Post(http, "/api/projects", new { name = "Payments" });
        var other = await Post(http, "/api/projects", new { name = "Orders" });
        var path = $"/api/projects/{Id(project)}";
        var diagram = await Post(http, path + "/diagrams", new { name = "Overview", revision = 0 });
        using var reopened = factory.CreateClient();
        var result = await reopened.GetFromJsonAsync<JsonElement>(path + $"/diagrams/{Id(diagram)}");
        Assert.Equal("Overview", result.GetProperty("diagram").GetProperty("name").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await http.GetAsync($"/api/projects/{Id(other)}/diagrams/{Id(diagram)}")).StatusCode);
    }

    [Fact]
    public async Task C4ViewsSurvivePublicationAndKeepInvalidEditsOutOfDraft()
    {
        using var http = factory.CreateClient();
        var project = await Post(http, "/api/projects", new { name = "Магазин", isC4 = true });
        var path = $"/api/projects/{Id(project)}";
        var tree = await http.GetFromJsonAsync<JsonElement>(path);
        var landscape = Id(tree.GetProperty("diagrams")[0]);
        var store = Id(await Post(http, path + "/components", new { name = "Магазин", diagramId = landscape, c4Type = "System", revision = 0 }));
        var context = Id(await Post(http, path + $"/components/{store}/context", new { revision = 1 }));
        var containers = Id(await Post(http, path + $"/components/{store}/detail", new { revision = 2 }));
        var api = Id(await Post(http, path + "/components", new { name = "Orders API", diagramId = containers, parentId = store, c4Type = "Application", revision = 3 }));
        var components = Id(await Post(http, path + $"/components/{api}/detail", new { revision = 4 }));
        var checkout = Id(await Post(http, path + "/components", new { name = "Оформление заказа", diagramId = components, parentId = api, c4Type = "Component", revision = 5 }));
        var detail = Id(await Post(http, path + $"/components/{checkout}/detail", new { revision = 6 }));
        await Post(http, path + "/components", new { name = "Резервирование", diagramId = detail, parentId = checkout, c4Type = "Component", revision = 7 });
        var customer = Id(await Post(http, path + "/components", new { name = "Покупатель", diagramId = context, c4Type = "Person", revision = 8 }));

        var rejected = await http.PostAsJsonAsync(path + "/components",
            new { name = "Ошибка", parentId = customer, c4Type = "Application", revision = 9 });
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        var version = Id(await Post(http, path + "/versions", new { name = "C4", revision = 9 }));
        using var reopened = factory.CreateClient();
        var published = await reopened.GetFromJsonAsync<JsonElement>(path + $"/diagrams/{detail}?version={version}");
        Assert.Equal("ComponentDetail", published.GetProperty("diagram").GetProperty("viewKind").GetString());
        Assert.Equal("Резервирование", Assert.Single(published.GetProperty("components").EnumerateArray()).GetProperty("name").GetString());
    }

    [Fact]
    public async Task CragMigrationKeepsBothMapsAndCanRestoreTheLegacyDraft()
    {
        using var http = factory.CreateClient();
        using var archive = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "samples", "crag.json")));
        var path = $"/api/projects/{Id(await Post(http, "/api/projects/import", archive.RootElement))}";
        var tree = await http.GetFromJsonAsync<ProjectTree>(path);
        var before = await http.GetFromJsonAsync<ImportProject>(path + "/export");
        var revision = tree!.Revision;
        var context = Id(await Post(http, path + "/versions", new { name = "Снимок CRAG", revision }));
        var crag = Guid.NewGuid();
        var external = new HashSet<string> { "MCP-клиент", "LLM", "Embedding (TEI)", "Rerank (TEI)", "PaddleOCR-VL", "ONLYOFFICE" };
        var decisions = tree.Components.Select(item => external.Contains(item.Name)
            ? new C4ComponentDecision(item.Id, C4Type.System)
            : new C4ComponentDecision(item.Id,
                item.Kind is ComponentKind.Storage or ComponentKind.Queue ? C4Type.DataStore : C4Type.Application, true, crag)).ToArray();
        var migration = new C4MigrationPlan(Guid.NewGuid(), revision, decisions,
            tree.Blocks.Select(block => new C4BlockDecision(block.Id, BlockMigrationMode.Tag)).ToArray(),
            tree.Diagrams.Select(map => new C4MapDecision(map.Id, C4ViewKind.Containers, crag, map.Name == "Обзор CRAG")).ToArray(),
            [], [new C4NewElement(crag, "CRAG", C4Type.System)]);

        var preview = await Post(http, path + "/c4-migration/preview", migration);
        Assert.Empty(preview.GetProperty("conflicts").EnumerateArray());
        Assert.False((await http.GetFromJsonAsync<ProjectTree>(path))!.IsC4);
        await Post(http, path + "/c4-migration/apply", migration);
        await Post(http, path + "/c4-migration/apply", migration);

        var after = (await http.GetFromJsonAsync<ImportProject>(path + "/export"))!;
        Assert.True(after.IsC4);
        Assert.Equal(32, after.Components!.Length);
        Assert.Equal(55, after.Relationships!.Length);
        Assert.Equal(6, after.TagGroups!.Length);
        Assert.Equal(before!.Placements!.OrderBy(item => (item.Diagram, item.Component)),
            after.Placements!.OrderBy(item => (item.Diagram, item.Component)));
        foreach (var old in before.Relationships!)
        {
            var migrated = after.Relationships.Single(item => item.Key == old.Key);
            Assert.Equal((old.Name, old.Source, old.Target, old.Protocol), (migrated.Name, migrated.Source, migrated.Target, migrated.Protocol));
            Assert.Equal(old.Diagrams!.Order(), migrated.Diagrams!.Order());
        }

        var publication = await http.GetFromJsonAsync<ProjectTree>(path + "?version=" + context);
        Assert.Equal(6, publication!.Blocks.Length);
        var copyPath = $"/api/projects/{Id(await Post(http, "/api/projects/import", after))}";
        var copyTree = (await http.GetFromJsonAsync<ProjectTree>(copyPath))!;
        var copy = (await http.GetFromJsonAsync<ImportProject>(copyPath + "/export"))!;
        Assert.Equal(PortablePlacements(after), PortablePlacements(copy));
        Assert.Equal(PortableLinks(after), PortableLinks(copy));
        var proposal = Id(await Post(http, copyPath + "/proposals", new { name = "Сравнение раскладки", revision = 0 }));
        var copies = copyTree.Diagrams.Select(map => new LayoutRequest(map.Id.ToString())).ToArray();
        var layout = new ModelBatch(Guid.NewGuid(), 0, [], copies);
        var previewUrl = copyPath + $"/proposals/{proposal}/batches/preview";
        var original = await Post(http, previewUrl, layout);
        var layered = await Post(http, previewUrl, layout with
        {
            Layouts = copies.Select(item => item with { KeepExisting = false }).ToArray(),
        });
        var beforeLayout = original.GetProperty("diagnostics").EnumerateArray().ToArray();
        var afterLayout = layered.GetProperty("diagnostics").EnumerateArray().ToArray();
        Assert.Equal(2, beforeLayout.Length);
        Assert.Equal(2, afterLayout.Length);
        Assert.All(afterLayout, map => Assert.Equal(0, map.GetProperty("cardOverlaps").GetInt32()));
        output.WriteLine($"CRAG initial: {original.GetProperty("diagnostics")}");
        output.WriteLine($"CRAG layered: {layered.GetProperty("diagnostics")}");

        await Post(http, path + $"/c4-migration/{migration.OperationId}/restore", new { revision = revision + 1 });
        var restored = await http.GetFromJsonAsync<ProjectTree>(path);
        Assert.False(restored!.IsC4);
        Assert.Equal(revision + 2, restored.Revision);
        Assert.Equal(tree.Blocks.OrderBy(item => item.Id), restored.Blocks.OrderBy(item => item.Id));
        Assert.Equal(tree.Components.OrderBy(item => item.Id), restored.Components.OrderBy(item => item.Id));

        static object[] PortablePlacements(ImportProject document)
        {
            var maps = document.Diagrams!.ToDictionary(item => item.Key!, item => item.Name);
            var elements = document.Components!.ToDictionary(item => item.Key!, item => item.Name);
            return document.Placements!.Select(item => (maps[item.Diagram!], elements[item.Component!], item.X, item.Y))
                .Order().Cast<object>().ToArray();
        }

        static object[] PortableLinks(ImportProject document)
        {
            var maps = document.Diagrams!.ToDictionary(item => item.Key!, item => item.Name);
            var elements = document.Components!.ToDictionary(item => item.Key!, item => item.Name);
            return document.Relationships!.Select(item => (item.Name, elements[item.Source!], elements[item.Target!], item.Protocol,
                string.Join(",", item.Diagrams!.Select(id => maps[id]).Order()))).Order().Cast<object>().ToArray();
        }
    }

    [Fact]
    public async Task RelationshipPresentationSurvivesProposalAndPublishedPortableRoundTrip()
    {
        using var http = factory.CreateClient();
        var path = $"/api/projects/{Id(await Post(http, "/api/projects", new { name = "Две карты", isC4 = true }))}";
        var tree = (await http.GetFromJsonAsync<ProjectTree>(path))!;
        var first = Assert.Single(tree.Diagrams).Id;
        var second = Id(await Post(http, path + "/diagrams", new { name = "Вторая", revision = 0 }));
        var source = Id(await Post(http, path + "/components", new { name = "Клиент", diagramId = first, c4Type = "Person", revision = 1 }));
        var target = Id(await Post(http, path + "/components", new { name = "Система", diagramId = first, c4Type = "System", revision = 2 }));
        await Put(http, path + $"/diagrams/{second}/placements/{source}", new { x = 48, y = 48, revision = 3 });
        await Put(http, path + $"/diagrams/{second}/placements/{target}", new { x = 448, y = 48, revision = 4 });
        var link = Id(await Post(http, path + $"/diagrams/{first}/relationships",
            new { name = "Запрос", sourceId = source, targetId = target, protocol = "Http", revision = 5 }));
        await Put(http, path + $"/diagrams/{second}/relationships/{link}", new { revision = 6 });
        var proposal = Id(await Post(http, path + "/proposals", new { name = "Изменение маршрута", revision = 7 }));
        await Put(http, path + $"/diagrams/{first}/relationships/{link}/style?proposal={proposal}",
            new { shape = "Orthogonal", labelFraction = 0.25, labelOffset = 14, routeOffset = 80, revision = 0 });
        await Put(http, path + $"/relationships/{link}?proposal={proposal}",
            new { name = "Ответ", reverse = true, revision = 1 });
        await Post(http, path + $"/proposals/{proposal}/apply", new { draftRevision = 7, proposalRevision = 2 });
        var published = Id(await Post(http, path + "/versions", new { name = "Публикация", revision = 8 }));
        var firstMap = (await http.GetFromJsonAsync<DiagramView>(path + $"/diagrams/{first}?version={published}"))!;
        var secondMap = (await http.GetFromJsonAsync<DiagramView>(path + $"/diagrams/{second}?version={published}"))!;
        Assert.Equal(Assert.Single(firstMap.Relationships), Assert.Single(secondMap.Relationships));
        Assert.Equal(target, Assert.Single(secondMap.Relationships).SourceId);
        Assert.Equal(0.25, Assert.Single(firstMap.RelationshipStyles!).LabelFraction);
        Assert.Empty(secondMap.RelationshipStyles!);
        var portable = await http.GetFromJsonAsync<ImportProject>(path + $"/export?version={published}");
        var copyPath = $"/api/projects/{Id(await Post(http, "/api/projects/import", portable!))}";
        var copy = (await http.GetFromJsonAsync<ImportProject>(copyPath + "/export"))!;
        Assert.Equal(0.25, Assert.Single(copy.RelationshipStyles!).LabelFraction);
        Assert.Equal(80, Assert.Single(copy.RelationshipStyles!).RouteOffset);
        Assert.Equal(2, Assert.Single(copy.Relationships!).Diagrams!.Length);
    }

    [Fact]
    public async Task MigrationReplacesBlockEndpointsWithoutDiscardingFlowSteps()
    {
        using var http = factory.CreateClient();
        var path = $"/api/projects/{Id(await Post(http, "/api/projects", new { name = "Границы" }))}";
        var map = Id(await Post(http, path + "/diagrams", new { name = "Обзор", revision = 0 }));
        var first = Id(await Post(http, path + "/blocks", new { name = "Первая система", revision = 1 }));
        var second = Id(await Post(http, path + "/blocks", new { name = "Вторая система", revision = 2 }));
        var link = Id(await Post(http, path + $"/diagrams/{map}/relationships",
            new { name = "Передаёт событие", sourceId = first, targetId = second, revision = 3 }));
        await Post(http, path + "/flows", new { name = "Событие", diagramId = map, steps = new[] { link }, revision = 4 });
        var plan = new C4MigrationPlan(Guid.NewGuid(), 5, [],
            [new(first, BlockMigrationMode.Element, Type: C4Type.System), new(second, BlockMigrationMode.Decoration)],
            [new(map, C4ViewKind.Landscape, null)], []);
        var ambiguous = await Post(http, path + "/c4-migration/preview", plan);
        Assert.Single(ambiguous.GetProperty("conflicts").EnumerateArray());
        plan = plan with { Blocks = [new(first, BlockMigrationMode.Element, Type: C4Type.System),
            new(second, BlockMigrationMode.Element, Type: C4Type.System)] };
        var stale = await http.PostAsJsonAsync(path + "/c4-migration/apply", plan with { Revision = 4 });
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        await Post(http, path + "/c4-migration/apply", plan);
        var updated = (await http.GetFromJsonAsync<DiagramView>(path + $"/diagrams/{map}"))!;
        Assert.Equal(link, Assert.Single(Assert.Single(updated.Flows).Steps));
        var relationship = Assert.Single(updated.Relationships);
        Assert.Equal((first, second, false, false),
            (relationship.SourceId, relationship.TargetId, relationship.SourceIsBlock, relationship.TargetIsBlock));
        Assert.Equal(2, updated.Placements.Length);
    }

    [Fact]
    public async Task ViewDisplaySettingsBelongToTheMapAndSurvivePublicationAndExport()
    {
        using var http = factory.CreateClient();
        var path = $"/api/projects/{Id(await Post(http, "/api/projects", new { name = "Display", isC4 = true }))}";
        var tree = (await http.GetFromJsonAsync<ProjectTree>(path))!;
        var map = Assert.Single(tree.Diagrams);
        await Put(http, path + $"/diagrams/{map.Id}/display", new { showStatuses = false, showTechnologies = true, revision = 0 });

        var view = (await http.GetFromJsonAsync<DiagramView>(path + $"/diagrams/{map.Id}"))!;
        Assert.False(view.Diagram.ShowStatuses);
        Assert.True(view.Diagram.ShowTechnologies);
        Assert.Equal(1, view.Revision);

        var version = Id(await Post(http, path + "/versions", new { name = "Display", revision = 1 }));
        var published = (await http.GetFromJsonAsync<DiagramView>(path + $"/diagrams/{map.Id}?version={version}"))!;
        Assert.False(published.Diagram.ShowStatuses);
        Assert.True(published.Diagram.ShowTechnologies);

        var exported = (await http.GetFromJsonAsync<ImportProject>(path + "/export?version=" + version))!;
        Assert.False(Assert.Single(exported.Diagrams!).ShowStatuses);
        Assert.True(Assert.Single(exported.Diagrams!).ShowTechnologies);
        var copyPath = $"/api/projects/{Id(await Post(http, "/api/projects/import", exported))}";
        var copyTree = (await http.GetFromJsonAsync<ProjectTree>(copyPath))!;
        var copyView = (await http.GetFromJsonAsync<DiagramView>(copyPath + $"/diagrams/{Assert.Single(copyTree.Diagrams).Id}"))!;
        Assert.False(copyView.Diagram.ShowStatuses);
        Assert.True(copyView.Diagram.ShowTechnologies);
    }

    [Fact]
    public async Task MigrationKeepsTheExistingParentAndRetiresEmptyBlocksAsTags()
    {
        using var http = factory.CreateClient();
        var path = $"/api/projects/{Id(await Post(http, "/api/projects", new { name = "Границы и родители" }))}";
        var map = Id(await Post(http, path + "/diagrams", new { name = "Обзор", revision = 0 }));
        var system = Id(await Post(http, path + "/components", new { name = "Магазин", diagramId = map, revision = 1 }));
        var block = Id(await Post(http, path + "/blocks", new { name = "Витрина", revision = 2 }));
        var empty = Id(await Post(http, path + "/blocks", new { name = "Пустой", revision = 3 }));
        var api = Id(await Post(http, path + "/components",
            new { name = "Orders API", parentId = system, blockId = block, revision = 4 }));

        var tree = (await http.GetFromJsonAsync<ProjectTree>(path))!;
        var plan = new C4MigrationPlan(Guid.NewGuid(), tree.Revision,
            [new(system, C4Type.System), new(api, C4Type.Application)],
            [new(block, BlockMigrationMode.Tag), new(empty, BlockMigrationMode.Tag)],
            tree.Diagrams.Select(item => item.ScopeId is Guid scope
                ? new C4MapDecision(item.Id, C4ViewKind.Containers, scope)
                : new C4MapDecision(item.Id, C4ViewKind.Landscape, null)).ToArray(), []);

        var preview = await Post(http, path + "/c4-migration/preview", plan);
        Assert.Empty(preview.GetProperty("conflicts").EnumerateArray());
        await Post(http, path + "/c4-migration/apply", plan);

        var migrated = (await http.GetFromJsonAsync<ProjectTree>(path))!;
        Assert.True(migrated.IsC4);
        Assert.Empty(migrated.Blocks);
        Assert.Equal(new[] { "Витрина", "Пустой" }, migrated.TagGroups.Select(group => group.Name).Order().ToArray());
        Assert.Equal(system, migrated.Components.Single(item => item.Id == api).ParentId);
        Assert.Contains(system, (await http.GetFromJsonAsync<DiagramView>(path + $"/diagrams/{map}"))!
            .Placements.Select(card => card.ComponentId));
        var detail = migrated.Diagrams.Single(item => item.ScopeId == system);
        Assert.Contains(api, (await http.GetFromJsonAsync<DiagramView>(path + $"/diagrams/{detail.Id}"))!
            .Placements.Select(card => card.ComponentId));
    }

    [Fact]
    public async Task MigrationStopsOnAnOpenProposalAndKeepsTheLegacyDraft()
    {
        using var http = factory.CreateClient();
        var path = $"/api/projects/{Id(await Post(http, "/api/projects", new { name = "Открытое предложение" }))}";
        var map = Id(await Post(http, path + "/diagrams", new { name = "Обзор", revision = 0 }));
        var system = Id(await Post(http, path + "/components", new { name = "Магазин", diagramId = map, revision = 1 }));
        await Post(http, path + "/proposals", new { name = "Правка", revision = 2 });

        var tree = (await http.GetFromJsonAsync<ProjectTree>(path))!;
        var plan = new C4MigrationPlan(Guid.NewGuid(), tree.Revision, [new(system, C4Type.System)], [],
            tree.Diagrams.Select(item => new C4MapDecision(item.Id, C4ViewKind.Landscape, null)).ToArray(), []);
        var preview = await Post(http, path + "/c4-migration/preview", plan);
        Assert.Contains(preview.GetProperty("conflicts").EnumerateArray(),
            item => item.GetString()!.Contains("Завершите предложение"));

        using var apply = await http.PostAsJsonAsync(path + "/c4-migration/apply", plan);
        Assert.Equal(HttpStatusCode.Conflict, apply.StatusCode);
        var problem = await apply.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Contains("Правка", problem.GetProperty("dependencies").EnumerateArray().Select(item => item.GetString()));
        Assert.False((await http.GetFromJsonAsync<ProjectTree>(path))!.IsC4);
    }

    [Fact]
    public async Task ModelBatchIsDeterministicAndChangesDraftOnlyAfterProposalApply()
    {
        using var http = factory.CreateClient();
        var path = $"/api/projects/{Id(await Post(http, "/api/projects", new { name = "Магазин агента", isC4 = true }))}";
        var proposal = Id(await Post(http, path + "/proposals", new { name = "Оплата заказа", revision = 0 }));
        var proposalPath = path + $"/proposals/{proposal}";
        var batch = new ModelBatch(Guid.NewGuid(), 0,
        [
            new(ModelCommandKind.CreateElement, "shop", "Магазин", Type: C4Type.System),
            new(ModelCommandKind.CreateElement, "gateway", "Платёжный шлюз", Type: C4Type.System),
            new(ModelCommandKind.CreateView, "context", "Контекст магазина", ViewKind: C4ViewKind.SystemContext, Focus: "shop"),
            new(ModelCommandKind.CreateView, "containers", "Контейнеры магазина", ViewKind: C4ViewKind.Containers, Focus: "shop"),
            new(ModelCommandKind.CreateElement, "api", "Orders API", Type: C4Type.Application, Parent: "shop", View: "containers"),
            new(ModelCommandKind.PlaceElement, View: "context", Element: "gateway"),
            new(ModelCommandKind.PlaceElement, View: "containers", Element: "gateway"),
            new(ModelCommandKind.Connect, "context-payment", "Запрашивает оплату", View: "context", Source: "shop", Target: "gateway"),
            new(ModelCommandKind.Connect, "charge", "Создаёт платёж", View: "containers", Source: "api", Target: "gateway"),
        ], [new("context"), new("containers")]);

        var invalid = await Post(http, proposalPath + "/batches", batch with
        {
            Commands = [.. batch.Commands, new ModelCommand(ModelCommandKind.Connect, "invalid", "Не видна", View: "context", Source: "api", Target: "gateway")],
        });
        Assert.Equal("commands[9]", Assert.Single(invalid.GetProperty("errors").EnumerateArray()).GetProperty("path").GetString());
        Assert.Empty((await http.GetFromJsonAsync<ProjectTree>(path + "?proposal=" + proposal))!.Components);

        var preview = await Post(http, proposalPath + "/batches/preview", batch);
        var staged = await Post(http, proposalPath + "/batches", batch);
        var repeated = await Post(http, proposalPath + "/batches", batch);
        var ids = staged.GetProperty("objects");
        Assert.Equal(preview.GetProperty("objects").GetProperty("gateway").GetGuid(), ids.GetProperty("gateway").GetGuid());
        Assert.Equal(1, repeated.GetProperty("revision").GetInt32());
        Assert.All(staged.GetProperty("diagnostics").EnumerateArray(), map =>
        {
            Assert.Equal(0, map.GetProperty("cardOverlaps").GetInt32());
            Assert.Equal(0, map.GetProperty("labelOverlaps").GetInt32());
        });
        var view = ids.GetProperty("containers").GetGuid();
        var api = ids.GetProperty("api").GetGuid();
        var before = (await http.GetFromJsonAsync<DiagramView>(path + $"/diagrams/{view}?proposal={proposal}"))!;
        var addConsumer = new ModelBatch(Guid.NewGuid(), 1,
            [new(ModelCommandKind.CreateElement, "web", "Витрина", Type: C4Type.Application, Parent: ids.GetProperty("shop").GetString(), View: view.ToString())],
            [new(view.ToString())]);
        await Post(http, proposalPath + "/batches", addConsumer);
        var after = (await http.GetFromJsonAsync<DiagramView>(path + $"/diagrams/{view}?proposal={proposal}"))!;
        Assert.Equal(before.Placements.Single(card => card.ComponentId == api), after.Placements.Single(card => card.ComponentId == api));
        Assert.Empty((await http.GetFromJsonAsync<ProjectTree>(path))!.Components);

        await Post(http, proposalPath + "/apply", new { draftRevision = 0, proposalRevision = 2 });
        var final = (await http.GetFromJsonAsync<ProjectTree>(path))!;
        Assert.Equal(4, final.Components.Length);
        Assert.Single(final.Components, item => item.Name == "Платёжный шлюз");
    }

    [Fact]
    public async Task ConcurrentEditsPreserveTheWinnerAndPublishedState()
    {
        using var first = factory.CreateClient();
        using var second = factory.CreateClient();
        var path = $"/api/projects/{Id(await Post(first, "/api/projects", new { name = "Workspace" }))}";
        var diagram = Id(await Post(first, path + "/diagrams", new { name = "Overview", revision = 0 }));
        var component = Id(await Post(first, path + "/components", new { name = "Original", diagramId = diagram, revision = 1 }));
        var version = Id(await Post(first, path + "/versions", new { name = "Baseline", revision = 2 }));
        var resource = path + $"/components/{component}";
        var results = await Task.WhenAll(
            first.PutAsJsonAsync(resource, new { name = "First", revision = 2 }),
            second.PutAsJsonAsync(resource, new { name = "Second", revision = 2 }));
        Assert.Single(results, result => result.IsSuccessStatusCode);
        Assert.Single(results, result => result.StatusCode == HttpStatusCode.Conflict);
        var history = await first.GetFromJsonAsync<JsonElement>(path + $"/diagrams/{diagram}?version={version}");
        Assert.Equal("Original", history.GetProperty("components")[0].GetProperty("name").GetString());
    }

    [Fact]
    public async Task MigrationPreservesExistingGraphAndStepOrder()
    {
        var options = new DbContextOptionsBuilder<FlowDatabase>().UseNpgsql(connection).Options;
        await using var database = new FlowDatabase(options);
        await database.GetService<IMigrator>().MigrateAsync("20261204000100_Projects");
        var project = Project.Create("Existing project");
        var map = project.AddDiagram("Overview");
        var source = project.AddComponent("Source", null, null, map.Id);
        var target = project.AddComponent("Target", null, null, map.Id);
        var first = project.AddRelationship(map.Id, source.Id, target.Id, "Request");
        var second = project.AddRelationship(map.Id, target.Id, source.Id, "Response");
        project.SaveFlow(null, "Flow", map.Id, target.Id, [second.Id, first.Id]);
        var document = JsonSerializer.Serialize(new
        {
            Schema = 1,
            Project = new { project.Id, project.Name, project.Revision, project.Components, project.Diagrams,
                project.Placements, project.Relationships, project.Visibility, project.Flows }
        });
        var version = Guid.NewGuid();
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "Drafts" VALUES ({project.Id}, {project.Name}, {project.Revision}, CAST({document} AS jsonb));
            INSERT INTO "Publications" ("Id", "ProjectId", "Name", "Revision", "PublishedAt", "Document")
            VALUES ({version}, {project.Id}, 'Legacy', {project.Revision}, {DateTimeOffset.UtcNow}, CAST({document} AS jsonb));
            """);

        using var http = factory.CreateClient();
        var view = await http.GetFromJsonAsync<JsonElement>($"/api/projects/{project.Id}/diagrams/{map.Id}");
        var flow = view.GetProperty("flows")[0];
        Assert.Equal(target.Id, flow.GetProperty("ownerId").GetGuid());
        Assert.Equal(new[] { second.Id, first.Id }, flow.GetProperty("steps").EnumerateArray().Select(step => step.GetGuid()));
        Assert.Equal(2, view.GetProperty("placements").GetArrayLength());
        var history = await http.GetFromJsonAsync<ProjectTree>($"/api/projects/{project.Id}?version={version}");
        Assert.Equal(project.Revision, history!.Revision);
        Assert.Empty(history.TagGroups);
        Assert.Empty(history.Technologies);
        Assert.Equal(new[] { source.Id, target.Id }.Order(), history.Components.Select(item => item.Id).Order());
    }

    [Fact]
    public async Task FailedRelationalWriteRollsBackTheRevisionAndAllRows()
    {
        using var http = factory.CreateClient();
        await using var scope = factory.Services.CreateAsyncScope();
        var store = scope.ServiceProvider.GetRequiredService<IProjectStore>();
        var project = Project.Create("Atomic");
        await store.Add(project, default);
        project.AddDiagram("Valid map");
        project.Placements.Add(new Placement(Guid.NewGuid(), Guid.NewGuid(), 3, 5));
        project.Revision = 1;

        await Assert.ThrowsAsync<Npgsql.PostgresException>(() => store.Save(project, 0, default));
        var tree = await http.GetFromJsonAsync<ProjectTree>($"/api/projects/{project.Id}");
        Assert.Equal(0, tree!.Revision);
        Assert.Empty(tree.Diagrams);
    }

    [Theory]
    [InlineData(30, 3, 3, 390)]
    [InlineData(50, 5, 8, 2300)]
    public async Task OpensTwoLevelsAndPublishesTheDocumentedProjectSizes(int services, int children, int leaves, int size)
    {
        using var http = factory.CreateClient();
        await using var scope = factory.Services.CreateAsyncScope();
        var store = scope.ServiceProvider.GetRequiredService<IProjectStore>();
        var project = Project.Create($"Profile {size}");
        await store.Add(project, default);
        var overview = project.AddDiagram("Overview");
        var roots = new List<Component>();
        for (var i = 0; i < services; i++)
        {
            var root = project.AddComponent($"Service {i}", null, null, overview.Id);
            roots.Add(root);
            for (var j = 0; j < children; j++)
            {
                var child = project.AddComponent($"Component {j}", null, root.Id, null);
                for (var k = 0; k < leaves; k++)
                    project.AddComponent($"Leaf {k}", null, child.Id, null);
            }
        }
        for (var i = 0; i < roots.Count; i++)
            project.AddRelationship(overview.Id, roots[i].Id, roots[(i + 1) % roots.Count].Id, $"Link {i}");
        project.Revision = 1;
        Assert.True(await store.Save(project, 0, default));

        var firstChild = project.Components.First(c => c.ParentId == roots[0].Id);
        var detail = project.Diagrams.Single(map => map.ScopeId == roots[0].Id);
        var inner = project.Diagrams.Single(map => map.ScopeId == firstChild.Id);
        var timer = Stopwatch.StartNew();
        var route = $"/api/projects/{project.Id}";
        async Task MeasureMap(Guid mapId, int count, string query = "")
        {
            timer.Restart();
            var map = await http.GetFromJsonAsync<DiagramView>($"{route}/diagrams/{mapId}{query}");
            output.WriteLine($"{size} components: map with {count} placements in {timer.ElapsedMilliseconds} ms");
            Assert.Equal(count, map!.Placements.Length);
        }

        await MeasureMap(overview.Id, services);
        await MeasureMap(detail.Id, children);
        await MeasureMap(inner.Id, leaves);
        var tree = await http.GetFromJsonAsync<ProjectTree>(route);
        Assert.Equal(size, tree!.Components.Length);

        timer.Restart();
        var snapshot = await Post(http, route + "/versions", new { name = "Baseline", revision = 1 });
        output.WriteLine($"{size} components: publication in {timer.ElapsedMilliseconds} ms");
        await MeasureMap(overview.Id, services, $"?version={Id(snapshot)}");
    }
    [Fact]
    public async Task ProfilesBlocksNestedLinksAndMapDeletionRoundTrip()
    {
        using var http = factory.CreateClient();
        var project = await Post(http, "/api/projects", new { name = "Profile" });
        var path = $"/api/projects/{Id(project)}";
        var map = await Post(http, path + "/diagrams", new { name = "Overview", revision = 0 });
        var overview = Id(map);
        var service = await Post(http, path + "/components", new { name = "Payment", diagramId = overview, revision = 1 });
        var receive = await Post(http, path + "/components", new { name = "Receive", parentId = Id(service), revision = 2 });
        var verify = await Post(http, path + "/components", new { name = "Verify", parentId = Id(service), revision = 3 });
        var block = await Post(http, path + "/blocks", new { name = "Payments", revision = 4 });
        var scheduled = await Post(http, path + "/components",
            new { name = "Queue", kind = "Queue", status = "Planned", blockId = Id(block), revision = 5 });

        using var edited = await http.PutAsJsonAsync(path + "/components/" + Id(service),
            new { name = "Payment", kind = "Gateway", status = "Deprecated", blockId = Id(block), revision = 6 });
        Assert.True(edited.IsSuccessStatusCode, await edited.Content.ReadAsStringAsync());

        var link = await Post(http, path + $"/diagrams/{overview}/relationships",
            new { name = "check", sourceId = Id(receive), targetId = Id(verify), revision = 7 });

        var tree = await http.GetFromJsonAsync<ProjectTree>(path);
        Assert.Equal(ComponentKind.Gateway, tree!.Components.Single(component => component.Id == Id(service)).Kind);
        Assert.Equal(ComponentStatus.Deprecated, tree.Components.Single(component => component.Id == Id(service)).Status);
        Assert.Equal(Id(block), tree.Components.Single(component => component.Id == Id(service)).BlockId);
        Assert.Equal(Id(block), tree.Components.Single(component => component.Id == Id(scheduled)).BlockId);
        Assert.Equal(ComponentKind.Queue, tree.Components.Single(component => component.Id == Id(scheduled)).Kind);
        Assert.Equal(ComponentStatus.Planned, tree.Components.Single(component => component.Id == Id(scheduled)).Status);
        Assert.Equal("Payments", Assert.Single(tree.Blocks).Name);

        var view = await http.GetFromJsonAsync<DiagramView>(path + $"/diagrams/{overview}");
        Assert.Contains(view!.Relationships, relationship => relationship.Id == Id(link));
        Assert.Equal(overview, view.RootDiagramId);

        using var deleted = await http.DeleteAsync(path + $"/diagrams/{overview}?revision=8");
        Assert.True(deleted.IsSuccessStatusCode, await deleted.Content.ReadAsStringAsync());

        var after = await http.GetFromJsonAsync<ProjectTree>(path);
        Assert.DoesNotContain(after!.Diagrams, diagram => diagram.Id == overview);
        Assert.Equal(4, after.Components.Length);
        Assert.Single(await http.GetFromJsonAsync<Relationship[]>(path + "/relationships") ?? []);
    }

    [Fact]
    public async Task RelationshipProtocolRoundTripsAndSurvivesARename()
    {
        using var http = factory.CreateClient();
        var project = await Post(http, "/api/projects", new { name = "Calls" });
        var path = $"/api/projects/{Id(project)}";
        var map = Id(await Post(http, path + "/diagrams", new { name = "Calls", revision = 0 }));
        var source = Id(await Post(http, path + "/components", new { name = "Backend", diagramId = map, revision = 1 }));
        var target = Id(await Post(http, path + "/components", new { name = "Access", diagramId = map, revision = 2 }));
        var link = Id(await Post(http, path + $"/diagrams/{map}/relationships",
            new { name = "Search", sourceId = source, targetId = target, protocol = "Grpc", revision = 3 }));

        var view = await http.GetFromJsonAsync<DiagramView>(path + $"/diagrams/{map}");
        Assert.Equal(RelationshipProtocol.Grpc, Assert.Single(view!.Relationships).Protocol);

        using var renamed = await http.PutAsJsonAsync(path + "/relationships/" + link, new { name = "Search v2", revision = 4 });
        Assert.True(renamed.IsSuccessStatusCode, await renamed.Content.ReadAsStringAsync());
        var links = await http.GetFromJsonAsync<Relationship[]>(path + "/relationships");
        var renamedLink = Assert.Single(links!);
        Assert.Equal("Search v2", renamedLink.Name);
        Assert.Equal(RelationshipProtocol.Grpc, renamedLink.Protocol);

        using var switched = await http.PutAsJsonAsync(path + "/relationships/" + link,
            new { name = "Search v2", protocol = "Http", revision = 5 });
        Assert.True(switched.IsSuccessStatusCode, await switched.Content.ReadAsStringAsync());
        links = await http.GetFromJsonAsync<Relationship[]>(path + "/relationships");
        Assert.Equal(RelationshipProtocol.Http, Assert.Single(links!).Protocol);
    }

    [Fact]
    public async Task ImportCreatesACallMapAndRejectsUnknownKeys()
    {
        using var http = factory.CreateClient();
        var summary = await Post(http, "/api/projects/import", new
        {
            name = "CRAG",
            blocks = new[] { new { key = "services", name = "Сервисы", color = "#1f5ee8" } },
            diagrams = new[] { new { key = "calls", name = "HTTP · gRPC вызовы" }, new { key = "overview", name = "Обзор CRAG" } },
            components = new[]
            {
                new { key = "frontend", name = "Frontend", description = "Angular UI", parentKey = (string?)null,
                    blockKey = (string?)null, kind = "Interface", status = "Active", diagrams = new[] { "calls", "overview" } },
                new { key = "backend", name = "Backend", description = "HTTP API", parentKey = (string?)null,
                    blockKey = (string?)"services", kind = "Service", status = "Active", diagrams = new[] { "calls", "overview" } },
                new { key = "access", name = "Access", description = "Права", parentKey = (string?)null,
                    blockKey = (string?)"services", kind = "Service", status = "Active", diagrams = new[] { "calls", "overview" } },
            },
            placements = new[]
            {
                new { diagram = "calls", component = "frontend", x = 48.0, y = 48.0 },
                new { diagram = "calls", component = "backend", x = 348.0, y = 48.0 },
                new { diagram = "calls", component = "access", x = 648.0, y = 48.0 },
            },
            relationships = new[]
            {
                new { source = "frontend", target = "backend", name = "GET /api/v1/knowledge-bases", protocol = "Http", diagrams = new[] { "calls" } },
                new { source = "backend", target = "access", name = "ValidatePat", protocol = "Grpc", diagrams = new[] { "calls", "overview" } },
            },
        });

        var path = $"/api/projects/{Id(summary)}";
        var tree = await http.GetFromJsonAsync<ProjectTree>(path);
        Assert.Equal("CRAG", tree!.Name);
        Assert.Equal(3, tree.Components.Length);
        Assert.Equal(2, tree.Diagrams.Length);
        Assert.Equal("Сервисы", Assert.Single(tree.Blocks).Name);

        var callsId = tree.Diagrams.Single(diagram => diagram.Name.StartsWith("HTTP")).Id;
        var calls = await http.GetFromJsonAsync<DiagramView>(path + $"/diagrams/{callsId}");
        Assert.Equal(3, calls!.Placements.Length);
        Assert.Equal(2, calls.Relationships.Length);
        Assert.Contains(calls.Relationships, link => link.Protocol == RelationshipProtocol.Http && link.Name == "GET /api/v1/knowledge-bases");
        Assert.Contains(calls.Relationships, link => link.Protocol == RelationshipProtocol.Grpc && link.Name == "ValidatePat");

        var overview = await http.GetFromJsonAsync<DiagramView>(
            path + $"/diagrams/{tree.Diagrams.Single(diagram => diagram.Name.StartsWith("Обзор")).Id}");
        Assert.Equal(RelationshipProtocol.Grpc, Assert.Single(overview!.Relationships).Protocol);

        using var broken = await http.PostAsJsonAsync("/api/projects/import", new
        {
            name = "Broken",
            components = new[] { new { key = "a", name = "A" } },
            diagrams = new[] { new { key = "map", name = "Map" } },
            relationships = new[] { new { source = "a", target = "missing", name = "Call", protocol = "Grpc" } },
        });
        Assert.Equal(HttpStatusCode.BadRequest, broken.StatusCode);
        var problem = await broken.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("invalid", problem.GetProperty("code").GetString());
    }

    [Fact]
    public async Task RemovingATagValueClearsOnlyDraftAssignments()
    {
        using var http = factory.CreateClient();
        var path = $"/api/projects/{Id(await Post(http, "/api/projects", new { name = "Tags" }))}";
        var map = Id(await Post(http, path + "/diagrams", new { name = "Overview", revision = 0 }));
        var target = Id(await Post(http, path + "/components", new { name = "Payment", diagramId = map, revision = 1 }));
        var caller = Id(await Post(http, path + "/components", new { name = "Portal", diagramId = map, revision = 2 }));
        var link = Id(await Post(http, path + $"/diagrams/{map}/relationships",
            new { name = "Pay", sourceId = caller, targetId = target, revision = 3 }));
        var risk = Id(await Post(http, path + "/tag-groups", new { name = "Risk", revision = 4 }));
        var value = Id(await Post(http, path + $"/tag-groups/{risk}/values", new { name = "High", color = "#bb3344", revision = 5 }));
        var other = Id(await Post(http, path + "/tag-groups", new { name = "Sensitivity", revision = 6 }));
        var wrongGroup = await http.PutAsJsonAsync(path + $"/components/{target}/tags/{other}", new { valueId = value, revision = 7 });
        Assert.Equal(HttpStatusCode.BadRequest, wrongGroup.StatusCode);
        var route = path + $"/components/{target}/tags/{risk}";
        Assert.Equal(HttpStatusCode.Conflict, (await http.PutAsJsonAsync(route, new { valueId = value, revision = 6 })).StatusCode);
        Assert.True((await http.PutAsJsonAsync(route, new { valueId = value, revision = 7 })).IsSuccessStatusCode);
        Assert.True((await http.PutAsJsonAsync(path + $"/relationships/{link}/tags/{risk}", new { valueId = value, revision = 8 })).IsSuccessStatusCode);
        var version = Id(await Post(http, path + "/versions", new { name = "Baseline", revision = 9 }));
        var exported = await http.GetFromJsonAsync<JsonElement>(path + $"/export?version={version}");
        var copyId = Id(await Post(http, "/api/projects/import", exported));
        var copy = await http.GetFromJsonAsync<JsonElement>($"/api/projects/{copyId}");
        var copiedValue = Assert.Single(copy.GetProperty("tagValues").EnumerateArray());
        Assert.Equal("#bb3344", copiedValue.GetProperty("color").GetString());
        Assert.Equal(Id(copiedValue), Assert.Single(copy.GetProperty("componentTags").EnumerateArray()).GetProperty("valueId").GetGuid());
        Assert.Equal(Id(copiedValue), Assert.Single(copy.GetProperty("relationshipTags").EnumerateArray()).GetProperty("valueId").GetGuid());

        Assert.True((await http.DeleteAsync(path + $"/tag-groups/{risk}/values/{value}?revision=9")).IsSuccessStatusCode);
        var draft = await http.GetFromJsonAsync<JsonElement>(path);
        Assert.Empty(draft.GetProperty("tagValues").EnumerateArray());
        Assert.Empty(draft.GetProperty("componentTags").EnumerateArray());
        Assert.Empty(draft.GetProperty("relationshipTags").EnumerateArray());
        var snapshot = await http.GetFromJsonAsync<JsonElement>(path + $"?version={version}");
        Assert.Equal("High", Assert.Single(snapshot.GetProperty("tagValues").EnumerateArray()).GetProperty("name").GetString());
        Assert.Equal(value, Assert.Single(snapshot.GetProperty("componentTags").EnumerateArray()).GetProperty("valueId").GetGuid());
        Assert.Equal(link, Assert.Single(snapshot.GetProperty("relationshipTags").EnumerateArray()).GetProperty("objectId").GetGuid());
    }

    [Fact]
    public async Task TechnologyRenameAppliesToBothUsesAndPreservesPublication()
    {
        using var http = factory.CreateClient();
        var path = $"/api/projects/{Id(await Post(http, "/api/projects", new { name = "Technologies" }))}";
        var map = Id(await Post(http, path + "/diagrams", new { name = "Overview", revision = 0 }));
        var service = Id(await Post(http, path + "/components", new { name = "Payment", diagramId = map, revision = 1 }));
        var caller = Id(await Post(http, path + "/components", new { name = "Portal", diagramId = map, revision = 2 }));
        var link = Id(await Post(http, path + $"/diagrams/{map}/relationships",
            new { name = "Pay", sourceId = caller, targetId = service, revision = 3 }));
        var technology = Id(await Post(http, path + "/technologies",
            new { name = "Kafka", category = "Messaging", documentation = "https://kafka.apache.org/", revision = 4 }));
        foreach (var (kind, id, revision) in new[] { ("components", service, 5), ("relationships", link, 6), ("components", service, 7) })
            Assert.True((await http.PutAsJsonAsync(path + $"/{kind}/{id}/technologies/{technology}", new { revision })).IsSuccessStatusCode);
        var version = Id(await Post(http, path + "/versions", new { name = "Baseline", revision = 8 }));
        var resource = path + $"/technologies/{technology}";
        Assert.True((await http.PutAsJsonAsync(resource, new { name = "Apache Kafka", category = "Messaging", revision = 8 })).IsSuccessStatusCode);

        var draft = await http.GetFromJsonAsync<JsonElement>(resource);
        Assert.Equal("Apache Kafka", draft.GetProperty("technology").GetProperty("name").GetString());
        var uses = draft.GetProperty("uses").EnumerateArray().ToArray();
        Assert.Equal(2, uses.Length);
        Assert.Contains(uses, use => use.GetProperty("id").GetGuid() == service && use.GetProperty("kind").GetString() == "Component");
        Assert.Contains(uses, use => use.GetProperty("id").GetGuid() == link && use.GetProperty("kind").GetString() == "Relationship");
        var snapshot = await http.GetFromJsonAsync<JsonElement>(resource + $"?version={version}");
        Assert.Equal("Kafka", snapshot.GetProperty("technology").GetProperty("name").GetString());
        var exported = await http.GetFromJsonAsync<JsonElement>(path + $"/export?version={version}");
        var copyId = Id(await Post(http, "/api/projects/import", exported));
        var copy = await http.GetFromJsonAsync<JsonElement>($"/api/projects/{copyId}");
        Assert.Equal("Kafka", Assert.Single(copy.GetProperty("technologies").EnumerateArray()).GetProperty("name").GetString());
        Assert.Single(copy.GetProperty("componentTechnologies").EnumerateArray());
        Assert.Single(copy.GetProperty("relationshipTechnologies").EnumerateArray());
    }

    [Fact]
    public async Task RetiringTeamsPreservesArchivedAssignmentsAndAllowsDeletingComponents()
    {
        var options = new DbContextOptionsBuilder<FlowDatabase>().UseNpgsql(connection).Options;
        await using var database = new FlowDatabase(options);
        await database.GetService<IMigrator>().MigrateAsync("20261205000700_ProjectProposals");
        var project = Guid.NewGuid();
        var component = Guid.NewGuid();
        var team = Guid.NewGuid();
        var proposal = Guid.NewGuid();
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "Drafts" ("Id", "Name", "Revision") VALUES ({project}, 'Legacy project', 0);
            INSERT INTO "Components" ("ProjectId", "Id", "Name", "Description", "Kind", "Status")
                VALUES ({project}, {component}, 'Component', '', 'Service', 'Active');
            INSERT INTO "Teams" ("ProjectId", "Id", "Name", "Contact") VALUES ({project}, {team}, 'Team', 'contact@example.test');
            INSERT INTO "ComponentOwners" ("ProjectId", "ComponentId", "TeamId") VALUES ({project}, {component}, {team});
            INSERT INTO "ProjectProposals" ("ProjectId", "Id", "Name", "BaseRevision", "Revision", "BaseDocument", "WorkDocument")
                SELECT "Id", {proposal}, 'Proposal', 0, 0, "Document"::jsonb, "Document"::jsonb
                FROM "DraftGraph" WHERE "Id" = {project};
            """);
        using var http = factory.CreateClient();
        var path = $"/api/projects/{project}";
        Assert.Equal(HttpStatusCode.NotFound, (await http.GetAsync(path + $"/teams/{team}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await http.PutAsJsonAsync(path + $"/components/{component}/owner",
            new { teamId = team, revision = 0 })).StatusCode);
        var draft = await http.GetFromJsonAsync<JsonElement>(path);
        Assert.Equal(0, draft.GetProperty("revision").GetInt32());
        Assert.False(draft.TryGetProperty("teams", out _));
        Assert.False(draft.TryGetProperty("componentOwners", out _));
        using var removed = await http.DeleteAsync(path + $"/components/{component}?revision=0");
        Assert.True(removed.IsSuccessStatusCode, await removed.Content.ReadAsStringAsync());
        Assert.Equal(team, await database.Database.SqlQuery<Guid>($"""
            SELECT "TeamId" AS "Value" FROM "ArchivedComponentOwners"
            WHERE "ProjectId" = {project} AND "ComponentId" = {component}
            """).SingleAsync());
        using var saved = await http.PutAsJsonAsync(path + $"/components/{component}?proposal={proposal}",
            new { name = "Renamed", revision = 0 });
        Assert.True(saved.IsSuccessStatusCode, await saved.Content.ReadAsStringAsync());
        Assert.Equal(team.ToString(), await database.Database.SqlQuery<string>($"""
            SELECT "Data"->'ComponentOwners'->0->>'TeamId' AS "Value" FROM "ArchivedProposalTeams"
            WHERE "ProjectId" = {project} AND "ProposalId" = {proposal}
            """).SingleAsync());
    }

    [Fact]
    public async Task LatePathCheckRemainsWithTheOldBindingAndNotesKeepTheirRevision()
    {
        using var http = factory.CreateClient();
        var project = Id(await Post(http, "/api/projects", new { name = "Actuality" }));
        var path = $"/api/projects/{project}";
        var component = Id(await Post(http, path + "/components", new { name = "Payment", revision = 0 }));
        var resource = path + $"/components/{component}/actuality";
        async Task<Guid> Bind(string file, int revision)
        {
            var response = await http.PutAsJsonAsync(resource + "/binding",
                new { repository = "acme/payments", branch = "main", path = file, revision });
            Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
            return Id(await response.Content.ReadFromJsonAsync<JsonElement>());
        }
        var old = await Bind("old.cs", 1);
        var published = Id(await Post(http, path + "/versions", new { name = "Baseline", revision = 2 }));
        var current = await Bind("new.cs", 2);
        Assert.NotEqual(old, current);
        var note = Id(await Post(http, resource + "/notes", new { text = "Description is outdated", revision = 3 }));
        Assert.True((await http.PutAsJsonAsync(resource + $"/notes/{note}", new { resolution = "Updated description", revision = 3 })).IsSuccessStatusCode);

        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<FlowDatabase>();
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "PathObservations" ("Id", "ProjectId", "ComponentId", "BindingId", "CheckedAt", "Status", "CommitSha")
            VALUES ({Guid.NewGuid()}, {project}, {component}, {old}, {DateTimeOffset.UtcNow}, 'Found', {"6dcb09b5b57875f334f61aebed695e2e4193db5e"})
            """);
        var store = scope.ServiceProvider.GetRequiredService<IActualityStore>();
        var due = Assert.Single(await store.DueChecks(["acme/payments"], DateTimeOffset.UtcNow.AddHours(-1), 8, default));
        Assert.Equal(current, due.BindingId);
        var draft = await http.GetFromJsonAsync<JsonElement>(resource);
        Assert.Equal("new.cs", draft.GetProperty("binding").GetProperty("path").GetString());
        Assert.Equal(JsonValueKind.Null, draft.GetProperty("lastCheck").ValueKind);
        var resolved = Assert.Single(draft.GetProperty("notes").EnumerateArray());
        Assert.Equal(3, resolved.GetProperty("projectRevision").GetInt32());
        Assert.Equal("Updated description", resolved.GetProperty("resolution").GetString());
        var snapshot = await http.GetFromJsonAsync<JsonElement>(resource + $"?version={published}");
        Assert.Equal("old.cs", snapshot.GetProperty("binding").GetProperty("path").GetString());
        Assert.Equal("Found", snapshot.GetProperty("lastCheck").GetProperty("status").GetString());
        Assert.Empty(snapshot.GetProperty("notes").EnumerateArray());
        Assert.Equal(3, (await http.GetFromJsonAsync<ProjectTree>(path))!.Revision);
    }

    [Fact]
    public async Task ProposalsMergeIndependentFieldsAndRequireNewPreviewAfterConcurrentEdit()
    {
        using var http = factory.CreateClient();
        var path = $"/api/projects/{Id(await Post(http, "/api/projects", new { name = "Proposals" }))}";
        var component = Id(await Post(http, path + "/components", new { name = "Original", description = "Base", revision = 0 }));
        var first = Id(await Post(http, path + "/proposals", new { name = "First", revision = 1 }));
        var second = Id(await Post(http, path + "/proposals", new { name = "Second", revision = 1 }));
        var resource = path + $"/components/{component}";
        Assert.True((await http.PutAsJsonAsync(resource + $"?proposal={first}",
            new { name = "First name", description = "Base", revision = 0 })).IsSuccessStatusCode);
        Assert.True((await http.PutAsJsonAsync(resource + $"?proposal={second}",
            new { name = "Second name", description = "New description", revision = 0 })).IsSuccessStatusCode);
        var preview = await http.GetFromJsonAsync<JsonElement>(path + $"/proposals/{second}/preview");
        Assert.Empty(preview.GetProperty("conflicts").EnumerateArray());
        var result = await Post(http, path + $"/proposals/{first}/apply", new { draftRevision = 1, proposalRevision = 1 });
        Assert.Equal(2, result.GetProperty("merge").GetProperty("revision").GetInt32());

        var update = await Post(http, path + $"/proposals/{second}/apply", new { draftRevision = 1, proposalRevision = 1 });
        var updated = update.GetProperty("preview");
        Assert.Equal(2, updated.GetProperty("draftRevision").GetInt32());
        var conflict = Assert.Single(updated.GetProperty("conflicts").EnumerateArray());
        Assert.Equal("Name", conflict.GetProperty("field").GetString());
        var draft = await http.GetFromJsonAsync<ProjectTree>(path);
        Assert.Equal("Base", Assert.Single(draft!.Components).Description);
        var work = await http.GetFromJsonAsync<ProjectTree>(path + $"?proposal={second}");
        Assert.Equal("Second name", Assert.Single(work!.Components).Name);

        var apply = new { draftRevision = 2, proposalRevision = 1,
            resolutions = new Dictionary<string, string> { [conflict.GetProperty("key").GetString()!] = "Current" } };
        var accepted = await Post(http, path + $"/proposals/{second}/apply", apply);
        var repeated = await Post(http, path + $"/proposals/{second}/apply", apply);
        Assert.Equal(3, accepted.GetProperty("merge").GetProperty("revision").GetInt32());
        Assert.Equal(accepted.GetProperty("merge").GetRawText(), repeated.GetProperty("merge").GetRawText());
        var merged = await http.GetFromJsonAsync<ProjectTree>(path);
        Assert.Equal(3, merged!.Revision);
        Assert.Equal("First name", Assert.Single(merged.Components).Name);
        Assert.Equal("New description", Assert.Single(merged.Components).Description);
    }

    [Fact]
    public async Task AFailedProposalCommitRollsBackTheDraftAndLeavesTheProposalOpen()
    {
        using var http = factory.CreateClient();
        var path = $"/api/projects/{Id(await Post(http, "/api/projects", new { name = "Proposal rollback" }))}";
        var component = Id(await Post(http, path + "/components", new { name = "Original", revision = 0 }));
        var proposal = Id(await Post(http, path + "/proposals", new { name = "Rework", revision = 1 }));
        Assert.True((await http.PutAsJsonAsync(path + $"/components/{component}?proposal={proposal}",
            new { name = "Proposed", revision = 0 })).IsSuccessStatusCode);
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<FlowDatabase>();
        await database.Database.ExecuteSqlRawAsync("""
            CREATE FUNCTION abort_merge() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                RAISE EXCEPTION 'Rejected update' USING ERRCODE = '23514';
            END;
            $$;
            CREATE TRIGGER reject_proposal_apply BEFORE UPDATE OF "MergedRevision" ON "ProjectProposals"
            FOR EACH ROW EXECUTE FUNCTION abort_merge();
            """);
        var failed = await http.PostAsJsonAsync(path + $"/proposals/{proposal}/apply", new { draftRevision = 1, proposalRevision = 1 });
        Assert.Equal(HttpStatusCode.BadRequest, failed.StatusCode);
        var draft = await http.GetFromJsonAsync<ProjectTree>(path);
        Assert.Equal(1, draft!.Revision);
        Assert.Equal("Original", Assert.Single(draft.Components).Name);
        var proposals = await http.GetFromJsonAsync<ProposalSummary[]>(path + "/proposals");
        Assert.Null(Assert.Single(proposals!).MergedRevision);
    }

    [Fact]
    public async Task MergingIndependentParentEditsRejectsACycle()
    {
        using var http = factory.CreateClient();
        var path = $"/api/projects/{Id(await Post(http, "/api/projects", new { name = "Hierarchy" }))}";
        var a = Id(await Post(http, path + "/components", new { name = "A", revision = 0 }));
        var b = Id(await Post(http, path + "/components", new { name = "B", revision = 1 }));
        var proposal = Id(await Post(http, path + "/proposals", new { name = "Child", revision = 2 }));
        Assert.True((await http.PutAsJsonAsync(path + $"/components/{a}?proposal={proposal}",
            new { name = "A", parentId = b, revision = 0 })).IsSuccessStatusCode);
        Assert.True((await http.PutAsJsonAsync(path + $"/components/{b}",
            new { name = "B", parentId = a, revision = 2 })).IsSuccessStatusCode);
        var result = await Post(http, path + $"/proposals/{proposal}/apply", new { draftRevision = 3, proposalRevision = 1 });
        Assert.Equal(JsonValueKind.Null, result.GetProperty("merge").ValueKind);
        Assert.Contains("Цикл", result.GetProperty("preview").GetProperty("problem").GetString());
        Assert.Equal(3, (await http.GetFromJsonAsync<ProjectTree>(path))!.Revision);
    }

    private static Guid Id(JsonElement entity) => entity.GetProperty("id").GetGuid();

    private static async Task Put(HttpClient http, string path, object body)
    {
        using var response = await http.PutAsJsonAsync(path, body);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
    }

    private static async Task<JsonElement> Post(HttpClient http, string path, object body)
    {
        using var response = await http.PostAsJsonAsync(path, body);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }
}





