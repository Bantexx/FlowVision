namespace FlowVision.Actuality;

/// <summary>Storage for implementation checks and the component review journal.</summary>
public interface IActualityStore
{
    Task<PathCheckTarget[]> DueChecks(string[] repositories, DateTimeOffset cutoff, int limit, CancellationToken ct);
    Task<PathObservation?> Latest(Guid projectId, Guid componentId, Guid bindingId, CancellationToken ct);
    Task Record(PathObservation observation, CancellationToken ct);
    Task<ReviewNote[]> Notes(Guid projectId, Guid componentId, CancellationToken ct);
    Task Add(ReviewNote note, CancellationToken ct);
    Task<ReviewNote?> Resolve(Guid projectId, Guid componentId, Guid noteId, string resolution, DateTimeOffset now, CancellationToken ct);
}
