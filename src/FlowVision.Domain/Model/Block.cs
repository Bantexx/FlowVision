namespace FlowVision.Domain;

/// <summary>A logical block that groups components across the project.</summary>
public sealed record Block(Guid Id, string Name, string Color);
