using System.Text.Json;
using System.Text.Json.Nodes;
using FlowVision.Domain;

namespace FlowVision.Application;

/// <summary>Previews a conversion on a copy and applies it only against the reviewed revision.</summary>
public sealed class C4Migration(IProjectStore projects, IProposalStore proposals, IC4MigrationStore migrations)
{
    public async Task<C4MigrationReport> Report(Guid id, CancellationToken ct)
    {
        var project = await Draft(id, ct);
        var blocks = project.Blocks.Select(block =>
        {
            var members = project.Components.Where(item => item.BlockId == block.Id).ToArray();
            var memberIds = members.Select(item => item.Id).ToHashSet();
            var incoming = project.Relationships.Where(link => link.TargetIsBlock && link.TargetId == block.Id).ToArray();
            var outgoing = project.Relationships.Where(link => link.SourceIsBlock && link.SourceId == block.Id).ToArray();
            var links = incoming.Concat(outgoing).Select(link => link.Id).ToHashSet();
            return new LegacyBlockReport(block, members, incoming, outgoing,
                project.Placements.Where(card => memberIds.Contains(card.ComponentId)).ToArray(),
                project.BlockPlacements.Where(card => card.BlockId == block.Id).ToArray(),
                project.BlockSizes.Where(size => size.BlockId == block.Id).ToArray(),
                project.Flows.Where(flow => flow.Steps.Any(links.Contains)).ToArray());
        }).ToArray();
        return new(project.Revision, project.IsC4, blocks,
            project.IsC4 ? [] : [.. project.Diagrams], await OpenProposals(id, ct));
    }

    public async Task<C4MigrationPreview> Preview(Guid id, C4MigrationPlan plan, CancellationToken ct)
    {
        var before = await Draft(id, ct);
        if (before.Revision != plan.Revision) throw Project.Conflict();
        var preview = Convert(before, plan);
        var open = await OpenProposals(id, ct);
        return open.Length == 0 ? preview : preview with
        {
            Conflicts = [.. preview.Conflicts, .. open.Select(item => $"Завершите предложение «{item.Name}».")],
        };
    }

    public async Task<C4MigrationReceipt> Apply(Guid id, C4MigrationPlan plan, CancellationToken ct)
    {
        if (await migrations.ReadC4Migration(id, plan.OperationId, ct) is { } previous)
            return SameOperation(previous, plan);
        var before = await Draft(id, ct);
        if (before.Revision != plan.Revision) throw Project.Conflict();
        var open = await OpenProposals(id, ct);
        if (open.Length > 0)
            throw new ModelException("conflict", "Завершите открытые предложения перед переносом.",
                open.Select(item => item.Name).ToArray());
        var preview = Convert(before, plan);
        if (preview.Candidate is not { } after || preview.Conflicts.Length != 0)
            throw new ModelException("invalid", "Исправьте конфликты переноса.", preview.Conflicts);
        if (!await migrations.ApplyC4Migration(before, after, plan, ct))
        {
            if (await migrations.ReadC4Migration(id, plan.OperationId, ct) is { } concurrent)
                return SameOperation(concurrent, plan);
            throw Project.Conflict();
        }
        return new(plan.OperationId, after.Revision, null);
    }

    public async Task<C4MigrationReceipt> Restore(Guid id, Guid operationId, int revision, CancellationToken ct)
    {
        var migration = await migrations.ReadC4Migration(id, operationId, ct) ?? throw Project.Missing("Перенос");
        if (migration.Receipt.RestoredRevision is not null) return migration.Receipt;
        if (migration.Receipt.AppliedRevision != revision || !await migrations.RestoreC4Migration(migration, ct))
            throw new ModelException("conflict", "Восстановление доступно до последующих правок и при закрытых предложениях.");
        return migration.Receipt with { RestoredRevision = revision + 1 };
    }

    private async Task<Project> Draft(Guid id, CancellationToken ct) =>
        await projects.Read(id, null, ct) ?? throw Project.Missing("Проект");

    private async Task<ProposalSummary[]> OpenProposals(Guid id, CancellationToken ct) =>
        (await proposals.List(id, ct)).Where(item => item.MergedRevision is null).ToArray();

    private static C4MigrationReceipt SameOperation(StoredC4Migration stored, C4MigrationPlan plan) =>
        JsonSerializer.Serialize(stored.Plan) == JsonSerializer.Serialize(plan) ? stored.Receipt
            : throw new ModelException("conflict", "Этот ключ переноса уже использован с другими решениями.");

    private static C4MigrationPreview Convert(Project before, C4MigrationPlan plan)
    {
        var conflicts = new List<string>();
        var mapping = new Dictionary<Guid, Guid?>();
        if (before.IsC4 || plan.OperationId == Guid.Empty)
            return new(before.Revision, null, ["Выберите проект прежнего формата и укажите ключ переноса."], mapping);

        var componentRules = Index(plan.Components, item => item.Id, before.Components.Select(item => item.Id), "объекта", conflicts);
        var blockRules = Index(plan.Blocks, item => item.Id, before.Blocks.Select(item => item.Id), "блока", conflicts);
        var mapRules = Index(plan.Maps, item => item.Id, plan.Maps?.Select(item => item.Id) ?? [], "карты", conflicts);
        var endpointRules = Index(plan.Endpoints, item => item.RelationshipId,
            before.Relationships.Where(item => item.SourceIsBlock || item.TargetIsBlock).Select(item => item.Id),
            "связи", conflicts);
        foreach (var item in before.Components.Where(item => !componentRules.ContainsKey(item.Id)))
            conflicts.Add($"Укажите тип объекта «{item.Name}».");
        foreach (var item in before.Blocks.Where(item => !blockRules.ContainsKey(item.Id)))
            conflicts.Add($"Укажите решение для блока «{item.Name}».");
        foreach (var item in before.Diagrams.Where(item => !mapRules.ContainsKey(item.Id)))
            conflicts.Add($"Укажите C4-фокус карты «{item.Name}».");
        if (conflicts.Count > 0) return new(before.Revision, null, [.. conflicts], mapping);

        // Keep all model identities, geometry and metadata while building the candidate in isolation.
        var document = JsonSerializer.SerializeToNode(before)!.AsObject();
        document[nameof(Project.IsC4)] = true;
        var after = document.Deserialize<Project>()!;
        after.Revision++;
        var elements = before.Components.ToDictionary(item => item.Id, item =>
        {
            var rule = componentRules[item.Id];
            return item with { C4Type = rule.Type, BlockId = null, ParentId = rule.Move ? rule.ParentId : item.ParentId };
        });
        foreach (var item in plan.NewElements ?? [])
        {
            var name = item.Name?.Trim() ?? "";
            if (item.Id == Guid.Empty || name.Length is 0 or > 120 || before.Blocks.Any(block => block.Id == item.Id) ||
                before.Relationships.Any(link => link.Id == item.Id) ||
                !elements.TryAdd(item.Id, new Component(item.Id, name, "", item.ParentId, C4Type: item.Type)))
                conflicts.Add($"Некорректный новый объект «{item.Name}» или коллизия ID.");
        }
        foreach (var block in before.Blocks)
        {
            var rule = blockRules[block.Id];
            if (rule.Mode == BlockMigrationMode.Element)
            {
                var elementId = rule.ElementId ?? block.Id;
                mapping.Add(block.Id, elementId);
                if (rule.ElementId is null)
                {
                    if (rule.Type is null || !elements.TryAdd(elementId,
                            new Component(elementId, block.Name, "", rule.ParentId, C4Type: rule.Type)))
                        conflicts.Add($"Укажите тип нового объекта или устраните коллизию ID блока «{block.Name}».");
                }
                else if (!elements.ContainsKey(elementId)) conflicts.Add($"Объект для блока «{block.Name}» не найден.");
                foreach (var id in rule.MoveMembers ?? [])
                {
                    if (!before.Components.Any(item => item.Id == id && item.BlockId == block.Id))
                        conflicts.Add($"Объект {id} не входит в блок «{block.Name}».");
                    else elements[id] = elements[id] with { ParentId = elementId };
                }
            }
            else if (rule.Mode == BlockMigrationMode.Tag)
            {
                mapping.Add(block.Id, null);
                if (after.TagGroups.Any(item => item.Id == block.Id || string.Equals(item.Name, block.Name, StringComparison.OrdinalIgnoreCase)))
                {
                    conflicts.Add($"Группа тега «{block.Name}» уже существует.");
                    continue;
                }
                after.TagGroups.Add(new TagGroup(block.Id, block.Name));
                after.TagValues.Add(new TagValue(block.Id, block.Id, block.Name, block.Color));
                after.ComponentTags.AddRange(before.Components.Where(item => item.BlockId == block.Id)
                    .Select(item => new TagAssignment(item.Id, block.Id, block.Id)));
            }
            else if (rule.Mode == BlockMigrationMode.Decoration) mapping.Add(block.Id, null);
            else conflicts.Add($"Неизвестное решение для блока «{block.Name}».");
        }
        after.Components.Clear();
        after.Components.AddRange(elements.Values);
        after.Blocks.Clear();
        after.BlockPlacements.Clear();
        after.BlockSizes.Clear();
        after.Diagrams.Clear();
        foreach (var rule in mapRules.Values)
        {
            var previous = before.Diagrams.FirstOrDefault(item => item.Id == rule.Id);
            var name = rule.Name?.Trim() ?? previous?.Name ?? "";
            if (name.Length is 0 or > 120) conflicts.Add($"Укажите название карты {rule.Id}.");
            after.Diagrams.Add(new Diagram(rule.Id, name, rule.FocusId, rule.ViewKind, rule.IsPrimary,
                previous?.ShowStatuses ?? true, previous?.ShowTechnologies ?? false));
            after.Placements.RemoveAll(card => card.DiagramId == rule.Id && rule.OmitCards?.Contains(card.ComponentId) == true);
        }

        for (var index = 0; index < after.Relationships.Count; index++)
        {
            var link = after.Relationships[index];
            if (!link.SourceIsBlock && !link.TargetIsBlock) continue;
            var rule = endpointRules.GetValueOrDefault(link.Id);
            var source = link.SourceIsBlock ? rule?.SourceId ?? mapping.GetValueOrDefault(link.SourceId) : link.SourceId;
            var target = link.TargetIsBlock ? rule?.TargetId ?? mapping.GetValueOrDefault(link.TargetId) : link.TargetId;
            if (source is null || target is null || !elements.ContainsKey(source.Value) || !elements.ContainsKey(target.Value))
                conflicts.Add($"Укажите конечные точки связи «{link.Name}».");
            else if (source == target) conflicts.Add($"Концы связи «{link.Name}» совпадают.");
            else after.Relationships[index] = link with { SourceId = source.Value, TargetId = target.Value, SourceIsBlock = false, TargetIsBlock = false };
        }
        if (conflicts.Count > 0) return new(before.Revision, null, [.. conflicts], mapping);

        try
        {
            foreach (var rule in mapRules.Values)
            {
                foreach (var linkId in rule.HideLinks ?? []) after.HideRelationship(rule.Id, linkId);
                if (rule.ViewKind == C4ViewKind.SystemContext && rule.FocusId is Guid focus)
                    ProposeCard(rule.Id, focus, focus);
            }
            foreach (var shown in after.Visibility)
            {
                var old = before.Relationships.Single(link => link.Id == shown.RelationshipId);
                var link = after.Relationships.Single(link => link.Id == shown.RelationshipId);
                if (old.SourceIsBlock) ProposeCard(shown.DiagramId, link.SourceId, old.SourceId);
                if (old.TargetIsBlock) ProposeCard(shown.DiagramId, link.TargetId, old.TargetId);
            }
            after.ValidateAfterMerge();
        }
        catch (ModelException error)
        {
            conflicts.Add(error.Message);
            conflicts.AddRange(error.Dependencies);
        }
        return new(before.Revision, conflicts.Count == 0 ? after : null, [.. conflicts], mapping);

        void ProposeCard(Guid mapId, Guid elementId, Guid originId)
        {
            if (after.Placements.Any(card => card.DiagramId == mapId && card.ComponentId == elementId)) return;
            var frame = before.BlockPlacements.FirstOrDefault(card => card.DiagramId == mapId && card.BlockId == originId);
            var right = after.Placements.Where(card => card.DiagramId == mapId).Select(card => card.X + 290).DefaultIfEmpty(48).Max();
            after.Placements.Add(new Placement(mapId, elementId, frame?.X ?? right, frame?.Y ?? 48));
        }
    }

    private static Dictionary<Guid, T> Index<T>(T[]? items, Func<T, Guid> key, IEnumerable<Guid> allowed,
        string resource, List<string> conflicts)
    {
        var result = new Dictionary<Guid, T>();
        var known = allowed.ToHashSet();
        foreach (var item in items ?? [])
        {
            var id = key(item);
            if (id == Guid.Empty || !known.Contains(id) || !result.TryAdd(id, item))
                conflicts.Add($"Некорректный или повторный ID {resource}: {id}.");
        }
        return result;
    }
}
