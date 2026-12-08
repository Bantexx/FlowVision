namespace FlowVision.Domain;

public sealed partial class Project
{
    /// <summary>Checks references and hierarchy after independent edits have been combined.</summary>
    public void ValidateAfterMerge()
    {
        var components = Components.ToDictionary(item => item.Id);
        var blocks = Blocks.Select(item => item.Id).ToHashSet();
        var maps = Diagrams.Select(item => item.Id).ToHashSet();
        var links = Relationships.ToDictionary(item => item.Id);
        var visited = new HashSet<Guid>();
        foreach (var component in Components)
        {
            CheckC4Parent(component.C4Type, component.ParentId);
            Require(component.BlockId is null || blocks.Contains(component.BlockId.Value), $"Удалён блок компонента «{component.Name}».");
            var path = new HashSet<Guid>();
            var cursor = component;
            while (!visited.Contains(cursor.Id))
            {
                Require(path.Add(cursor.Id), $"Цикл в составе компонента «{cursor.Name}».");
                if (cursor.ParentId is not Guid parent) break;
                Require(components.TryGetValue(parent, out var next), $"Удалён родитель компонента «{cursor.Name}».");
                cursor = next!;
            }
            visited.UnionWith(path);
        }

        if (IsC4) Require(Blocks.Count == 0 && BlockPlacements.Count == 0 && BlockSizes.Count == 0,
            "В проекте C4 не должно быть логических блоков.");
        var scopes = new HashSet<(Guid, C4ViewKind?)>();
        var namedViews = new HashSet<(Guid, C4ViewKind?, string)>();
        foreach (var map in Diagrams)
        {
            CheckC4View(map);
            if (map.ScopeId is Guid scope)
                Require((!map.IsPrimary || scopes.Add((scope, map.ViewKind))) &&
                    (!IsC4 || namedViews.Add((scope, map.ViewKind, map.Name.ToUpperInvariant()))),
                    $"Некорректный состав карты «{map.Name}».");
            if (map.ViewKind == C4ViewKind.SystemContext)
                Require(Placements.Any(card => card.DiagramId == map.Id && card.ComponentId == map.ScopeId),
                    $"На карте «{map.Name}» отсутствует система в фокусе.");
        }
        foreach (var placement in Placements)
        {
            Require(maps.Contains(placement.DiagramId) && components.ContainsKey(placement.ComponentId), "Размещение ссылается на удалённую карту или компонент.");
            if (IsC4) CheckPlacement(Diagram(placement.DiagramId), components[placement.ComponentId]);
        }
        foreach (var item in BlockPlacements)
            Require(maps.Contains(item.DiagramId) && blocks.Contains(item.BlockId), "Положение ссылается на удалённую карту или блок.");
        foreach (var item in BlockSizes)
            Require(maps.Contains(item.DiagramId) && blocks.Contains(item.BlockId), "Размер ссылается на удалённую карту или блок.");

        foreach (var link in Relationships)
        {
            RequiredDirection(link.Direction);
            var sourceExists = link.SourceIsBlock ? blocks.Contains(link.SourceId) : components.ContainsKey(link.SourceId);
            var targetExists = link.TargetIsBlock ? blocks.Contains(link.TargetId) : components.ContainsKey(link.TargetId);
            Require(sourceExists && targetExists && link.SourceId != link.TargetId, $"Некорректные участники связи «{link.Name}».");
        }
        var visibleByMap = Visibility.ToLookup(item => item.DiagramId, item => item.RelationshipId);
        foreach (var diagram in visibleByMap)
        {
            Require(maps.Contains(diagram.Key), "Связь отображается на удалённой карте.");
            var present = PresentComponents(diagram.Key);
            foreach (var id in diagram)
            {
                Require(links.TryGetValue(id, out var link), "Карта показывает удалённую связь.");
                Require((link!.SourceIsBlock || present.Contains(link.SourceId)) && (link.TargetIsBlock || present.Contains(link.TargetId)),
                    $"На карте отсутствует участник связи «{link.Name}».");
            }
        }
        var visible = Visibility.ToHashSet();
        foreach (var bend in RelationshipBends)
            Require(visible.Contains(new VisibleRelationship(bend.DiagramId, bend.RelationshipId)), "Траектория относится к скрытой связи.");
        foreach (var style in RelationshipStyles)
        {
            Require(visible.Contains(new VisibleRelationship(style.DiagramId, style.RelationshipId)), "Оформление относится к скрытой связи.");
            CheckRelationshipStyle(style);
        }
        foreach (var flow in Flows)
            Require(maps.Contains(flow.DiagramId) && (flow.OwnerId is null || components.ContainsKey(flow.OwnerId.Value)) &&
                flow.Steps.All(id => visible.Contains(new VisibleRelationship(flow.DiagramId, id))),
                $"Поток «{flow.Name}» ссылается на удалённый объект или скрытую связь.");

        var groups = TagGroups.Select(item => item.Id).ToHashSet();
        var values = TagValues.Select(item => (item.GroupId, item.Id)).ToHashSet();
        Require(TagValues.All(item => groups.Contains(item.GroupId)), "Значение тега относится к удалённой группе.");
        Require(ComponentTags.All(item => components.ContainsKey(item.ObjectId) && values.Contains((item.GroupId, item.ValueId))) &&
            RelationshipTags.All(item => links.ContainsKey(item.ObjectId) && values.Contains((item.GroupId, item.ValueId))),
            "Назначение тега ссылается на удалённый объект или значение.");
        var technologies = Technologies.Select(item => item.Id).ToHashSet();
        Require(ComponentTechnologies.All(item => components.ContainsKey(item.ObjectId) && technologies.Contains(item.TechnologyId)) &&
            RelationshipTechnologies.All(item => links.ContainsKey(item.ObjectId) && technologies.Contains(item.TechnologyId)),
            "Назначение технологии ссылается на удалённый объект или технологию.");
        Require(CodeBindings.All(item => components.ContainsKey(item.ComponentId)), "Привязка к коду относится к удалённому компоненту.");
    }

    private static void Require(bool valid, string message)
    {
        if (!valid) throw new ModelException("invalid", message);
    }
}
