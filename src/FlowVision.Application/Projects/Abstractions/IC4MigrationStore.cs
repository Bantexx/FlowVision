using FlowVision.Domain;

namespace FlowVision.Application;

/// <summary>Atomically switches a draft and records the exact source and decisions.</summary>
public interface IC4MigrationStore
{
    Task<StoredC4Migration?> ReadC4Migration(Guid projectId, Guid operationId, CancellationToken ct);
    Task<bool> ApplyC4Migration(Project before, Project after, C4MigrationPlan plan, CancellationToken ct);
    Task<bool> RestoreC4Migration(StoredC4Migration migration, CancellationToken ct);
}
