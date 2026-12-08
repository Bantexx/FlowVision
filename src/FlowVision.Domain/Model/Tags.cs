namespace FlowVision.Domain;

public sealed record TagGroup(Guid Id, string Name);
public sealed record TagValue(Guid Id, Guid GroupId, string Name, string Color);
public sealed record TagAssignment(Guid ObjectId, Guid GroupId, Guid ValueId);
