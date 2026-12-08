using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using FlowVision.Domain;

namespace FlowVision.Application;

internal static class ProposalMerger
{
    private static readonly JsonSerializerOptions Json = new() { Converters = { new JsonStringEnumConverter() } };
    private static readonly Dictionary<string, string[]> CompositeKeys = new(StringComparer.Ordinal)
    {
        [nameof(Project.Placements)] = ["DiagramId", "ComponentId"],
        [nameof(Project.BlockPlacements)] = ["DiagramId", "BlockId"],
        [nameof(Project.BlockSizes)] = ["DiagramId", "BlockId"],
        [nameof(Project.RelationshipBends)] = ["DiagramId", "RelationshipId"],
        [nameof(Project.RelationshipStyles)] = ["DiagramId", "RelationshipId"],
        [nameof(Project.Visibility)] = ["DiagramId", "RelationshipId"],
        [nameof(Project.ComponentTags)] = ["ObjectId", "GroupId"],
        [nameof(Project.RelationshipTags)] = ["ObjectId", "GroupId"],
        [nameof(Project.ComponentTechnologies)] = ["ObjectId", "TechnologyId"],
        [nameof(Project.RelationshipTechnologies)] = ["ObjectId", "TechnologyId"],
        [nameof(Project.CodeBindings)] = ["ComponentId"],
    };

    internal static (Project Project, ProposalPreview Preview) Compare(Project draft, ProposalDocument proposal,
        IReadOnlyDictionary<string, MergeChoice>? choices = null)
    {
        var ancestor = JsonSerializer.SerializeToNode(proposal.Base, Json)!.AsObject();
        var current = JsonSerializer.SerializeToNode(draft, Json)!.AsObject();
        var work = JsonSerializer.SerializeToNode(proposal.Work, Json)!.AsObject();
        var names = draft.Components.Concat(proposal.Work.Components).Concat(proposal.Base.Components)
            .Select(item => (item.Id, item.Name))
            .Concat(draft.Relationships.Concat(proposal.Work.Relationships).Concat(proposal.Base.Relationships)
                .Select(item => (item.Id, item.Name)))
            .Concat(draft.Blocks.Concat(proposal.Work.Blocks).Concat(proposal.Base.Blocks).Select(item => (item.Id, item.Name)))
            .GroupBy(item => item.Id).ToDictionary(group => group.Key, group => group.First().Name);
        var changes = new List<MergeChange>();
        var conflicts = new List<MergeConflict>();
        var merged = new JsonObject();

        foreach (var (collection, data) in current)
        {
            if (data is not JsonArray currentItems)
            {
                merged[collection] = data?.DeepClone();
                continue;
            }

            var keys = CompositeKeys.GetValueOrDefault(collection) ?? ["Id"];
            var baseline = Index(ancestor[collection]!.AsArray(), keys);
            var active = Index(currentItems, keys);
            var proposed = Index(work[collection]!.AsArray(), keys);
            var rows = new JsonArray();
            foreach (var key in active.Keys.Union(proposed.Keys).Union(baseline.Keys))
            {
                var original = baseline.GetValueOrDefault(key);
                var live = active.GetValueOrDefault(key);
                var candidate = proposed.GetValueOrDefault(key);
                var representative = candidate ?? live ?? original;
                var name = representative?["Name"]?.GetValue<string>() ??
                    ReferencedName(representative, names) ?? key;
                var row = MergeRow(collection, key, name, original, live, candidate);
                if (row is not null) rows.Add(row);
            }
            merged[collection] = rows;
        }

        var project = merged.Deserialize<Project>(Json)!;
        string? problem = null;
        if (conflicts.Count == 0)
        {
            try { project.ValidateAfterMerge(); }
            catch (ModelException error) { problem = error.Message; }
        }
        return (project, new ProposalPreview(draft.Revision, proposal.Summary.Revision, [.. changes], [.. conflicts], problem));

        JsonNode? MergeRow(string collection, string key, string name, JsonObject? original, JsonObject? live, JsonObject? candidate)
        {
            // A binding revision names one complete repository, branch and path.
            if (original is null || live is null || candidate is null || collection == nameof(Project.CodeBindings))
                return MergeValue(collection, key, name, null, original, live, candidate);

            var row = new JsonObject();
            foreach (var (field, baseline) in original)
                row[field] = MergeValue(collection, key, name, field, baseline, live[field], candidate[field]);
            return row;
        }

        JsonNode? MergeValue(string collection, string key, string name, string? field, JsonNode? baseline, JsonNode? live, JsonNode? candidate)
        {
            if (JsonNode.DeepEquals(live, candidate) || JsonNode.DeepEquals(baseline, candidate)) return live?.DeepClone();
            if (JsonNode.DeepEquals(baseline, live))
            {
                NoteChange();
                return candidate?.DeepClone();
            }

            var conflictKey = collection + "/" + key + (field is null ? "" : "/" + field);
            if (choices is not null && choices.TryGetValue(conflictKey, out var choice))
            {
                if (choice == MergeChoice.Proposal)
                {
                    NoteChange();
                    return candidate?.DeepClone();
                }
                if (choice == MergeChoice.Current) return live?.DeepClone();
            }
            conflicts.Add(new MergeConflict(conflictKey, collection, key, name, field, baseline, live, candidate));
            return live?.DeepClone();

            void NoteChange()
            {
                var action = field is not null || live is not null && candidate is not null ? "Updated"
                    : live is null ? "Added" : "Removed";
                changes.Add(new MergeChange(collection, key, name, field, action, live, candidate));
            }
        }
    }

    private static Dictionary<string, JsonObject> Index(JsonArray rows, string[] keys) =>
        rows.Select(row => row!.AsObject()).ToDictionary(
            row => string.Join(':', keys.Select(key => row[key]!.GetValue<string>())), StringComparer.Ordinal);

    private static string? ReferencedName(JsonObject? row, Dictionary<Guid, string> names)
    {
        foreach (var field in new[] { "ComponentId", "RelationshipId", "ObjectId", "BlockId" })
            if (row?[field] is { } value && Guid.TryParse(value.GetValue<string>(), out var id) &&
                names.TryGetValue(id, out var name)) return name;
        return null;
    }
}
