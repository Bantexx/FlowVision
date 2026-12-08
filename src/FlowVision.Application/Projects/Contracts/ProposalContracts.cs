using System.Text.Json.Nodes;
using FlowVision.Domain;

namespace FlowVision.Application;

public sealed record ProposalSummary(Guid Id, string Name, int BaseRevision, int Revision, int? MergedRevision)
{
    public string Status => MergedRevision.HasValue ? "Merged" : "Open";
}

public sealed record ProposalDocument(ProposalSummary Summary, Project Base, Project Work);
public enum MergeChoice { Current, Proposal }
public sealed record MergeChange(string Collection, string ObjectKey, string Name, string? Field, string Action,
    JsonNode? Current, JsonNode? Proposal);
public sealed record MergeConflict(string Key, string Collection, string ObjectKey, string Name, string? Field,
    JsonNode? Base, JsonNode? Current, JsonNode? Proposal);
public sealed record ProposalPreview(int DraftRevision, int ProposalRevision, MergeChange[] Changes, MergeConflict[] Conflicts,
    string? Problem);
public sealed record ProposalMerge(Guid ProposalId, int Revision);
public sealed record ProposalApply(ProposalMerge? Merge, ProposalPreview? Preview);
