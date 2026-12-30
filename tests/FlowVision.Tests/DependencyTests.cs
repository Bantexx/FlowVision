using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FlowVision.Application;
using FlowVision.Domain;
using FlowVision.WebApi.Infrastructure;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

public sealed class DependencyTests
{
    [Fact]
    public async Task DependenciesUseTheModelAndTheSelectedSnapshot()
    {
        var draft = Project.Create("Payments");
        var overview = draft.AddDiagram("Overview");
        var calls = draft.AddDiagram("Calls");
        var payments = draft.AddComponent("Payments", null, null, overview.Id);
        var child = draft.AddComponent("Worker", null, payments.Id, null);
        var nested = draft.AddComponent("Sender", null, child.Id, null);
        var caller = draft.AddComponent("Checkout", null, null, calls.Id);
        var block = draft.AddBlock("Ledger", null);
        draft.AssignBlock(payments.Id, block.Id);
        draft.Place(calls.Id, payments.Id, 100, 100);
        draft.Place(overview.Id, caller.Id, 200, 100);
        var request = draft.AddRelationship(calls.Id, caller.Id, payments.Id, "Pay", RelationshipProtocol.Http);
        draft.ShowRelationship(overview.Id, request.Id);
        var status = draft.AddRelationship(calls.Id, caller.Id, payments.Id, "Status", RelationshipProtocol.Grpc);
        var hidden = draft.AddRelationship(calls.Id, nested.Id, block.Id, "Post");
        draft.HideRelationship(calls.Id, hidden.Id);
        var internalLink = draft.AddRelationship(calls.Id, child.Id, nested.Id, "Send");

        var version = Guid.NewGuid();
        var snapshot = JsonSerializer.Deserialize<Project>(JsonSerializer.Serialize(draft))!;
        draft.HideRelationship(overview.Id, request.Id);
        draft.HideRelationship(calls.Id, request.Id);
        draft.RemoveRelationship(request.Id);

        using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            builder.UseSetting("MigrateOnStart", "false").ConfigureServices(services =>
            {
                services.AddSingleton<IAccessMode>(new OpenAccess());
                services.AddSingleton<IProjectStore>(new ReadStore(draft, snapshot, version));
            }));
        using var http = factory.CreateClient();
        var path = $"/api/projects/{draft.Id}/dependencies";
        var direct = await http.GetFromJsonAsync<JsonElement>($"{path}/component/{payments.Id}?version={version}");
        var incoming = direct.GetProperty("incoming").EnumerateArray().ToArray();
        Assert.Equal(new[] { request.Id, status.Id }.Order(), incoming.Select(RelationshipId).Order());
        var pay = incoming.Single(item => RelationshipId(item) == request.Id);
        Assert.Equal("Http", pay.GetProperty("relationship").GetProperty("protocol").GetString());
        Assert.Equal(new[] { overview.Id, calls.Id }.Order(),
            pay.GetProperty("diagrams").EnumerateArray().Select(map => map.GetProperty("id").GetGuid()).Order());
        Assert.Empty(direct.GetProperty("outgoing").EnumerateArray());

        var composition = await http.GetFromJsonAsync<JsonElement>($"{path}/component/{payments.Id}?includeContents=true");
        Assert.Equal(status.Id, RelationshipId(Assert.Single(composition.GetProperty("incoming").EnumerateArray())));
        var outgoing = Assert.Single(composition.GetProperty("outgoing").EnumerateArray());
        Assert.Equal(hidden.Id, RelationshipId(outgoing));
        Assert.Equal(nested.Id, outgoing.GetProperty("relationship").GetProperty("sourceId").GetGuid());
        Assert.True(outgoing.GetProperty("relationship").GetProperty("targetIsBlock").GetBoolean());
        Assert.Empty(outgoing.GetProperty("diagrams").EnumerateArray());

        var worker = await http.GetFromJsonAsync<JsonElement>($"{path}/component/{child.Id}");
        Assert.Equal(internalLink.Id, RelationshipId(Assert.Single(worker.GetProperty("outgoing").EnumerateArray())));
        var ledger = await http.GetFromJsonAsync<JsonElement>($"{path}/block/{block.Id}?includeContents=true");
        Assert.Equal(hidden.Id, RelationshipId(Assert.Single(ledger.GetProperty("incoming").EnumerateArray())));
        Assert.Empty(ledger.GetProperty("outgoing").EnumerateArray());
        Assert.Equal(HttpStatusCode.NotFound, (await http.GetAsync($"{path}/block/{payments.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await http.GetAsync($"{path}/component/{payments.Id}?version={Guid.NewGuid()}")).StatusCode);
    }

    private static Guid RelationshipId(JsonElement item) => item.GetProperty("relationship").GetProperty("id").GetGuid();

    private sealed class OpenAccess : IAccessMode
    {
        public Task<bool> RequiresSignIn(CancellationToken ct) => Task.FromResult(false);
    }

    private sealed class ReadStore(Project draft, Project snapshot, Guid versionId) : IProjectStore
    {
        public Task<Project?> Read(Guid id, Guid? version, CancellationToken ct) =>
            Task.FromResult<Project?>(id != draft.Id ? null : version is null ? draft : version == versionId ? snapshot : null);
        public Task<ProjectSummary[]> List(CancellationToken ct) => throw new NotSupportedException();
        public Task Add(Project project, CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> Save(Project project, int expectedRevision, CancellationToken ct) => throw new NotSupportedException();
        public Task<VersionSummary[]> Versions(Guid id, CancellationToken ct) => throw new NotSupportedException();
        public Task<bool> Publish(Project snapshot, VersionSummary version, CancellationToken ct) => throw new NotSupportedException();
    }
}
