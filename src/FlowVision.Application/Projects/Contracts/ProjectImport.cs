using FlowVision.Domain;

namespace FlowVision.Application;

/// <summary>A portable model document used to create a project in one transaction.</summary>
public sealed record ImportProject(string? Name, ImportBlock[]? Blocks, ImportComponent[]? Components,
    ImportDiagram[]? Diagrams, ImportRelationship[]? Relationships, ImportPlacement[]? Placements,
    ImportTagGroup[]? TagGroups = null, bool ExactLayout = false, ImportFlow[]? Flows = null,
    ImportBlockPlacement[]? BlockPlacements = null, ImportBlockSize[]? BlockSizes = null,
    ImportRelationshipBend[]? RelationshipBends = null, ImportTechnology[]? Technologies = null,
    int SchemaVersion = 1, bool IsC4 = false, ImportRelationshipStyle[]? RelationshipStyles = null);

public sealed record ImportBlock(string? Key, string? Name, string? Color = null);

public sealed record ImportComponent(string? Key, string? Name, string? Description = null, string? ParentKey = null,
    string? BlockKey = null, ComponentKind Kind = ComponentKind.Service, ComponentStatus Status = ComponentStatus.Active,
    string[]? Diagrams = null, ImportTag[]? Tags = null, string[]? Technologies = null,
    ImportCodeBinding? Implementation = null, C4Type? C4Type = null);

public sealed record ImportDiagram(string? Key, string? Name, string? ScopeKey = null,
    C4ViewKind? ViewKind = null, bool IsPrimary = true, bool ShowStatuses = true, bool ShowTechnologies = false);

public sealed record ImportPlacement(string? Diagram, string? Component, double X, double Y);

public sealed record ImportRelationship(string? Source, string? Target, string? Name,
    RelationshipProtocol Protocol = RelationshipProtocol.Other, string[]? Diagrams = null,
    string? Key = null, ImportTag[]? Tags = null, string[]? Technologies = null,
    RelationshipDirection Direction = RelationshipDirection.Forward);

public sealed record ImportFlow(string? Name, string? Diagram, string? Owner, string[]? Steps);
public sealed record ImportBlockPlacement(string? Diagram, string? Block, double X, double Y);
public sealed record ImportBlockSize(string? Diagram, string? Block, double Width, double Height);
public sealed record ImportRelationshipBend(string? Diagram, string? Relationship, double X, double Y);
public sealed record ImportRelationshipStyle(string? Diagram, string? Relationship, RelationshipShape Shape,
    double LabelFraction, double LabelOffset, double? RouteOffset, double? RouteOffsetEnd = null);
public sealed record ImportTagGroup(string? Key, string? Name, ImportTagValue[]? Values);
public sealed record ImportTagValue(string? Key, string? Name, string? Color);
public sealed record ImportTag(string? Group, string? Value);
public sealed record ImportTechnology(string? Key, string? Name, string? Category, string? Documentation);
public sealed record ImportCodeBinding(string? Repository, string? Branch, string? Path);
