using System.Text.Json.Serialization;
using FlowVision.Domain;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;

namespace FlowVision.Actuality;

internal static class ActualityEndpoints
{
    public static void Map(IEndpointRouteBuilder app)
    {
        var actuality = app.MapGroup("/api/projects/{id:guid}/components/{componentId:guid}/actuality");
        actuality.MapGet("", (Guid id, Guid componentId, Guid? version, Guid? proposal, Actuality service, CancellationToken ct) =>
            service.Read(id, componentId, version, proposal.HasValue, ct));
        actuality.MapPost("/notes", (Guid id, Guid componentId, Guid? proposal, AddReviewNote input, Actuality service, CancellationToken ct) =>
            proposal.HasValue ? throw NotesOutsideProposal() : service.AddNote(id, componentId, input.Revision, input.Text, ct));
        actuality.MapPut("/notes/{noteId:guid}",
            (Guid id, Guid componentId, Guid noteId, Guid? proposal, ResolveReviewNote input, Actuality service, CancellationToken ct) =>
                proposal.HasValue ? throw NotesOutsideProposal() : service.Resolve(id, componentId, noteId, input.Resolution, ct));
    }

    private static ModelException NotesOutsideProposal() =>
        new("invalid", "Журнал замечаний редактируется в основном проекте.");
}

internal sealed record AddReviewNote(string Text, [property: JsonRequired] int Revision);
internal sealed record ResolveReviewNote(string Resolution);
