using System.Text.Json.Serialization;
using FlowVision.Application;

namespace FlowVision.WebApi.Modules.Projects;

internal static class ProposalEndpoints
{
    public static void MapProposalEndpoints(this RouteGroupBuilder project)
    {
        var proposals = project.MapGroup("/proposals");
        proposals.MapGet("", (Guid id, Proposals service, CancellationToken ct) => service.List(id, ct));
        proposals.MapPost("", (Guid id, CreateProposal input, Proposals service, CancellationToken ct) =>
            service.Create(id, input.Revision, input.Name, ct));
        proposals.MapGet("/{proposalId:guid}/preview", (Guid id, Guid proposalId, Proposals service, CancellationToken ct) =>
            service.Preview(id, proposalId, ct));
        proposals.MapPost("/{proposalId:guid}/batches/preview",
            (Guid id, Guid proposalId, ModelBatch batch, ModelBatches service, CancellationToken ct) =>
                service.Run(id, proposalId, batch, commit: false, ct));
        proposals.MapPost("/{proposalId:guid}/batches",
            (Guid id, Guid proposalId, ModelBatch batch, ModelBatches service, CancellationToken ct) =>
                service.Run(id, proposalId, batch, commit: true, ct));
        proposals.MapPost("/{proposalId:guid}/apply",
            (Guid id, Guid proposalId, ApplyProposal input, Proposals service, CancellationToken ct) =>
                service.Apply(id, proposalId, input.DraftRevision, input.ProposalRevision, input.Resolutions, ct));
    }
}

public sealed record CreateProposal(string Name, [property: JsonRequired] int Revision);
public sealed record ApplyProposal([property: JsonRequired] int DraftRevision,
    [property: JsonRequired] int ProposalRevision, Dictionary<string, MergeChoice>? Resolutions);
