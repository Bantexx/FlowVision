namespace FlowVision.Domain;

/// <summary>The position of a shared component on one diagram.</summary>
public sealed record Placement(Guid DiagramId, Guid ComponentId, double X, double Y);

/// <summary>The last position of a block on one diagram, used when the block has no placed members.</summary>
public sealed record BlockPlacement(Guid DiagramId, Guid BlockId, double X, double Y);

public sealed record BlockSize(Guid DiagramId, Guid BlockId, double Width, double Height);

/// <summary>Map coordinates and dimensions of a block frame.</summary>
public sealed record BlockFrame(double X, double Y, double Width, double Height);

public sealed record RelationshipBend(Guid DiagramId, Guid RelationshipId, double X, double Y);
