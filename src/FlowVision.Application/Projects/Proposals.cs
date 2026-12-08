using FlowVision.Domain;

namespace FlowVision.Application;

public sealed class Proposals(IProposalStore store)
{
    public async Task<ProposalSummary[]> List(Guid id, CancellationToken ct)
    {
        await Draft(id, ct);
        return await store.List(id, ct);
    }

    public async Task<ProposalSummary> Create(Guid id, int expected, string? name, CancellationToken ct)
    {
        var draft = await Draft(id, ct);
        if (draft.Revision != expected) throw Project.Conflict();
        return await store.Create(draft, Project.Create(name).Name, ct) ?? throw Project.Conflict();
    }

    public async Task<ProposalPreview> Preview(Guid id, Guid proposalId, CancellationToken ct)
    {
        var proposal = await Read(id, proposalId, ct);
        return ProposalMerger.Compare(await Draft(id, ct), proposal).Preview;
    }

    public async Task<ProposalApply> Apply(Guid id, Guid proposalId, int draftRevision, int proposalRevision,
        IReadOnlyDictionary<string, MergeChoice>? choices, CancellationToken ct)
    {
        var proposal = await Read(id, proposalId, ct);
        if (proposal.Summary.MergedRevision is int mergedRevision)
            return new(new ProposalMerge(proposalId, mergedRevision), null);

        var draft = await Draft(id, ct);
        if (draft.Revision != draftRevision || proposal.Summary.Revision != proposalRevision)
            return new(null, ProposalMerger.Compare(draft, proposal).Preview);
        var (merged, preview) = ProposalMerger.Compare(draft, proposal, choices);
        if (preview.Problem is not null || preview.Conflicts.Length > 0)
            return new(null, ProposalMerger.Compare(draft, proposal).Preview with { Problem = preview.Problem });

        merged.Revision = draft.Revision + 1;
        var result = await store.Apply(proposalId, merged, draftRevision, proposalRevision, ct);
        if (result is not null) return new(result, null);
        proposal = await Read(id, proposalId, ct);
        if (proposal.Summary.MergedRevision is int saved) return new(new ProposalMerge(proposalId, saved), null);
        return new(null, ProposalMerger.Compare(await Draft(id, ct), proposal).Preview);
    }

    private async Task<ProposalDocument> Read(Guid id, Guid proposalId, CancellationToken ct) =>
        await store.Read(id, proposalId, ct) ?? throw Project.Missing("Предложение");

    private async Task<Project> Draft(Guid id, CancellationToken ct) =>
        await store.ReadDraft(id, ct) ?? throw Project.Missing("Проект");
}
