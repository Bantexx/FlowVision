namespace FlowVision.Domain;

/// <summary>An ordered sequence of relationships on a diagram.</summary>
public sealed record Flow(Guid Id, string Name, Guid DiagramId, Guid? OwnerId, Guid[] Steps);
