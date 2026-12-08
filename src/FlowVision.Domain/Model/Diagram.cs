namespace FlowVision.Domain;

/// <summary>A view with an optional component whose contents it describes.</summary>
public sealed record Diagram(Guid Id, string Name, Guid? ScopeId, C4ViewKind? ViewKind = null, bool IsPrimary = true,
    bool ShowStatuses = true, bool ShowTechnologies = false);
