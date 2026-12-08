using System.Text.Json;
using System.Text.Json.Serialization;
using FlowVision.Domain;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace FlowVision.Infrastructure;

internal static class DraftGraph
{
    internal sealed class Table(string name, string[] key, params string[] content)
    {
        internal string Name { get; } = name;
        private string[] Columns { get; } = [.. key, .. content];
        internal string ColumnList => string.Join(", ", Columns.Select(Quote));
        internal string Fields(string prefix) => string.Join(", ", Columns.Select(column => $"{prefix}.{Quote(column)}"));

        internal string Merge => $"""
            MERGE INTO "{Name}" target
            USING jsonb_populate_recordset(NULL::"{Name}", CAST(@document AS jsonb)) source
            ON target."ProjectId" = @project AND {string.Join(" AND ", key.Select(column =>
                $"target.{Quote(column)} = source.{Quote(column)}"))}
            {(content.Length == 0 ? "" : $"""
                WHEN MATCHED AND ROW({Fields("target")}) IS DISTINCT FROM ROW({Fields("source")})
                THEN UPDATE SET {string.Join(", ", content.Select(column => $"{Quote(column)} = source.{Quote(column)}"))}
                """)}
            WHEN NOT MATCHED BY TARGET THEN INSERT ("ProjectId", {ColumnList}) VALUES (@project, {Fields("source")})
            WHEN NOT MATCHED BY SOURCE AND target."ProjectId" = @project THEN DELETE
            """;

        private static string Quote(string value) => $"\"{value}\"";
    }

    internal static readonly JsonSerializerOptions JsonOptions = new()
    {
        Converters = { new JsonStringEnumConverter() },
    };

    private static readonly Table[] ProfileTables =
    [
        new("Blocks", ["Id"], "Name", "Color"),
        new("Components", ["Id"], "Name", "Description", "ParentId", "Kind", "Status", "BlockId"),
        new("Diagrams", ["Id"], "Name", "ScopeId"),
        new("Placements", ["DiagramId", "ComponentId"], "X", "Y"),
        new("Relationships", ["Id"], "SourceId", "TargetId", "Name", "SourceIsBlock", "TargetIsBlock", "Protocol"),
        new("Visibility", ["DiagramId", "RelationshipId"]),
        new("Flows", ["Id"], "Name", "DiagramId", "OwnerId"),
        new("FlowSteps", ["FlowId", "Position"], "DiagramId", "RelationshipId")
    ];

    private static readonly Table[] PlacementTables = [.. ProfileTables, new("BlockPlacements", ["DiagramId", "BlockId"], "X", "Y")];
    private static readonly Table[] ProtocolTables =
    [
        .. PlacementTables,
        new("BlockSizes", ["DiagramId", "BlockId"], "Width", "Height"),
        new("RelationshipBends", ["DiagramId", "RelationshipId"], "X", "Y"),
    ];
    private static readonly Table[] TagTables =
    [
        .. ProtocolTables,
        new("TagGroups", ["Id"], "Name"),
        new("TagValues", ["GroupId", "Id"], "Name", "Color"),
        new("ComponentTags", ["ObjectId", "GroupId"], "ValueId"),
        new("RelationshipTags", ["ObjectId", "GroupId"], "ValueId"),
    ];
    private static readonly Table[] TechnologyTables =
    [
        .. TagTables,
        new("Technologies", ["Id"], "Name", "Category", "Documentation"),
        new("ComponentTechnologies", ["ObjectId", "TechnologyId"]),
        new("RelationshipTechnologies", ["ObjectId", "TechnologyId"]),
    ];
    private static readonly Table[] TeamTables =
    [
        .. TechnologyTables,
        new("Teams", ["Id"], "Name", "Contact"),
        new("ComponentOwners", ["ComponentId"], "TeamId"),
    ];
    private static readonly Table CodeBindings = new("CodeBindings", ["ComponentId"], "Id", "Repository", "Branch", "Path");
    private static readonly Table[] PreC4Tables = [.. TechnologyTables, CodeBindings];

    /// <summary>Relational tables of the C4 schema, frozen for the migration that introduced it.</summary>
    private static readonly Table[] C4Tables = [.. PreC4Tables.Select(table => table.Name switch
    {
        "Components" => new Table("Components", ["Id"], "Name", "Description", "ParentId", "Kind", "Status", "BlockId", "C4Type"),
        "Diagrams" => new Table("Diagrams", ["Id"], "Name", "ScopeId", "ViewKind", "IsPrimary"),
        "Relationships" => new Table("Relationships", ["Id"], "SourceId", "TargetId", "Name", "SourceIsBlock",
            "TargetIsBlock", "Protocol", "Direction"),
        _ => table,
    }), new("RelationshipStyles", ["DiagramId", "RelationshipId"], "Shape", "LabelFraction", "LabelOffset", "RouteOffset", "RouteOffsetEnd")];

    private static readonly Table[] ActiveTables = [.. C4Tables.Select(table => table.Name switch
    {
        "Diagrams" => new Table("Diagrams", ["Id"], "Name", "ScopeId", "ViewKind", "IsPrimary", "ShowStatuses", "ShowTechnologies"),
        _ => table,
    })];

    internal static async Task Synchronize(FlowDatabase db, Project project, CancellationToken ct)
    {
        object[] collections =
        [
            project.Blocks, project.Components, project.Diagrams, project.Placements, project.Relationships,
            project.Visibility, project.Flows,
            project.Flows.SelectMany(flow => flow.Steps.Select((relationshipId, position) =>
                new { FlowId = flow.Id, flow.DiagramId, Position = position, RelationshipId = relationshipId })),
            project.BlockPlacements, project.BlockSizes, project.RelationshipBends,
            project.TagGroups, project.TagValues, project.ComponentTags, project.RelationshipTags,
            project.Technologies, project.ComponentTechnologies, project.RelationshipTechnologies,
            project.CodeBindings, project.RelationshipStyles
        ];

        for (var index = 0; index < ActiveTables.Length; index++)
            await db.Database.ExecuteSqlRawAsync(ActiveTables[index].Merge,
                [new NpgsqlParameter("project", project.Id),
                 new NpgsqlParameter("document", JsonSerializer.Serialize(collections[index], JsonOptions))], ct);
    }

    internal static string TagView => BuildView(TagTables);
    internal static string TechnologyView => BuildView(TechnologyTables);
    internal static string TeamView => BuildView(TeamTables);
    internal static string CodeView => BuildView([.. TeamTables, CodeBindings]);
    internal static string PreC4View => BuildView(PreC4Tables);
    internal static string C4View => BuildView(C4Tables);
    internal static string ActiveView => BuildView(ActiveTables);
    internal static string ProtocolView => BuildView(ProtocolTables);
    internal static string PlacementView => BuildView(PlacementTables);
    internal static string ProfileView => BuildView(ProfileTables);

    /// <summary>Frozen relational tables of the first draft schema, used by migration 2.</summary>
    internal static readonly Table[] LegacyTables =
    [
        new("Components", ["Id"], "Name", "Description", "ParentId"),
        new("Diagrams", ["Id"], "Name", "ScopeId"),
        new("Placements", ["DiagramId", "ComponentId"], "X", "Y"),
        new("Relationships", ["Id"], "SourceId", "TargetId", "Name"),
        new("Visibility", ["DiagramId", "RelationshipId"]),
        new("Flows", ["Id"], "Name", "DiagramId", "OwnerId"),
        new("FlowSteps", ["FlowId", "Position"], "DiagramId", "RelationshipId")
    ];

    /// <summary>Frozen view of the relational schema before logical blocks and component profiles.</summary>
    internal static string LegacyView => BuildView(LegacyTables);

    /// <summary>Frozen view of the relational schema before relationship protocols.</summary>
    internal static string GeometryView => BuildView(GeometryTables);

    private static readonly Table[] GeometryProfileTables =
    [
        new("Blocks", ["Id"], "Name", "Color"),
        new("Components", ["Id"], "Name", "Description", "ParentId", "Kind", "Status", "BlockId"),
        new("Diagrams", ["Id"], "Name", "ScopeId"),
        new("Placements", ["DiagramId", "ComponentId"], "X", "Y"),
        new("Relationships", ["Id"], "SourceId", "TargetId", "Name", "SourceIsBlock", "TargetIsBlock"),
        new("Visibility", ["DiagramId", "RelationshipId"]),
        new("Flows", ["Id"], "Name", "DiagramId", "OwnerId"),
        new("FlowSteps", ["FlowId", "Position"], "DiagramId", "RelationshipId")
    ];

    private static readonly Table[] GeometryTables =
    [
        .. GeometryProfileTables,
        new("BlockPlacements", ["DiagramId", "BlockId"], "X", "Y"),
        new("BlockSizes", ["DiagramId", "BlockId"], "Width", "Height"),
        new("RelationshipBends", ["DiagramId", "RelationshipId"], "X", "Y"),
    ];

    private static string BuildView(IEnumerable<Table> tables) => $"""
        CREATE VIEW "DraftGraph" AS
        SELECT draft."Id", jsonb_build_object('Schema', 1, 'Project', to_jsonb(draft) ||
            jsonb_build_object({string.Join(",\n", tables.Where(table => table.Name is not "Flows" and not "FlowSteps").Select(table => $"""
                '{table.Name}', COALESCE((SELECT jsonb_agg(to_jsonb(item) - 'ProjectId')
                    FROM "{table.Name}" item WHERE item."ProjectId" = draft."Id"), '[]'::jsonb)
                """))},
                'Flows', COALESCE((SELECT jsonb_agg((to_jsonb(flow) - 'ProjectId') ||
                    jsonb_build_object('Steps', COALESCE((SELECT jsonb_agg(step."RelationshipId" ORDER BY step."Position")
                        FROM "FlowSteps" step WHERE step."ProjectId" = flow."ProjectId" AND step."FlowId" = flow."Id"), '[]'::jsonb)))
                    FROM "Flows" flow WHERE flow."ProjectId" = draft."Id"), '[]'::jsonb)
            ))::text AS "Document"
        FROM "Drafts" draft
        """;
}
