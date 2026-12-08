namespace FlowVision.Domain;

public sealed partial class Project
{
    /// <summary>Enables explicit architectural types and view rules for the entire project.</summary>
    public bool IsC4 { get; init; }

    /// <summary>Finds or creates the primary composition view of an element.</summary>
    public Diagram OpenDetail(Guid id)
    {
        var owner = Component(id);
        var kind = IsC4 ? DetailKind(owner) : (C4ViewKind?)null;
        return OpenPrimaryView(owner, kind);
    }

    /// <summary>Finds or creates the primary context view of a system.</summary>
    public Diagram OpenContext(Guid id)
    {
        var owner = Component(id);
        Require(IsC4 && owner.C4Type == C4Type.System, "Контекст доступен для системы C4.");
        return OpenPrimaryView(owner, C4ViewKind.SystemContext);
    }

    /// <summary>Chooses which card details a view shows. The setting belongs to the map and is shared with its readers.</summary>
    public Diagram SetViewDisplay(Guid id, bool statuses, bool technologies)
    {
        var diagram = Diagram(id);
        var updated = diagram with { ShowStatuses = statuses, ShowTechnologies = technologies };
        Diagrams[Diagrams.IndexOf(diagram)] = updated;
        return updated;
    }

    /// <summary>Moves an object to a new owner and reports the views and flows that reference it.</summary>
    public ComponentMove MoveComponent(Guid id, Guid parentId)
    {
        var before = Component(id);
        var related = Placements.Where(card => card.ComponentId == id).Select(card => card.DiagramId).ToHashSet();
        var cardsBefore = Placements.ToHashSet();
        var edited = EditComponent(id, before.Name, before.Description, parentId);
        related.UnionWith(cardsBefore.Except(Placements).Select(card => card.DiagramId));
        related.UnionWith(Placements.Where(card => card.ComponentId == id).Select(card => card.DiagramId));
        var maps = Diagrams.Where(map => related.Contains(map.Id) || map.ScopeId == id ||
            map.ScopeId == parentId || (before.ParentId.HasValue && map.ScopeId == before.ParentId)).ToArray();
        var links = Relationships.Where(link => link.SourceId == id || link.TargetId == id).Select(link => link.Id).ToHashSet();
        var flows = Flows.Where(flow => flow.OwnerId == id || flow.Steps.Any(links.Contains)).ToArray();
        return new(edited, maps, flows);
    }

    private Diagram OpenPrimaryView(Component owner, C4ViewKind? kind)
    {
        var view = Diagrams.Where(map => map.ScopeId == owner.Id && map.ViewKind == kind)
            .OrderByDescending(map => map.IsPrimary).ThenBy(map => map.Id).FirstOrDefault();
        if (view is null) return AddDiagram(IsC4 ? owner.Name : "Состав", owner.Id, kind);
        if (view.IsPrimary) return view;
        var primary = view with { IsPrimary = true };
        Diagrams[Diagrams.IndexOf(view)] = primary;
        return primary;
    }

    /// <summary>Returns the kinds that can be created directly on a C4 view.</summary>
    public static C4Type[] CreationTypes(C4ViewKind? kind) => kind switch
    {
        C4ViewKind.Landscape or C4ViewKind.SystemContext => [C4Type.Person, C4Type.System],
        C4ViewKind.Containers => [C4Type.Application, C4Type.DataStore],
        C4ViewKind.Components or C4ViewKind.ComponentDetail => [C4Type.Component],
        _ => [],
    };

    /// <summary>Explains why an existing element cannot be placed on a view.</summary>
    public string? PlacementRestriction(Diagram map, Component component) => PlacementRestriction(map, component, null);

    private string? PlacementRestriction(Diagram map, Component component, Component? moved)
    {
        Component Element(Guid id) => moved?.Id == id ? moved : Component(id);
        var type = component.C4Type;
        var allowed = map.ViewKind switch
        {
            null => true,
            C4ViewKind.Landscape or C4ViewKind.SystemContext => type is C4Type.Person or C4Type.System,
            C4ViewKind.Containers => type is C4Type.Person or C4Type.System or C4Type.Application or C4Type.DataStore,
            C4ViewKind.Components => type is C4Type.Person or C4Type.System || component.ParentId == map.ScopeId ||
                (type is C4Type.Application or C4Type.DataStore && component.ParentId == Element(map.ScopeId!.Value).ParentId),
            C4ViewKind.ComponentDetail => true,
            _ => false,
        };
        if (map.ScopeId == component.Id && map.ViewKind != C4ViewKind.SystemContext && map.ViewKind is not null)
            return "Владелец уже указан в фокусе карты.";
        if (map.ViewKind == C4ViewKind.ComponentDetail && type == C4Type.Component)
        {
            for (var parent = component.ParentId; parent is Guid id; parent = Element(id).ParentId)
                if (id == map.ScopeId && component.ParentId != id)
                    return "Откройте состав непосредственного родителя компонента.";
        }
        return allowed ? null : "Объект нельзя показать на этом архитектурном уровне.";
    }

    private void ReconcileC4Move(Component previous, Component moved)
    {
        var removals = Placements.Where(card =>
        {
            var map = Diagram(card.DiagramId);
            var element = card.ComponentId == moved.Id ? moved : Component(card.ComponentId);
            return (card.ComponentId == moved.Id && map.ScopeId == previous.ParentId && map.IsPrimary)
                || PlacementRestriction(map, element, moved) is not null;
        }).ToArray();
        var blocked = removals.SelectMany(card =>
        {
            var links = Relationships.Where(link => link.SourceId == card.ComponentId || link.TargetId == card.ComponentId)
                .Select(link => link.Id).ToHashSet();
            return Flows.Where(flow => flow.DiagramId == card.DiagramId && flow.Steps.Any(links.Contains))
                .Select(flow => $"Карта «{Diagram(card.DiagramId).Name}», поток «{flow.Name}»");
        }).Distinct().ToArray();
        if (blocked.Length > 0)
            throw new ModelException("dependencies", "После перемещения шаги потока потеряют видимую связь.", blocked);
        foreach (var card in removals) RemovePlacement(card.DiagramId, card.ComponentId);
    }

    private static C4ViewKind DetailKind(Component owner) => owner.C4Type switch
    {
        C4Type.System => C4ViewKind.Containers,
        C4Type.Application or C4Type.DataStore => C4ViewKind.Components,
        C4Type.Component => C4ViewKind.ComponentDetail,
        _ => throw new ModelException("invalid", "У этого объекта нет карты состава."),
    };

    private static Guid? CreationParent(Diagram map) =>
        map.ViewKind is C4ViewKind.Landscape or C4ViewKind.SystemContext ? null : map.ScopeId;

    private void CheckC4Parent(C4Type? type, Guid? parentId)
    {
        if (!IsC4 && type is null) return;
        var parentType = parentId is Guid id ? Component(id).C4Type : null;
        var allowed = IsC4 && (type switch
        {
            C4Type.Person or C4Type.System => parentId is null,
            C4Type.Application or C4Type.DataStore => parentType == C4Type.System,
            C4Type.Component => parentType is C4Type.Application or C4Type.DataStore or C4Type.Component,
            _ => false,
        });
        Require(allowed, "Архитектурный тип объекта недопустим для этого родителя.");
    }

    private void CheckC4View(Diagram map)
    {
        var focus = map.ScopeId is Guid scope ? Component(scope) : null;
        var allowed = map.ViewKind switch
        {
            null => !IsC4 && map.IsPrimary,
            C4ViewKind.Landscape => IsC4 && focus is null,
            C4ViewKind.SystemContext => IsC4 && focus?.C4Type == C4Type.System,
            _ => IsC4 && focus is not null && DetailKind(focus) == map.ViewKind,
        };
        Require(allowed, $"Некорректный фокус карты «{map.Name}».");
    }

    private void CheckPlacement(Diagram map, Component component)
    {
        if (PlacementRestriction(map, component) is { } restriction)
            throw new ModelException("invalid", restriction);
    }

    private void CheckBlocksEnabled()
    {
        Require(!IsC4, "В проекте C4 используйте состав объектов или теги.");
    }
}
