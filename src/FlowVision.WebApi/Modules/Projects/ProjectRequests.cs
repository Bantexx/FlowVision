using System.Text.Json.Serialization;
using FlowVision.Domain;

namespace FlowVision.WebApi.Modules.Projects;

public sealed record CreateProject(string Name, bool IsC4 = false);
public sealed record RenameDiagram(string Name, [property: JsonRequired] int Revision);
public sealed record CreateDiagram(string Name, [property: JsonRequired] int Revision,
    Guid? ScopeId = null, C4ViewKind? ViewKind = null, bool IsPrimary = true);
public sealed record SetDiagramDisplay(bool ShowStatuses, bool ShowTechnologies, [property: JsonRequired] int Revision);
public sealed record CreateComponent(string Name, string? Description, Guid? ParentId, Guid? DiagramId,
    [property: JsonRequired] int Revision,
    ComponentKind Kind = ComponentKind.Service,
    ComponentStatus Status = ComponentStatus.Active,
    Guid? BlockId = null, C4Type? C4Type = null);
public sealed record MoveComponent(Guid ParentId, [property: JsonRequired] int Revision);
public sealed record EditComponent(string Name, string? Description, Guid? ParentId,
    [property: JsonRequired] int Revision,
    ComponentKind? Kind = null,
    ComponentStatus? Status = null,
    Guid? BlockId = null,
    Guid? DiagramId = null);
public sealed record SetPlacement([property: JsonRequired] double X, [property: JsonRequired] double Y, [property: JsonRequired] int Revision);
public sealed record SetComponentPlacement([property: JsonRequired] double X, [property: JsonRequired] double Y,
    [property: JsonRequired] int Revision, BlockFrame? Frame = null);
public sealed record SetBlockSize([property: JsonRequired] double Width, [property: JsonRequired] double Height, [property: JsonRequired] int Revision);
public sealed record MoveBlock([property: JsonRequired] double X, [property: JsonRequired] double Y,
    [property: JsonRequired] double DeltaX, [property: JsonRequired] double DeltaY, [property: JsonRequired] int Revision);
public sealed record CreateRelationship(Guid SourceId, Guid TargetId, string Name, [property: JsonRequired] int Revision,
    RelationshipProtocol Protocol = RelationshipProtocol.Other, RelationshipDirection Direction = RelationshipDirection.Forward);
public sealed record RenameRelationship(string Name, [property: JsonRequired] int Revision,
    RelationshipProtocol? Protocol = null, RelationshipDirection? Direction = null, bool Reverse = false, bool ConfirmFlows = false);
public sealed record StyleRelationship(RelationshipShape Shape, [property: JsonRequired] double LabelFraction,
    [property: JsonRequired] double LabelOffset, double? RouteOffset, [property: JsonRequired] int Revision,
    double? RouteOffsetEnd = null);
public sealed record CreateBlock(string Name, [property: JsonRequired] int Revision, string? Color = null);
public sealed record SaveTagGroup(string Name, [property: JsonRequired] int Revision);
public sealed record SaveTagValue(string Name, string? Color, [property: JsonRequired] int Revision);
public sealed record AssignTag([property: JsonRequired] Guid? ValueId, [property: JsonRequired] int Revision);
public sealed record SaveTechnology(string Name, string Category, string? Documentation, [property: JsonRequired] int Revision);
public sealed record SaveCodeBinding(string Repository, string Branch, string Path, [property: JsonRequired] int Revision);
public sealed record ChangeRevision([property: JsonRequired] int Revision);
public sealed record SaveFlow(string Name, Guid DiagramId, Guid? OwnerId, Guid[] Steps, [property: JsonRequired] int Revision);
public sealed record PublishProject(string Name, [property: JsonRequired] int Revision);
