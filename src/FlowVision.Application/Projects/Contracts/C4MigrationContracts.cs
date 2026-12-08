using FlowVision.Domain;

namespace FlowVision.Application;

public enum BlockMigrationMode { Element, Tag, Decoration }
public sealed record C4ComponentDecision(Guid Id, C4Type Type, bool Move = false, Guid? ParentId = null);
public sealed record C4BlockDecision(Guid Id, BlockMigrationMode Mode, Guid? ElementId = null, C4Type? Type = null,
    Guid? ParentId = null, Guid[]? MoveMembers = null);
public sealed record C4MapDecision(Guid Id, C4ViewKind ViewKind, Guid? FocusId, bool IsPrimary = true,
    string? Name = null, Guid[]? OmitCards = null, Guid[]? HideLinks = null);
public sealed record C4EndpointDecision(Guid RelationshipId, Guid? SourceId, Guid? TargetId);
public sealed record C4NewElement(Guid Id, string Name, C4Type Type, Guid? ParentId = null);
public sealed record C4MigrationPlan(Guid OperationId, int Revision, C4ComponentDecision[] Components,
    C4BlockDecision[] Blocks, C4MapDecision[] Maps, C4EndpointDecision[] Endpoints,
    C4NewElement[]? NewElements = null);

public sealed record LegacyBlockReport(Block Block, Component[] Members, Relationship[] Incoming, Relationship[] Outgoing,
    Placement[] MemberPlacements, BlockPlacement[] Frames, BlockSize[] Sizes, Flow[] Flows);
public sealed record C4MigrationReport(int Revision, bool IsC4, LegacyBlockReport[] Blocks, Diagram[] Maps,
    ProposalSummary[] OpenProposals);
public sealed record C4MigrationPreview(int Revision, Project? Candidate, string[] Conflicts, IReadOnlyDictionary<Guid, Guid?> BlockToElement);
public sealed record C4MigrationReceipt(Guid OperationId, int AppliedRevision, int? RestoredRevision);
public sealed record StoredC4Migration(C4MigrationReceipt Receipt, C4MigrationPlan Plan, Project Original);
