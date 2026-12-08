using FlowVision.Domain;

namespace FlowVision.Application;

internal static class ModelLayout
{
    private const double Width = 252;
    private const double Height = 108;
    private readonly record struct Point(double X, double Y);
    private readonly record struct Rect(double X, double Y, double W, double H)
    {
        internal bool Intersects(Rect other) =>
            X < other.X + other.W && X + W > other.X && Y < other.Y + other.H && Y + H > other.Y;
    }
    private sealed record Trace(Relationship Link, Point Start, Point End, Rect Label);

    internal static void Apply(Project project, Guid id, LayoutDirection direction, Guid[] order, HashSet<Guid> pinned)
    {
        project.Diagram(id);
        var cards = project.Placements.Where(card => card.DiagramId == id).ToDictionary(card => card.ComponentId);
        var links = Links(project, id);
        if (!Enum.IsDefined(direction) || order.Distinct().Count() != order.Length ||
            order.Concat(pinned).Any(item => !cards.ContainsKey(item)))
            throw new ModelException("invalid", "Укажите направление, уникальный порядок и закреплённые карточки этой карты.");
        var names = project.Components.ToDictionary(item => item.Id, item => item.Name);
        var stable = order.Concat(cards.Keys.Except(order).OrderBy(item => names[item], StringComparer.Ordinal).ThenBy(item => item)).ToArray();
        var rank = stable.Select((id, index) => (id, index)).ToDictionary(item => item.id, item => item.index);
        var outgoing = links.Where(link => link.Direction != RelationshipDirection.Undirected).ToLookup(link => link.SourceId);
        var targets = links.Where(link => link.Direction != RelationshipDirection.Undirected).Select(link => link.TargetId).ToHashSet();
        var layer = new Dictionary<Guid, int>();
        foreach (var root in stable.Where(id => !targets.Contains(id)).Concat(stable))
        {
            if (!layer.TryAdd(root, 0)) continue;
            var queue = new Queue<Guid>();
            queue.Enqueue(root);
            while (queue.TryDequeue(out var current))
                foreach (var link in outgoing[current].OrderBy(link => rank[link.TargetId]))
                    if (layer.TryAdd(link.TargetId, layer[current] + 1)) queue.Enqueue(link.TargetId);
        }

        var horizontal = direction == LayoutDirection.LeftToRight;
        var labelWidth = links.Select(link => LabelWidth(link.Name)).DefaultIfEmpty(0).Max();
        var mainGap = horizontal ? Width + Math.Max(112, labelWidth + 44) : Height + 128;
        var rowGap = horizontal ? Height + 76 : Width + Math.Max(72, labelWidth);
        var occupied = pinned.Select(id => Rectangle(cards[id])).ToList();
        foreach (var group in stable.Where(id => !pinned.Contains(id)).GroupBy(id => layer[id]).OrderBy(group => group.Key))
        {
            var row = 0;
            foreach (var card in group)
            {
                Rect target;
                do
                {
                    var main = 48 + group.Key * mainGap;
                    var cross = 48 + row++ * rowGap;
                    target = horizontal ? new(main, cross, Width, Height) : new(cross, main, Width, Height);
                } while (occupied.Any(rectangle => rectangle.Intersects(target)));
                project.Place(id, card, target.X, target.Y);
                occupied.Add(target);
            }
        }
    }

    internal static MapDiagnostics Diagnose(Project project, Guid id)
    {
        var map = project.Diagram(id);
        var cards = project.Placements.Where(card => card.DiagramId == id).OrderBy(card => card.ComponentId)
            .ToDictionary(card => card.ComponentId, Rectangle);
        var traces = Links(project, id).Select(link =>
        {
            var source = cards[link.SourceId];
            var target = cards[link.TargetId];
            var start = new Point(source.X + Width, source.Y + Height / 2);
            var end = new Point(target.X, target.Y + Height / 2);
            var width = LabelWidth(link.Name);
            var label = new Rect((start.X + end.X - width) / 2, (start.Y + end.Y) / 2 - 12, width, 24);
            return new Trace(link, start, end, label);
        }).ToArray();
        var cardOverlaps = CountPairs(cards.Values.ToArray(), (a, b) => a.Intersects(b));
        var labelOverlaps = CountPairs(traces, (a, b) => a.Label.Intersects(b.Label))
            + traces.Count(trace => cards.Values.Any(rectangle => rectangle.Intersects(trace.Label)));
        var obstruction = traces.Count(trace => cards.Any(card =>
            card.Key != trace.Link.SourceId && card.Key != trace.Link.TargetId && Intersects(trace.Start, trace.End, card.Value)));
        var crossings = CountPairs(traces, (a, b) => Crosses(a.Start, a.End, b.Start, b.End));
        var focus = map.ViewKind == C4ViewKind.SystemContext ? map.ScopeId : null;
        var outside = map.ScopeId is null ? [] : project.Components.Where(item => cards.ContainsKey(item.Id) &&
            (focus is not null ? item.Id != focus : item.ParentId != map.ScopeId)).Select(item => item.Id).Order().ToArray();
        var recommendations = crossings > 6 || cards.Count > 16 ? new[] { "Вызовы приложений", "Доступ к данным" } : [];
        return new(id, cardOverlaps, labelOverlaps, obstruction, crossings, outside, recommendations);
    }

    private static Relationship[] Links(Project project, Guid id)
    {
        var present = project.PresentComponents(id);
        var shown = project.Visibility.Where(item => item.DiagramId == id).Select(item => item.RelationshipId).ToHashSet();
        return project.Relationships.Where(link => shown.Contains(link.Id) &&
            present.Contains(link.SourceId) && present.Contains(link.TargetId)).OrderBy(link => link.Id).ToArray();
    }

    private static Rect Rectangle(Placement card) => new(card.X, card.Y, Width, Height);
    private static double LabelWidth(string name) => Math.Clamp(name.Length * 7.5 + 24, 48, 260);

    private static int CountPairs<T>(T[] items, Func<T, T, bool> overlaps)
    {
        var count = 0;
        for (var first = 0; first < items.Length; first++)
            for (var second = first + 1; second < items.Length; second++)
                if (overlaps(items[first], items[second])) count++;
        return count;
    }

    private static bool Intersects(Point a, Point b, Rect rect)
    {
        var topLeft = new Point(rect.X, rect.Y);
        var topRight = new Point(rect.X + rect.W, rect.Y);
        var bottomLeft = new Point(rect.X, rect.Y + rect.H);
        var bottomRight = new Point(rect.X + rect.W, rect.Y + rect.H);
        return Crosses(a, b, topLeft, topRight) || Crosses(a, b, topRight, bottomRight) ||
            Crosses(a, b, bottomRight, bottomLeft) || Crosses(a, b, bottomLeft, topLeft);
    }

    private static bool Crosses(Point a, Point b, Point c, Point d)
    {
        static double Side(Point left, Point right, Point point) =>
            (right.X - left.X) * (point.Y - left.Y) - (right.Y - left.Y) * (point.X - left.X);
        return Side(a, b, c) * Side(a, b, d) < 0 && Side(c, d, a) * Side(c, d, b) < 0;
    }
}
