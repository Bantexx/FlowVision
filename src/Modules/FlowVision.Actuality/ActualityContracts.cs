using FlowVision.Domain;

namespace FlowVision.Actuality;

public enum PathCheckStatus { Found, Missing, AccessDenied, Unavailable, TemporaryFailure }
public sealed record PathObservation(Guid Id, Guid ProjectId, Guid ComponentId, Guid BindingId, DateTimeOffset CheckedAt,
    PathCheckStatus Status, string? CommitSha);
public sealed record ReviewNote(Guid Id, Guid ProjectId, Guid ComponentId, Guid? BindingId, int ProjectRevision,
    string Text, DateTimeOffset CreatedAt, string? Resolution, DateTimeOffset? ResolvedAt);
public sealed record ActualityView(CodeBinding? Binding, PathObservation? LastCheck, ReviewNote[] Notes);
public sealed record PathCheckTarget(Guid ProjectId, Guid ComponentId, Guid BindingId, string Repository, string Branch, string Path);
