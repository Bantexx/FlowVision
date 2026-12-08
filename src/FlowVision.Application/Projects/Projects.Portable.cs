using FlowVision.Domain;

namespace FlowVision.Application;

public sealed partial class Projects
{
    /// <summary>Exports a draft or publication as a portable model document.</summary>
    public async Task<ImportProject> Export(Guid id, Guid? version, CancellationToken ct)
    {
        var project = await Read(id, version, ct);
        var componentTags = project.ComponentTags.ToLookup(tag => tag.ObjectId);
        var relationshipTags = project.RelationshipTags.ToLookup(tag => tag.ObjectId);
        var componentTechnologies = project.ComponentTechnologies.ToLookup(item => item.ObjectId);
        var relationshipTechnologies = project.RelationshipTechnologies.ToLookup(item => item.ObjectId);
        var bindings = project.CodeBindings.ToDictionary(item => item.ComponentId,
            item => new ImportCodeBinding(item.Repository, item.Branch, item.Path));
        var visible = project.Visibility.ToLookup(item => item.RelationshipId);
        var values = project.TagValues.ToLookup(item => item.GroupId);
        return new ImportProject(project.Name,
            project.Blocks.Select(block => new ImportBlock(Key(block.Id), block.Name, block.Color)).ToArray(),
            project.Components.Select(component => new ImportComponent(Key(component.Id), component.Name, component.Description,
                component.ParentId?.ToString("N"), component.BlockId?.ToString("N"), component.Kind, component.Status,
                Tags: ExportTags(componentTags[component.Id]),
                Technologies: componentTechnologies[component.Id].Select(item => Key(item.TechnologyId)).ToArray(),
                Implementation: bindings.GetValueOrDefault(component.Id), C4Type: component.C4Type)).ToArray(),
            project.Diagrams.Select(diagram => new ImportDiagram(Key(diagram.Id), diagram.Name,
                diagram.ScopeId?.ToString("N"), diagram.ViewKind, diagram.IsPrimary,
                diagram.ShowStatuses, diagram.ShowTechnologies)).ToArray(),
            project.Relationships.Select(link => new ImportRelationship(Key(link.SourceId), Key(link.TargetId), link.Name,
                link.Protocol, visible[link.Id].Select(item => Key(item.DiagramId)).ToArray(), Key(link.Id),
                ExportTags(relationshipTags[link.Id]),
                relationshipTechnologies[link.Id].Select(item => Key(item.TechnologyId)).ToArray(), link.Direction)).ToArray(),
            project.Placements.Select(p => new ImportPlacement(Key(p.DiagramId), Key(p.ComponentId), p.X, p.Y)).ToArray(),
            TagGroups: project.TagGroups.Select(group => new ImportTagGroup(Key(group.Id), group.Name,
                values[group.Id].Select(value => new ImportTagValue(Key(value.Id), value.Name, value.Color)).ToArray())).ToArray(),
            ExactLayout: true,
            Flows: project.Flows.Select(flow => new ImportFlow(flow.Name, Key(flow.DiagramId), flow.OwnerId?.ToString("N"),
                flow.Steps.Select(Key).ToArray())).ToArray(),
            BlockPlacements: project.BlockPlacements.Select(p => new ImportBlockPlacement(Key(p.DiagramId), Key(p.BlockId), p.X, p.Y)).ToArray(),
            BlockSizes: project.BlockSizes.Select(s => new ImportBlockSize(Key(s.DiagramId), Key(s.BlockId), s.Width, s.Height)).ToArray(),
            RelationshipBends: project.RelationshipBends.Select(b => new ImportRelationshipBend(Key(b.DiagramId), Key(b.RelationshipId), b.X, b.Y)).ToArray(),
            Technologies: project.Technologies.Select(item => new ImportTechnology(Key(item.Id), item.Name, item.Category, item.Documentation)).ToArray(),
            SchemaVersion: 2, IsC4: project.IsC4,
            RelationshipStyles: project.RelationshipStyles.Select(style => new ImportRelationshipStyle(Key(style.DiagramId),
                Key(style.RelationshipId), style.Shape, style.LabelFraction, style.LabelOffset, style.RouteOffset, style.RouteOffsetEnd)).ToArray());
    }

    private static string Key(Guid id) => id.ToString("N");
    private static ImportTag[] ExportTags(IEnumerable<TagAssignment> assignments) =>
        assignments.Select(tag => new ImportTag(Key(tag.GroupId), Key(tag.ValueId))).ToArray();

    private static string?[] ImportMaps(string[]? maps, bool exactLayout) =>
        maps is { Length: > 0 } ? maps : exactLayout ? [] : new string?[] { null };

    private static Guid ResolveKey(string? key, IReadOnlyDictionary<string, Guid> ids, string resource) =>
        key is not null && ids.TryGetValue(key.Trim(), out var id)
            ? id : throw new ModelException("invalid", $"{resource} «{key}» не найден.");

    private static Dictionary<string, (Guid GroupId, Dictionary<string, Guid> Values)> ImportTags(Project project, ImportTagGroup[]? groups)
    {
        var groupIds = new Dictionary<string, Guid>(StringComparer.Ordinal);
        var result = new Dictionary<string, (Guid GroupId, Dictionary<string, Guid> Values)>(StringComparer.Ordinal);
        foreach (var group in groups ?? [])
        {
            var groupKey = RequiredKey(group.Key, groupIds, "группы тегов");
            var groupId = project.SaveTagGroup(null, group.Name).Id;
            groupIds.Add(groupKey, groupId);
            var values = new Dictionary<string, Guid>(StringComparer.Ordinal);
            foreach (var value in group.Values ?? [])
                values.Add(RequiredKey(value.Key, values, "значения тега"), project.SaveTagValue(groupId, null, value.Name, value.Color).Id);
            result.Add(groupKey, (groupId, values));
        }
        return result;
    }

    private static void ApplyImportedTags(Project project, Guid id, bool relationship, ImportTag[]? tags,
        Dictionary<string, (Guid GroupId, Dictionary<string, Guid> Values)> groups)
    {
        var seen = new HashSet<Guid>();
        foreach (var tag in tags ?? [])
        {
            if (tag.Group is null || !groups.TryGetValue(tag.Group.Trim(), out var group))
                throw new ModelException("invalid", $"Группа тегов «{tag.Group}» не найдена.");
            if (!seen.Add(group.GroupId)) throw new ModelException("invalid", $"Группа тегов «{tag.Group}» назначена дважды.");
            project.SetTag(id, relationship, group.GroupId, ResolveKey(tag.Value, group.Values, "Значение тега"));
        }
    }
}
