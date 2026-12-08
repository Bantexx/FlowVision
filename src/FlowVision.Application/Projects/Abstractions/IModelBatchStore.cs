using FlowVision.Domain;

namespace FlowVision.Application;

/// <summary>Saves an agent command batch and its idempotency receipt with the proposal document.</summary>
public interface IModelBatchStore
{
    Task<StoredModelBatch?> ReadBatch(Guid projectId, Guid proposalId, Guid operationId, CancellationToken ct);
    Task<bool> SaveBatch(Guid proposalId, Project work, ModelBatch batch, ModelBatchResult result, CancellationToken ct);
}
