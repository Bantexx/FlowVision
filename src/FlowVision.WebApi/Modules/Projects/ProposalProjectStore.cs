using FlowVision.Application;
using FlowVision.Domain;

namespace FlowVision.WebApi.Modules.Projects;

internal sealed class ProposalProjectStore(IProposalStore proposals, IProjectStore main, Guid proposalId) : IProjectStore
{
    public Task<Project?> Read(Guid id, Guid? version, CancellationToken ct) =>
        version.HasValue ? throw InvalidContext() : proposals.ReadWork(id, proposalId, ct);

    public Task<bool> Save(Project project, int expectedRevision, CancellationToken ct) =>
        proposals.SaveWork(proposalId, project, expectedRevision, ct);

    public Task<VersionSummary[]> Versions(Guid id, CancellationToken ct) => main.Versions(id, ct);
    public Task<ProjectSummary[]> List(CancellationToken ct) => throw InvalidContext();
    public Task Add(Project project, CancellationToken ct) => throw InvalidContext();
    public Task<bool> Publish(Project snapshot, VersionSummary version, CancellationToken ct) => throw InvalidContext();

    private static ModelException InvalidContext() => new("invalid", "Операция недоступна в предложении изменений.");
}
