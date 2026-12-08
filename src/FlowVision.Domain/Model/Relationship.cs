using System.Text.Json.Serialization;

namespace FlowVision.Domain;

[JsonConverter(typeof(JsonStringEnumConverter<RelationshipDirection>))]
public enum RelationshipDirection { Forward, Bidirectional, Undirected }

[JsonConverter(typeof(JsonStringEnumConverter<RelationshipShape>))]
public enum RelationshipShape { Legacy, Curve, Straight, Orthogonal }

/// <summary>A relationship and its shared semantics in the model.</summary>
public sealed record Relationship(Guid Id, Guid SourceId, Guid TargetId, string Name,
    bool SourceIsBlock = false, bool TargetIsBlock = false, RelationshipProtocol Protocol = RelationshipProtocol.Other,
    RelationshipDirection Direction = RelationshipDirection.Forward);

/// <summary>Presentation of a model relationship on one diagram.</summary>
public sealed record VisibleRelationship(Guid DiagramId, Guid RelationshipId);

/// <summary>Local geometry and label position for one appearance of a relationship.</summary>
public sealed record RelationshipStyle(Guid DiagramId, Guid RelationshipId, RelationshipShape Shape,
    double LabelFraction, double LabelOffset, double? RouteOffset, double? RouteOffsetEnd = null);
