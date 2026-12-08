using FlowVision.Domain;

namespace FlowVision.Application;

public sealed record ProjectSummary(Guid Id, string Name);
public sealed record VersionSummary(Guid Id, string Name, int Revision, DateTimeOffset PublishedAt);
public sealed record DiagramSummary(Guid Id, string Name, Guid? ScopeId, C4ViewKind? ViewKind = null, bool IsPrimary = true);
public sealed record ProjectTree(Guid Id, string Name, int Revision, Component[] Components, DiagramSummary[] Diagrams, Block[] Blocks,
    TagGroup[] TagGroups, TagValue[] TagValues, TagAssignment[] ComponentTags, TagAssignment[] RelationshipTags,
    Technology[] Technologies, TechnologyAssignment[] ComponentTechnologies, TechnologyAssignment[] RelationshipTechnologies,
    bool IsC4 = false);
public sealed record DiagramView(Diagram Diagram, int Revision, Placement[] Placements, Component[] Components,
    Relationship[] Relationships, Relationship[] AvailableRelationships, Flow[] Flows, Guid? RootDiagramId,
    BlockPlacement[] BlockPlacements, BlockSize[] BlockSizes, RelationshipBend[] RelationshipBends,
    C4ViewActions? Actions = null, RelationshipStyle[]? RelationshipStyles = null);

/// <summary>Model actions permitted on a view, including reasons for unavailable placements.</summary>
public sealed record C4ViewActions(C4Type[] CreateTypes, Guid? ParentId, PlacementAction[] Show, Guid[] Connect);
public sealed record PlacementAction(Guid ComponentId, string? Restriction);
public sealed record ModelContext(ProjectTree Tree, Relationship[] Relationships, DiagramView? View);

/// <summary>A model relationship, its endpoint names, and the maps where it is displayed.</summary>
public sealed record Dependency(Relationship Relationship, string SourceName, string TargetName, DiagramSummary[] Diagrams, Guid? NeighborId = null);

/// <summary>Relationships directed into and out of the requested object or subtree.</summary>
public sealed record DependencyView(Dependency[] Incoming, Dependency[] Outgoing, Dependency[]? Undirected = null);

public sealed record RelationshipUsage(string[] Flows, DiagramSummary[] Diagrams);

public enum ModelObjectKind { Component, Relationship }
public sealed record TechnologyUse(Guid Id, string Name, ModelObjectKind Kind);
public sealed record TechnologyView(Technology Technology, TechnologyUse[] Uses);
