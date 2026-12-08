namespace FlowVision.Domain;

public sealed record Technology(Guid Id, string Name, string Category, string? Documentation);
public sealed record TechnologyAssignment(Guid ObjectId, Guid TechnologyId);
