using FlowVision.Domain;

namespace FlowVision.Application;

public enum ModelCommandKind { CreateElement, CreateView, PlaceElement, Connect, ShowRelationship }
public enum LayoutDirection { LeftToRight, TopToBottom }

public sealed record ModelCommand(ModelCommandKind Kind, string? Key = null, string? Name = null,
    string? Description = null, C4Type? Type = null, C4ViewKind? ViewKind = null, bool Primary = true,
    string? Parent = null, string? Focus = null, string? View = null, string? Element = null,
    string? Source = null, string? Target = null, string? Relationship = null,
    RelationshipProtocol Protocol = RelationshipProtocol.Other, double? X = null, double? Y = null);
public sealed record LayoutRequest(string View, LayoutDirection Direction = LayoutDirection.LeftToRight,
    string[]? ReadingOrder = null, string[]? Pinned = null, bool KeepExisting = true);
public sealed record ModelBatch(Guid OperationId, int Revision, ModelCommand[] Commands, LayoutRequest[]? Layouts = null,
    int SchemaVersion = 1);
public sealed record BatchIssue(string Path, string Code, string Message, string[]? Allowed = null);
public sealed record MapDiagnostics(Guid DiagramId, int CardOverlaps, int LabelOverlaps, int LinesThroughCards,
    int LineCrossings, Guid[] OutsideFocus, string[] RecommendedViews);
public sealed record ModelBatchResult(int Revision, IReadOnlyDictionary<string, Guid> Objects, BatchIssue[] Errors,
    MapDiagnostics[] Diagnostics, Project? Candidate);
public sealed record StoredModelBatch(ModelBatch Batch, ModelBatchResult Result);
