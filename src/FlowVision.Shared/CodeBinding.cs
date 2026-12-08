namespace FlowVision.Domain;

/// <summary>A particular revision of a component's link to its implementation.</summary>
public sealed record CodeBinding(Guid Id, Guid ComponentId, string Repository, string Branch, string Path);
