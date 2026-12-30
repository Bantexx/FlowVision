namespace FlowVision.Domain;

/// <summary>The consistency boundary for editing and publishing a project.</summary>
public sealed partial class Project
{
    private static readonly string[] BlockPalette =
    [
        "#2f6bff", "#0f9f8f", "#7c5cff", "#d97706", "#e11d48", "#0ea5e9", "#16a34a", "#64748b",
    ];

    public Guid Id { get; init; }
    public string Name { get; init; } = "";
    public int Revision { get; set; }
    public List<Component> Components { get; init; } = [];
    public List<Block> Blocks { get; init; } = [];
    public List<Diagram> Diagrams { get; init; } = [];
    public List<Placement> Placements { get; init; } = [];
    public List<BlockPlacement> BlockPlacements { get; init; } = [];
    public List<BlockSize> BlockSizes { get; init; } = [];
    public List<RelationshipBend> RelationshipBends { get; init; } = [];
    public List<RelationshipStyle> RelationshipStyles { get; init; } = [];
    public List<Relationship> Relationships { get; init; } = [];
    public List<VisibleRelationship> Visibility { get; init; } = [];
    public List<Flow> Flows { get; init; } = [];

    public static Project Create(string? name, bool c4 = false, bool startWithLandscape = true)
    {
        var project = new Project { Id = Guid.NewGuid(), Name = RequiredName(name), IsC4 = c4 };
        if (c4 && startWithLandscape) project.AddDiagram("Ландшафт");
        return project;
    }

    public Diagram AddDiagram(string? name, Guid? scopeId = null, C4ViewKind? viewKind = null, bool primary = true,
        Guid? identity = null)
    {
        var diagram = new Diagram(identity ?? Guid.NewGuid(), RequiredName(name), scopeId,
            viewKind ?? (IsC4 ? C4ViewKind.Landscape : null), primary);
        Require(identity is null || !Diagrams.Any(item => item.Id == identity), "ID карты уже используется.");
        CheckC4View(diagram);
        if (scopeId is not null && Diagrams.Any(map => map.ScopeId == scopeId && map.ViewKind == diagram.ViewKind &&
            (primary && map.IsPrimary || IsC4 && string.Equals(map.Name, diagram.Name, StringComparison.OrdinalIgnoreCase))))
            throw new ModelException("invalid", "У объекта уже есть такой вид.");
        Diagrams.Add(diagram);
        if (diagram.ViewKind == C4ViewKind.SystemContext) PlaceInGrid(diagram.Id, scopeId!.Value);
        return diagram;
    }

    public Component AddComponent(string? name, string? description, Guid? parentId, Guid? diagramId,
        ComponentKind kind = ComponentKind.Service, ComponentStatus status = ComponentStatus.Active, Guid? blockId = null,
        bool createDetail = true, C4Type? c4Type = null, Guid? identity = null)
    {
        if (parentId is Guid parent) Component(parent);
        CheckC4Parent(c4Type, parentId);
        if (diagramId is Guid diagram && Diagram(diagram) is { ViewKind: not null } map)
        {
            Require(CreationParent(map) == parentId && c4Type is C4Type type && CreationTypes(map.ViewKind).Contains(type),
                "На этой карте нельзя создать объект указанного типа или родителя.");
        }
        if (blockId is Guid block)
        {
            CheckBlocksEnabled();
            Block(block);
        }
        Require(identity is null || !Components.Any(item => item.Id == identity), "ID объекта уже используется.");
        var component = new Component(identity ?? Guid.NewGuid(), RequiredName(name), description?.Trim() ?? "", parentId, kind, status, blockId, c4Type);
        Components.Add(component);
        if (diagramId is Guid requestedDiagram) PlaceInGrid(requestedDiagram, component.Id);
        if (createDetail && parentId is Guid scope)
        {
            var detail = OpenDetail(scope);
            if (detail.Id != diagramId) PlaceInGrid(detail.Id, component.Id);
        }
        return component;
    }

    public Component EditComponent(Guid id, string? name, string? description, Guid? parentId,
        ComponentKind? kind = null, ComponentStatus? status = null)
    {
        var component = Component(id);
        for (var ancestor = parentId; ancestor is Guid current; ancestor = Component(current).ParentId)
            if (current == id) throw new ModelException("invalid", "Перемещение создаёт цикл в составе.");
        CheckC4Parent(component.C4Type, parentId);

        var updated = component with
        {
            Name = RequiredName(name),
            Description = description?.Trim() ?? "",
            ParentId = parentId,
            Kind = kind ?? component.Kind,
            Status = status ?? component.Status,
        };
        if (parentId != component.ParentId)
        {
            if (IsC4) ReconcileC4Move(component, updated);
            else
            {
                var former = Diagrams.FirstOrDefault(d => d.ScopeId == component.ParentId && d.ScopeId is not null);
                if (former is not null && Placements.Any(p => p.DiagramId == former.Id && p.ComponentId == id))
                    RemovePlacement(former.Id, id);
            }
            Components[Components.IndexOf(component)] = updated;
            if (parentId is Guid scope)
            {
                var detail = OpenDetail(scope);
                if (!Placements.Any(p => p.DiagramId == detail.Id && p.ComponentId == id))
                    PlaceInGrid(detail.Id, id);
            }
            return updated;
        }
        Components[Components.IndexOf(component)] = updated;
        return updated;
    }

    /// <summary>Moves a component into a logical block or clears the assignment.</summary>
    public Component AssignBlock(Guid componentId, Guid? blockId)
    {
        var component = Component(componentId);
        if (blockId is not null) CheckBlocksEnabled();
        if (blockId is Guid block) Block(block);
        var updated = component with { BlockId = blockId };
        Components[Components.IndexOf(component)] = updated;
        return updated;
    }

    /// <summary>Assigns the component to a block and makes it visible on the requested diagram.</summary>
    public Component AddToBlock(Guid diagramId, Guid blockId, Guid componentId)
    {
        CheckBlocksEnabled();
        Diagram(diagramId);
        Block(blockId);
        Component(componentId);
        var cards = Placements.Where(p => p.DiagramId == diagramId).ToArray();
        if (!cards.Any(p => p.ComponentId == componentId))
        {
            var memberIds = Components.Where(c => c.BlockId == blockId).Select(c => c.Id).ToHashSet();
            var members = cards.Where(p => memberIds.Contains(p.ComponentId)).ToArray();
            var anchor = BlockPlacements.FirstOrDefault(p => p.DiagramId == diagramId && p.BlockId == blockId);
            var x = members.Length > 0 ? members.Min(p => p.X)
                : (anchor?.X ?? cards.Aggregate(48.0, (left, p) => Math.Min(left, p.X))) + 18;
            var y = members.Length > 0 ? members.Max(p => p.Y) + 120
                : anchor is not null ? anchor.Y + 34 : cards.Aggregate(82.0, (bottom, p) => Math.Max(bottom, p.Y + 186));

            // Stack new cards down from the block's anchor, skipping existing cards in that column.
            var column = cards.Where(p => Math.Abs(p.X - x) < 252).ToArray();
            for (var i = 0; i <= column.Length; i++, y += 120)
            {
                if (!double.IsFinite(x) || !double.IsFinite(y)) break;
                if (column.Any(p => Math.Abs(p.Y - y) < 96)) continue;
                Place(diagramId, componentId, x, y);
                return AssignBlock(componentId, blockId);
            }
            PlaceInGrid(diagramId, componentId);
        }
        return AssignBlock(componentId, blockId);
    }

    public Block AddBlock(string? name, string? color = null)
    {
        CheckBlocksEnabled();
        var block = new Block(Guid.NewGuid(), RequiredName(name), RequiredColor(color, Blocks.Count));
        Blocks.Add(block);
        return block;
    }

    public Block EditBlock(Guid id, string? name, string? color = null)
    {
        var block = Block(id);
        var updated = block with
        {
            Name = RequiredName(name),
            Color = color is null ? block.Color : RequiredColor(color, Blocks.IndexOf(block)),
        };
        Blocks[Blocks.IndexOf(block)] = updated;
        return updated;
    }

    public Block RemoveBlock(Guid id)
    {
        var block = Block(id);
        RequireNoDependencies(Relationships.Where(r => r.SourceId == id || r.TargetId == id)
            .Select(r => $"Связь «{r.Name}»"));
        for (var index = 0; index < Components.Count; index++)
            if (Components[index].BlockId == id) Components[index] = Components[index] with { BlockId = null };
        BlockPlacements.RemoveAll(p => p.BlockId == id);
        BlockSizes.RemoveAll(p => p.BlockId == id);
        Blocks.Remove(block);
        return block;
    }

    /// <summary>Moves a block and its placed members together on the specified diagram.</summary>
    public BlockPlacement MoveBlock(Guid diagramId, Guid blockId, double x, double y, double deltaX, double deltaY)
    {
        Diagram(diagramId);
        Block(blockId);
        CheckCoordinates(x, y);
        CheckCoordinates(deltaX, deltaY);
        var memberIds = Components.Where(c => c.BlockId == blockId).Select(c => c.Id).ToHashSet();
        var updates = Placements.Select((card, index) => (card, index))
            .Where(item => item.card.DiagramId == diagramId && memberIds.Contains(item.card.ComponentId))
            .Select(item => (item.index, card: item.card with { X = item.card.X + deltaX, Y = item.card.Y + deltaY }))
            .ToArray();
        foreach (var (_, card) in updates) CheckCoordinates(card.X, card.Y);
        foreach (var (index, card) in updates) Placements[index] = card;
        return SetBlockPlacement(diagramId, blockId, x, y);
    }

    public Placement Place(Guid diagramId, Guid componentId, double x, double y, BlockFrame? frame = null)
    {
        var map = Diagram(diagramId);
        var component = Component(componentId);
        CheckPlacement(map, component);
        CheckCoordinates(x, y);
        if (frame is not null)
        {
            if (component.BlockId is not Guid blockId)
                throw new ModelException("invalid", "Компонент не входит в блок.");
            CheckCoordinates(frame.X, frame.Y);
            ResizeBlock(diagramId, blockId, frame.Width, frame.Height);
            SetBlockPlacement(diagramId, blockId, frame.X, frame.Y);
        }
        var placement = new Placement(diagramId, componentId, x, y);
        var index = Placements.FindIndex(p => p.DiagramId == diagramId && p.ComponentId == componentId);
        if (index < 0) Placements.Add(placement);
        else Placements[index] = placement;
        return placement;
    }

    private BlockPlacement SetBlockPlacement(Guid diagramId, Guid blockId, double x, double y)
    {
        var placement = new BlockPlacement(diagramId, blockId, x, y);
        BlockPlacements.RemoveAll(p => p.DiagramId == diagramId && p.BlockId == blockId);
        BlockPlacements.Add(placement);
        return placement;
    }

    public BlockSize ResizeBlock(Guid diagramId, Guid blockId, double width, double height)
    {
        Diagram(diagramId);
        Block(blockId);
        CheckCoordinates(width, height);
        if (width <= 0 || height <= 0)
            throw new ModelException("invalid", "Размеры блока должны быть больше нуля.");
        var size = new BlockSize(diagramId, blockId, width, height);
        BlockSizes.RemoveAll(item => item.DiagramId == diagramId && item.BlockId == blockId);
        BlockSizes.Add(size);
        return size;
    }

    public Placement RemovePlacement(Guid diagramId, Guid componentId)
    {
        var diagram = Diagram(diagramId);
        Require(diagram.ViewKind != C4ViewKind.SystemContext || diagram.ScopeId != componentId,
            "Система в фокусе должна оставаться на карте контекста.");
        var placement = Placements.FirstOrDefault(p => p.DiagramId == diagramId && p.ComponentId == componentId)
            ?? throw Missing("Карточка");
        var attached = Relationships.Where(r => r.SourceId == componentId || r.TargetId == componentId)
            .Select(r => r.Id).ToHashSet();
        RequireNoDependencies(Flows.Where(f => f.DiagramId == diagramId && f.Steps.Any(attached.Contains))
            .Select(f => $"Поток «{f.Name}»"));
        Visibility.RemoveAll(v => v.DiagramId == diagramId && attached.Contains(v.RelationshipId));
        RelationshipBends.RemoveAll(bend => bend.DiagramId == diagramId && attached.Contains(bend.RelationshipId));
        RelationshipStyles.RemoveAll(style => style.DiagramId == diagramId && attached.Contains(style.RelationshipId));
        Placements.Remove(placement);
        return placement;
    }

    public Component RemoveComponent(Guid id)
    {
        var component = Component(id);
        RequireNoDependencies(ComponentDependencies(id));
        Components.Remove(component);
        ComponentTags.RemoveAll(tag => tag.ObjectId == id);
        ComponentTechnologies.RemoveAll(item => item.ObjectId == id);
        CodeBindings.RemoveAll(item => item.ComponentId == id);
        return component;
    }

    /// <summary>Lists the dependent objects that block model deletion.</summary>
    public string[] ComponentDependencies(Guid id)
    {
        Component(id);
        return Components.Where(c => c.ParentId == id).Select(c => $"Компонент «{c.Name}»")
            .Concat(Diagrams.Where(d => d.ScopeId == id || Placements.Any(p => p.DiagramId == d.Id && p.ComponentId == id))
                .Select(d => $"Карта «{d.Name}»"))
            .Concat(Relationships.Where(r => r.SourceId == id || r.TargetId == id).Select(r => $"Связь «{r.Name}»"))
            .Concat(Flows.Where(f => f.OwnerId == id).Select(f => $"Поток «{f.Name}»"))
            .ToArray();
    }

    /// <summary>Renames a map while preserving its identifier and scoped C4 name uniqueness.</summary>
    public Diagram RenameDiagram(Guid id, string name)
    {
        var original = Diagram(id);
        var renamed = original with { Name = RequiredName(name) };
        Require(!IsC4 || original.ScopeId == null || !Diagrams.Any(d => d.Id != id &&
            d.ScopeId == original.ScopeId && d.ViewKind == original.ViewKind &&
            string.Equals(d.Name, renamed.Name, StringComparison.OrdinalIgnoreCase)), "Такое имя вида уже занято.");
        Diagrams[Diagrams.IndexOf(original)] = renamed;
        return renamed;
    }

    /// <summary>Removes the map, its cards, visible links and flows. Components stay in the project.</summary>
    public Diagram RemoveDiagram(Guid id)
    {
        var diagram = Diagram(id);
        Placements.RemoveAll(p => p.DiagramId == id);
        BlockPlacements.RemoveAll(p => p.DiagramId == id);
        BlockSizes.RemoveAll(size => size.DiagramId == id);
        RelationshipBends.RemoveAll(bend => bend.DiagramId == id);
        RelationshipStyles.RemoveAll(style => style.DiagramId == id);
        Visibility.RemoveAll(v => v.DiagramId == id);
        Flows.RemoveAll(f => f.DiagramId == id);
        Diagrams.Remove(diagram);
        return diagram;
    }

    public Relationship AddRelationship(Guid? diagramId, Guid sourceId, Guid targetId, string? name,
        RelationshipProtocol protocol = RelationshipProtocol.Other, RelationshipDirection direction = RelationshipDirection.Forward,
        Guid? identity = null)
    {
        var (sourceIsBlock, targetIsBlock) = CheckEndpoints(diagramId, sourceId, targetId);
        Require(identity is null || !Relationships.Any(item => item.Id == identity), "ID связи уже используется.");
        var relationship = new Relationship(identity ?? Guid.NewGuid(), sourceId, targetId, RequiredName(name),
            sourceIsBlock, targetIsBlock, RequiredProtocol(protocol), RequiredDirection(direction));
        Relationships.Add(relationship);
        if (diagramId is Guid mapId) Visibility.Add(new VisibleRelationship(mapId, relationship.Id));
        return relationship;
    }

    public Relationship EditRelationship(Guid id, string? name, RelationshipProtocol? protocol = null,
        RelationshipDirection? direction = null, bool reverse = false, bool confirmFlows = false)
    {
        var relationship = Relationship(id);
        var nextDirection = RequiredDirection(direction ?? relationship.Direction);
        Require(!reverse || nextDirection == RelationshipDirection.Forward, "Разворачивать можно только направленную связь.");
        if (!confirmFlows && (reverse || nextDirection != relationship.Direction))
        {
            var affected = RelationshipFlows(id);
            if (affected.Length > 0)
                throw new ModelException("dependencies", "Изменение направления затрагивает шаги потоков.", affected);
        }
        var updated = relationship with
        {
            Name = RequiredName(name),
            Protocol = protocol is null ? relationship.Protocol : RequiredProtocol(protocol.Value),
            Direction = nextDirection,
            SourceId = reverse ? relationship.TargetId : relationship.SourceId,
            TargetId = reverse ? relationship.SourceId : relationship.TargetId,
            SourceIsBlock = reverse ? relationship.TargetIsBlock : relationship.SourceIsBlock,
            TargetIsBlock = reverse ? relationship.SourceIsBlock : relationship.TargetIsBlock,
        };
        Relationships[Relationships.IndexOf(relationship)] = updated;
        return updated;
    }

    public Relationship ShowRelationship(Guid diagramId, Guid id)
    {
        var relationship = Relationship(id);
        CheckEndpoints(diagramId, relationship.SourceId, relationship.TargetId);
        var visibility = new VisibleRelationship(diagramId, id);
        if (!Visibility.Contains(visibility)) Visibility.Add(visibility);
        return relationship;
    }

    public Relationship HideRelationship(Guid diagramId, Guid id)
    {
        Diagram(diagramId);
        var relationship = Relationship(id);
        RequireNoDependencies(Flows.Where(f => f.DiagramId == diagramId && f.Steps.Contains(id))
            .Select(f => $"Поток «{f.Name}»"));
        Visibility.Remove(new VisibleRelationship(diagramId, id));
        RelationshipBends.RemoveAll(bend => bend.DiagramId == diagramId && bend.RelationshipId == id);
        RelationshipStyles.RemoveAll(style => style.DiagramId == diagramId && style.RelationshipId == id);
        return relationship;
    }

    public RelationshipBend BendRelationship(Guid diagramId, Guid id, double x, double y)
    {
        Diagram(diagramId);
        if (!Visibility.Contains(new VisibleRelationship(diagramId, id)))
            throw Missing("Связь на карте");
        CheckCoordinates(x, y);
        var bend = new RelationshipBend(diagramId, id, x, y);
        RelationshipBends.RemoveAll(item => item.DiagramId == diagramId && item.RelationshipId == id);
        if (x != 0 || y != 0) RelationshipBends.Add(bend);
        return bend;
    }

    /// <summary>Lists the flows whose steps use the shared relationship.</summary>
    public string[] RelationshipFlows(Guid id)
    {
        Relationship(id);
        return Flows.Where(flow => flow.Steps.Contains(id))
            .Select(flow => $"Карта «{Diagram(flow.DiagramId).Name}», поток «{flow.Name}»").ToArray();
    }

    /// <summary>Updates only the selected view's geometry and label position.</summary>
    public RelationshipStyle StyleRelationship(Guid diagramId, Guid id, RelationshipShape shape,
        double labelFraction, double labelOffset, double? routeOffset, double? routeOffsetEnd = null)
    {
        if (!Visibility.Contains(new VisibleRelationship(diagramId, id))) throw Missing("Связь на карте");
        var style = new RelationshipStyle(diagramId, id, shape, labelFraction, labelOffset, routeOffset, routeOffsetEnd);
        CheckRelationshipStyle(style);
        var index = RelationshipStyles.FindIndex(item => item.DiagramId == diagramId && item.RelationshipId == id);
        if (index < 0) RelationshipStyles.Add(style);
        else RelationshipStyles[index] = style;
        return style;
    }

    private static void CheckRelationshipStyle(RelationshipStyle style) =>
        Require(Enum.IsDefined(style.Shape) && style.LabelFraction is >= 0 and <= 1 &&
            double.IsFinite(style.LabelOffset) && (style.RouteOffset is null ||
                (style.Shape is RelationshipShape.Curve or RelationshipShape.Orthogonal && double.IsFinite(style.RouteOffset.Value))) &&
            (style.RouteOffsetEnd is null || style.Shape == RelationshipShape.Curve && double.IsFinite(style.RouteOffsetEnd.Value)),
            "Проверьте форму, маршрут и положение подписи.");

    private static RelationshipDirection RequiredDirection(RelationshipDirection direction) => Enum.IsDefined(direction) ? direction
        : throw new ModelException("invalid", "Укажите направление связи.");

    public Relationship RemoveRelationship(Guid id)
    {
        var relationship = Relationship(id);
        RequireNoDependencies(Diagrams.Where(d => Visibility.Contains(new VisibleRelationship(d.Id, id)))
            .Select(d => $"Карта «{d.Name}»")
            .Concat(Flows.Where(f => f.Steps.Contains(id)).Select(f => $"Поток «{f.Name}»")));
        Relationships.Remove(relationship);
        RelationshipTags.RemoveAll(tag => tag.ObjectId == id);
        RelationshipTechnologies.RemoveAll(item => item.ObjectId == id);
        return relationship;
    }

    public Flow SaveFlow(Guid? id, string? name, Guid diagramId, Guid? ownerId, Guid[]? steps)
    {
        Diagram(diagramId);
        if (ownerId is Guid owner) Component(owner);
        var existing = id is Guid flowId ? FindFlow(flowId) : null;
        var visible = Visibility.Where(v => v.DiagramId == diagramId).Select(v => v.RelationshipId).ToHashSet();
        if (steps is not { Length: > 0 } || steps.Any(step => !visible.Contains(step)))
            throw new ModelException("invalid", "Выберите шаги из видимых связей этой карты.");
        var flow = new Flow(id ?? Guid.NewGuid(), RequiredName(name), diagramId, ownerId, [.. steps]);
        if (existing is null) Flows.Add(flow);
        else Flows[Flows.IndexOf(existing)] = flow;
        return flow;
    }

    public Flow RemoveFlow(Guid id)
    {
        var flow = FindFlow(id);
        Flows.Remove(flow);
        return flow;
    }

    public Diagram Diagram(Guid id) => Diagrams.FirstOrDefault(d => d.Id == id) ?? throw Missing("Карта");
    public Component Component(Guid id) => Components.FirstOrDefault(c => c.Id == id) ?? throw Missing("Компонент");
    public Block Block(Guid id) => Blocks.FirstOrDefault(b => b.Id == id) ?? throw Missing("Блок");

    /// <summary>Components that belong to the map context: placed cards and all their descendants.</summary>
    public HashSet<Guid> PresentComponents(Guid diagramId)
    {
        var diagram = Diagram(diagramId);
        if (diagram.ViewKind is not null)
            return Placements.Where(p => p.DiagramId == diagramId).Select(p => p.ComponentId).ToHashSet();
        var children = Components.Where(component => component.ParentId is not null)
            .GroupBy(component => component.ParentId!.Value)
            .ToDictionary(group => group.Key, group => group.Select(component => component.Id).ToArray());
        var present = new HashSet<Guid>();
        var queue = new Queue<Guid>(Placements.Where(p => p.DiagramId == diagramId).Select(p => p.ComponentId));
        while (queue.Count > 0)
        {
            var id = queue.Dequeue();
            if (!present.Add(id)) continue;
            if (children.TryGetValue(id, out var nested))
                foreach (var child in nested) queue.Enqueue(child);
        }
        return present;
    }

    /// <summary>Returns the component context of the map and the project's functional blocks.</summary>
    public HashSet<Guid> PresentEndpoints(Guid diagramId)
    {
        var present = PresentComponents(diagramId);
        present.UnionWith(Blocks.Select(block => block.Id));
        return present;
    }

    public static ModelException Missing(string resource) => ModelException.Missing(resource);
    public static ModelException Conflict() => ModelException.Conflict();

    private Flow FindFlow(Guid id) => Flows.FirstOrDefault(f => f.Id == id) ?? throw Missing("Поток");
    private Relationship Relationship(Guid id) =>
        Relationships.FirstOrDefault(r => r.Id == id) ?? throw Missing("Связь");

    /// <summary>Shows an element in a free grid cell and preserves an existing position.</summary>
    public Placement PlaceInGrid(Guid diagramId, Guid componentId)
    {
        var existing = Placements.FirstOrDefault(card => card.DiagramId == diagramId && card.ComponentId == componentId);
        if (existing is not null) return existing;
        var occupied = Placements.Where(p => p.DiagramId == diagramId).ToArray();
        var index = 0;
        var (x, y) = GridPoint(index, IsC4);
        while (occupied.Any(card => IsC4
            ? Math.Abs(x - card.X) < 252 && Math.Abs(y - card.Y) < 108
            : card.X == x && card.Y == y))
            (x, y) = GridPoint(++index, IsC4);
        return Place(diagramId, componentId, x, y);
    }

    private static (double X, double Y) GridPoint(int index, bool c4) => (48 + index % 4 * (c4 ? 290 : 250), 48 + index / 4 * 120);

    private (bool SourceIsBlock, bool TargetIsBlock) CheckEndpoints(Guid? diagramId, Guid sourceId, Guid targetId)
    {
        if (sourceId == targetId)
            throw new ModelException("invalid", "Выберите разные объекты для связи.");
        var sourceIsBlock = Blocks.Any(block => block.Id == sourceId);
        var targetIsBlock = Blocks.Any(block => block.Id == targetId);
        if (sourceIsBlock || targetIsBlock) CheckBlocksEnabled();
        if (!sourceIsBlock) Component(sourceId);
        if (!targetIsBlock) Component(targetId);
        if (diagramId is not Guid mapId) return (sourceIsBlock, targetIsBlock);
        var present = PresentComponents(mapId);
        if ((!sourceIsBlock && !present.Contains(sourceId)) || (!targetIsBlock && !present.Contains(targetId)))
            throw new ModelException("invalid", IsC4 ? "Покажите обе карточки на этой карте перед добавлением связи."
                : "Выберите блоки или компоненты из контекста карты.");
        return (sourceIsBlock, targetIsBlock);
    }

    private static void RequireNoDependencies(IEnumerable<string> dependencies)
    {
        var list = dependencies.ToArray();
        if (list.Length > 0)
            throw new ModelException("dependencies", "Удаление заблокировано зависимостями.", list);
    }

    private static void CheckCoordinates(double x, double y)
    {
        if (!double.IsFinite(x) || !double.IsFinite(y))
            throw new ModelException("invalid", "Координаты должны быть конечными числами.");
    }

    private static string RequiredName(string? name) => name?.Trim() is { Length: > 0 and <= 120 } result
        ? result
        : throw new ModelException("invalid", "Введите название длиной от 1 до 120 символов.");

    private static RelationshipProtocol RequiredProtocol(RelationshipProtocol protocol) => Enum.IsDefined(protocol)
        ? protocol
        : throw new ModelException("invalid", "Укажите протокол связи: HTTP, gRPC или другое.");

    private static string RequiredColor(string? color, int index, string resource = "блока")
    {
        if (color is null) return BlockPalette[index % BlockPalette.Length];
        var value = color.Trim();
        if (value.Length == 7 && value[0] == '#' && value.Skip(1).All(Uri.IsHexDigit)) return value.ToLowerInvariant();
        throw new ModelException("invalid", $"Цвет {resource} задаётся в формате #rrggbb.");
    }
}
