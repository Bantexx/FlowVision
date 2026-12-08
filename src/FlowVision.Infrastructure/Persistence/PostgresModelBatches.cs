using System.Text.Json;
using FlowVision.Application;
using FlowVision.Domain;
using Microsoft.EntityFrameworkCore;

namespace FlowVision.Infrastructure;

/// <summary>Persists a proposal command receipt with its corresponding work revision.</summary>
public sealed class PostgresModelBatches(FlowDatabase db) : IModelBatchStore
{
    public async Task<StoredModelBatch?> ReadBatch(Guid projectId, Guid proposalId, Guid operationId, CancellationToken ct)
    {
        var json = await db.Database.SqlQuery<string>($"""
            SELECT "Document"::text AS "Value" FROM "ProposalBatches"
            WHERE "ProjectId" = {projectId} AND "ProposalId" = {proposalId} AND "OperationId" = {operationId}
            """).SingleOrDefaultAsync(ct);
        return json is null ? null : JsonSerializer.Deserialize<StoredModelBatch>(json, DraftGraph.JsonOptions);
    }

    public async Task<bool> SaveBatch(Guid proposalId, Project work, ModelBatch batch, ModelBatchResult result, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var updated = await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE "ProjectProposals" SET "Revision" = {work.Revision}, "WorkDocument" = CAST({PostgresProjects.Encode(work)} AS jsonb)
            WHERE "ProjectId" = {work.Id} AND "Id" = {proposalId} AND "Revision" = {batch.Revision} AND "MergedRevision" IS NULL
            """, ct);
        if (updated == 0) return false;
        var receipt = JsonSerializer.Serialize(new StoredModelBatch(batch, result), DraftGraph.JsonOptions);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "ProposalBatches" ("ProjectId", "ProposalId", "OperationId", "Document")
            VALUES ({work.Id}, {proposalId}, {batch.OperationId}, CAST({receipt} AS jsonb))
            """, ct);
        await transaction.CommitAsync(ct);
        return true;
    }
}
