using FlowVision.Domain;

namespace FlowVision.Application;

/// <summary>Coordinates revision-checked commands and view-specific project reads.</summary>
public sealed partial class Projects(IProjectStore store)
{
    public Task<ProjectSummary[]> List(CancellationToken ct) => store.List(ct);

    public async Task<ProjectSummary> Create(string? name, CancellationToken ct, bool c4 = false)
    {
        var project = Project.Create(name, c4);
        await store.Add(project, ct);
        return new(project.Id, project.Name);
    }

    /// <summary>Creates a project from a portable document: blocks, components, maps, cards and links.</summary>
    public async Task<ProjectSummary> Import(ImportProject input, CancellationToken ct)
    {
        if (input.SchemaVersion is not (1 or 2) || input.IsC4 && input.SchemaVersion != 2)
            throw new ModelException("invalid", "Версия формата проекта не поддерживается.");
        var project = Project.Create(input.Name, input.IsC4, startWithLandscape: false);
        var blockIds = new Dictionary<string, Guid>(StringComparer.Ordinal);
        foreach (var block in input.Blocks ?? [])
        {
            var key = RequiredKey(block.Key, blockIds, "блок");
            blockIds.Add(key, project.AddBlock(block.Name, block.Color).Id);
        }

        var componentIds = new Dictionary<string, Guid>(StringComparer.Ordinal);
        var pending = new List<(ImportComponent Item, string Key)>();
        foreach (var component in input.Components ?? [])
        {
            var key = RequiredKey(component.Key, componentIds, "компонент");
            if (pending.Any(item => item.Key == key))
                throw new ModelException("invalid", $"Ключ компонента «{key}» повторяется.");
            pending.Add((component, key));
        }
        if (pending.Count == 0 && !input.ExactLayout) throw new ModelException("invalid", "Добавьте хотя бы один компонент.");

        var placed = new List<(ImportComponent Item, string Key)>();
        while (pending.Count > 0)
        {
            var progressed = false;
            for (var index = pending.Count - 1; index >= 0; index--)
            {
                var (item, key) = pending[index];
                Guid? parentId = null;
                if (!string.IsNullOrWhiteSpace(item.ParentKey))
                {
                    if (!componentIds.TryGetValue(item.ParentKey.Trim(), out var parent)) continue;
                    parentId = parent;
                }
                Guid? blockId = null;
                if (!string.IsNullOrWhiteSpace(item.BlockKey))
                {
                    if (!blockIds.TryGetValue(item.BlockKey.Trim(), out var block))
                        throw new ModelException("invalid", $"Логический блок «{item.BlockKey}» не найден.");
                    blockId = block;
                }
                var created = project.AddComponent(item.Name, item.Description, parentId, null, item.Kind, item.Status, blockId,
                    createDetail: !input.ExactLayout && !input.IsC4, c4Type: item.C4Type);
                componentIds[key] = created.Id;
                placed.Add((item, key));
                pending.RemoveAt(index);
                progressed = true;
            }
            if (!progressed) throw new ModelException("invalid", "Родитель компонента не найден или образует цикл.");
        }

        var diagramIds = new Dictionary<string, Guid>(StringComparer.Ordinal);
        foreach (var diagram in input.Diagrams ?? [])
        {
            var key = RequiredKey(diagram.Key, diagramIds, "карта");
            Guid? scopeId = null;
            if (!string.IsNullOrWhiteSpace(diagram.ScopeKey))
            {
                if (!componentIds.TryGetValue(diagram.ScopeKey.Trim(), out var scope))
                    throw new ModelException("invalid", $"Компонент «{diagram.ScopeKey}» для карты не найден.");
                scopeId = scope;
            }
            diagramIds[key] = project.AddDiagram(diagram.Name, scopeId, diagram.ViewKind, diagram.IsPrimary).Id;
            if (!diagram.ShowStatuses || diagram.ShowTechnologies)
                project.SetViewDisplay(diagramIds[key], diagram.ShowStatuses, diagram.ShowTechnologies);
        }
        if (diagramIds.Count == 0 && !input.ExactLayout) throw new ModelException("invalid", "Добавьте хотя бы одну карту.");
        var defaultDiagram = diagramIds.Values.FirstOrDefault();

        Guid DiagramId(string? key)
        {
            var value = key?.Trim();
            return !string.IsNullOrEmpty(value) && diagramIds.TryGetValue(value, out var id)
                ? id : throw new ModelException("invalid", $"Карта «{key}» не найдена.");
        }

        Guid EndpointId(string? key)
        {
            var value = key?.Trim();
            if (string.IsNullOrEmpty(value)) throw new ModelException("invalid", "Не указан компонент или блок.");
            if (componentIds.TryGetValue(value, out var component)) return component;
            if (blockIds.TryGetValue(value, out var block)) return block;
            throw new ModelException("invalid", $"Компонент или блок «{value}» не найден.");
        }

        var explicitCards = new Dictionary<(Guid DiagramId, Guid ComponentId), ImportPlacement>();
        foreach (var card in input.Placements ?? [])
            explicitCards[(DiagramId(card.Diagram), EndpointId(card.Component))] = card;

        var slots = new Dictionary<Guid, int>();
        foreach (var (item, key) in placed)
        {
            var targets = ImportMaps(item.Diagrams, input.ExactLayout);
            foreach (var target in targets)
            {
                var diagramId = string.IsNullOrWhiteSpace(target) ? defaultDiagram : DiagramId(target);
                var componentId = componentIds[key];
                if (explicitCards.TryGetValue((diagramId, componentId), out var card))
                {
                    project.Place(diagramId, componentId, card.X, card.Y);
                    continue;
                }
                var slot = slots.GetValueOrDefault(diagramId);
                slots[diagramId] = slot + 1;
                project.Place(diagramId, componentId, 48 + slot % 4 * 290, 48 + slot / 4 * 140);
            }
        }
        foreach (var (card, placement) in explicitCards)
            project.Place(card.DiagramId, card.ComponentId, placement.X, placement.Y);

        var tagValues = ImportTags(project, input.TagGroups);
        var technologyIds = new Dictionary<string, Guid>(StringComparer.Ordinal);
        foreach (var item in input.Technologies ?? [])
            technologyIds.Add(RequiredKey(item.Key, technologyIds, "технологии"),
                project.SaveTechnology(null, item.Name, item.Category, item.Documentation).Id);
        foreach (var (component, key) in placed)
        {
            ApplyImportedTags(project, componentIds[key], false, component.Tags, tagValues);
            foreach (var technology in component.Technologies ?? [])
                project.SetTechnology(componentIds[key], false, ResolveKey(technology, technologyIds, "Технология"), true);
            if (component.Implementation is { } implementation)
                project.SaveCodeBinding(componentIds[key], implementation.Repository, implementation.Branch, implementation.Path);
        }

        var relationshipIds = new Dictionary<string, Guid>(StringComparer.Ordinal);
        foreach (var relationship in input.Relationships ?? [])
        {
            var targets = ImportMaps(relationship.Diagrams, input.ExactLayout);
            var sourceId = EndpointId(relationship.Source);
            var targetId = EndpointId(relationship.Target);
            var link = project.AddRelationship(
                targets.Length == 0 ? null : string.IsNullOrWhiteSpace(targets[0]) ? defaultDiagram : DiagramId(targets[0]),
                sourceId, targetId, relationship.Name, relationship.Protocol, relationship.Direction);
            foreach (var key in targets.Skip(1))
                project.ShowRelationship(DiagramId(key), link.Id);
            if (relationship.Key is not null)
                relationshipIds.Add(RequiredKey(relationship.Key, relationshipIds, "связи"), link.Id);
            ApplyImportedTags(project, link.Id, true, relationship.Tags, tagValues);
            foreach (var technology in relationship.Technologies ?? [])
                project.SetTechnology(link.Id, true, ResolveKey(technology, technologyIds, "Технология"), true);
        }
        foreach (var placement in input.BlockPlacements ?? [])
            project.MoveBlock(DiagramId(placement.Diagram), ResolveKey(placement.Block, blockIds, "Блок"), placement.X, placement.Y, 0, 0);
        foreach (var size in input.BlockSizes ?? [])
            project.ResizeBlock(DiagramId(size.Diagram), ResolveKey(size.Block, blockIds, "Блок"), size.Width, size.Height);
        foreach (var bend in input.RelationshipBends ?? [])
            project.BendRelationship(DiagramId(bend.Diagram), ResolveKey(bend.Relationship, relationshipIds, "Связь"), bend.X, bend.Y);
        foreach (var style in input.RelationshipStyles ?? [])
            project.StyleRelationship(DiagramId(style.Diagram), ResolveKey(style.Relationship, relationshipIds, "Связь"),
                style.Shape, style.LabelFraction, style.LabelOffset, style.RouteOffset, style.RouteOffsetEnd);
        foreach (var flow in input.Flows ?? [])
            project.SaveFlow(null, flow.Name, DiagramId(flow.Diagram),
                flow.Owner is null ? null : ResolveKey(flow.Owner, componentIds, "Компонент"),
                flow.Steps?.Select(key => ResolveKey(key, relationshipIds, "Связь")).ToArray());

        if (project.IsC4) project.ValidateAfterMerge();
        await store.Add(project, ct);
        return new(project.Id, project.Name);
    }

    public async Task<ProjectTree> Tree(Guid id, Guid? version, CancellationToken ct) =>
        BuildTree(await Read(id, version, ct));

    /// <summary>Reads model, relationships and optional view from the same stored revision.</summary>
    public async Task<ModelContext> Context(Guid id, Guid? diagramId, Guid? version, CancellationToken ct)
    {
        var project = await Read(id, version, ct);
        return new(BuildTree(project), [.. project.Relationships],
            diagramId is Guid map ? BuildDiagram(project, map) : null);
    }

    private static ProjectTree BuildTree(Project project)
    {
        var names = project.Components.ToDictionary(c => c.Id, c => c.Name);
        var diagrams = project.Diagrams.Select(d =>
            Summary(d, names)).ToArray();
        return new(project.Id, project.Name, project.Revision, [.. project.Components], diagrams, [.. project.Blocks],
            [.. project.TagGroups], [.. project.TagValues], [.. project.ComponentTags], [.. project.RelationshipTags],
            [.. project.Technologies], [.. project.ComponentTechnologies], [.. project.RelationshipTechnologies], project.IsC4);
    }

    public async Task<TechnologyView> Technology(Guid id, Guid technologyId, Guid? version, CancellationToken ct)
    {
        var project = await Read(id, version, ct);
        var technology = project.Technology(technologyId);
        var components = project.ComponentTechnologies.Where(item => item.TechnologyId == technologyId)
            .Select(item => item.ObjectId).ToHashSet();
        var links = project.RelationshipTechnologies.Where(item => item.TechnologyId == technologyId)
            .Select(item => item.ObjectId).ToHashSet();
        var uses = project.Components.Where(item => components.Contains(item.Id))
            .Select(item => new TechnologyUse(item.Id, item.Name, ModelObjectKind.Component))
            .Concat(project.Relationships.Where(item => links.Contains(item.Id))
                .Select(item => new TechnologyUse(item.Id, item.Name, ModelObjectKind.Relationship)))
            .OrderBy(item => item.Kind).ThenBy(item => item.Name, StringComparer.OrdinalIgnoreCase).ThenBy(item => item.Id).ToArray();
        return new TechnologyView(technology, uses);
    }

    public async Task<DiagramView> Diagram(Guid id, Guid diagramId, Guid? version, CancellationToken ct) =>
        BuildDiagram(await Read(id, version, ct), diagramId);

    private static DiagramView BuildDiagram(Project project, Guid diagramId)
    {
        var diagram = project.Diagram(diagramId);
        var placements = project.Placements.Where(p => p.DiagramId == diagramId).ToArray();
        var placed = placements.Select(p => p.ComponentId).ToHashSet();
        var visible = project.Visibility.Where(v => v.DiagramId == diagramId).Select(v => v.RelationshipId).ToHashSet();
        var present = project.PresentEndpoints(diagramId);
        return new(diagram, project.Revision, placements, project.Components.Where(c => placed.Contains(c.Id)).ToArray(),
            project.Relationships.Where(r => visible.Contains(r.Id)).ToArray(),
            project.Relationships.Where(r => !visible.Contains(r.Id) && present.Contains(r.SourceId) && present.Contains(r.TargetId)).ToArray(),
            project.Flows.Where(f => f.DiagramId == diagramId).ToArray(),
            RootDiagram(project, diagram),
            project.BlockPlacements.Where(p => p.DiagramId == diagramId).ToArray(),
            project.BlockSizes.Where(size => size.DiagramId == diagramId).ToArray(),
            project.RelationshipBends.Where(bend => bend.DiagramId == diagramId).ToArray(),
            project.IsC4 ? new C4ViewActions(Project.CreationTypes(diagram.ViewKind),
                diagram.ViewKind == C4ViewKind.SystemContext ? null : diagram.ScopeId,
                project.Components.Where(component => !placed.Contains(component.Id)).Select(component =>
                    new PlacementAction(component.Id, project.PlacementRestriction(diagram, component))).ToArray(),
                placements.Select(card => card.ComponentId).ToArray()) : null,
            project.RelationshipStyles.Where(style => style.DiagramId == diagramId).ToArray());
    }

    public async Task<Relationship[]> Relationships(Guid id, Guid? version, CancellationToken ct) =>
        [.. (await Read(id, version, ct)).Relationships];

    public async Task<string[]> ComponentDependencies(Guid id, Guid componentId, Guid? version, CancellationToken ct) =>
        (await Read(id, version, ct)).ComponentDependencies(componentId);

    /// <summary>Reads dependencies and their map locations from a single project revision.</summary>
    public async Task<DependencyView> Dependencies(Guid id, Guid objectId, bool isBlock, bool includeContents,
        Guid? version, CancellationToken ct)
    {
        var project = await Read(id, version, ct);
        if (isBlock) project.Block(objectId);
        else project.Component(objectId);

        var scope = new HashSet<Guid> { objectId };
        if (includeContents && !isBlock)
        {
            var children = project.Components.ToLookup(component => component.ParentId);
            var queue = new Queue<Guid>();
            queue.Enqueue(objectId);
            while (queue.TryDequeue(out var parent))
                foreach (var child in children[parent])
                    if (scope.Add(child.Id)) queue.Enqueue(child.Id);
        }

        var components = project.Components.ToDictionary(item => item.Id, item => item.Name);
        var diagrams = project.Diagrams.ToDictionary(map => map.Id,
            map => Summary(map, components));
        var blocks = project.Blocks.ToDictionary(item => item.Id, item => item.Name);
        var visibility = project.Visibility.ToLookup(item => item.RelationshipId);
        var incoming = new List<Dependency>();
        var outgoing = new List<Dependency>();
        var undirected = new List<Dependency>();
        foreach (var relationship in project.Relationships.OrderBy(item => item.Name, StringComparer.OrdinalIgnoreCase).ThenBy(item => item.Id))
        {
            var fromScope = relationship.SourceIsBlock == isBlock && scope.Contains(relationship.SourceId);
            var toScope = relationship.TargetIsBlock == isBlock && scope.Contains(relationship.TargetId);
            if (fromScope == toScope) continue;

            var maps = visibility[relationship.Id].Select(item => diagrams[item.DiagramId])
                .OrderBy(map => map.Name, StringComparer.OrdinalIgnoreCase).ThenBy(map => map.Id).ToArray();
            var source = (relationship.SourceIsBlock ? blocks : components)[relationship.SourceId];
            var target = (relationship.TargetIsBlock ? blocks : components)[relationship.TargetId];
            var dependency = new Dependency(relationship, source, target, maps, fromScope ? relationship.TargetId : relationship.SourceId);
            if (relationship.Direction == RelationshipDirection.Undirected) undirected.Add(dependency);
            else
            {
                if (fromScope || relationship.Direction == RelationshipDirection.Bidirectional) outgoing.Add(dependency);
                if (toScope || relationship.Direction == RelationshipDirection.Bidirectional) incoming.Add(dependency);
            }
        }
        return new([.. incoming], [.. outgoing], [.. undirected]);
    }

    public async Task<RelationshipUsage> RelationshipUsage(Guid id, Guid relationshipId, Guid? version, CancellationToken ct)
    {
        var project = await Read(id, version, ct);
        var names = project.Components.ToDictionary(item => item.Id, item => item.Name);
        var maps = project.Visibility.Where(item => item.RelationshipId == relationshipId).Select(item => item.DiagramId).ToHashSet();
        return new(project.RelationshipFlows(relationshipId),
            project.Diagrams.Where(map => maps.Contains(map.Id)).Select(map => Summary(map, names)).ToArray());
    }

    public async Task<T> Change<T>(Guid id, int expected, Func<Project, T> command, CancellationToken ct)
    {
        var project = await Read(id, null, ct);
        if (expected != project.Revision) throw Project.Conflict();
        var result = command(project);
        project.Revision++;
        if (!await store.Save(project, expected, ct)) throw Project.Conflict();
        return result;
    }

    public async Task<VersionSummary[]> Versions(Guid id, CancellationToken ct)
    {
        await Read(id, null, ct);
        return await store.Versions(id, ct);
    }

    public async Task<VersionSummary> Publish(Guid id, int expected, string? name, CancellationToken ct)
    {
        var project = await Read(id, null, ct);
        if (project.Revision != expected) throw Project.Conflict();
        var title = Project.Create(name).Name;
        var version = new VersionSummary(Guid.NewGuid(), title, project.Revision, DateTimeOffset.UtcNow);
        if (!await store.Publish(project, version, ct)) throw Project.Conflict();
        return version;
    }

    private static Guid? RootDiagram(Project project, Diagram diagram)
    {
        if (diagram.ScopeId is not Guid scope) return diagram.Id;
        var root = project.Component(scope);
        while (root.ParentId is Guid parent) root = project.Component(parent);
        return project.Diagrams.Where(d => d.ScopeId is null &&
                project.Placements.Any(p => p.DiagramId == d.Id && p.ComponentId == root.Id))
            .Select(d => (Guid?)d.Id).FirstOrDefault()
            ?? project.Diagrams.FirstOrDefault(d => d.ScopeId is null)?.Id;
    }

    private static DiagramSummary Summary(Diagram diagram, IReadOnlyDictionary<Guid, string> names) =>
        new(diagram.Id, diagram.ViewKind is null && diagram.ScopeId is Guid scope ? names[scope] : diagram.Name,
            diagram.ScopeId, diagram.ViewKind, diagram.IsPrimary);

    private async Task<Project> Read(Guid id, Guid? version, CancellationToken ct) =>
        await store.Read(id, version, ct) ?? throw Project.Missing(version.HasValue ? "Версия" : "Проект");

    private static string RequiredKey(string? key, IReadOnlyDictionary<string, Guid> existing, string resource)
    {
        var value = key?.Trim();
        if (string.IsNullOrEmpty(value) || value.Length > 64)
            throw new ModelException("invalid", $"Укажите ключ {resource} длиной от 1 до 64 символов.");
        if (existing.ContainsKey(value)) throw new ModelException("invalid", $"Ключ {resource} «{value}» повторяется.");
        return value;
    }
}

