using FlowVision.Domain;

namespace FlowVision.Application;

public interface IProposalStore
{
    Task<ProposalSummary[]> List(Guid projectId, CancellationToken ct);
    Task<Project?> ReadDraft(Guid projectId, CancellationToken ct);
    Task<ProposalDocument?> Read(Guid projectId, Guid proposalId, CancellationToken ct);
    Task<Project?> ReadWork(Guid projectId, Guid proposalId, CancellationToken ct);
    Task<ProposalSummary?> Create(Project draft, string name, CancellationToken ct);
    Task<bool> SaveWork(Guid proposalId, Project work, int expectedRevision, CancellationToken ct);
    Task<ProposalMerge?> Apply(Guid proposalId, Project merged, int draftRevision, int proposalRevision, CancellationToken ct);
}
