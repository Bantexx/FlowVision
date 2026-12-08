using System.Text.Json;
using FlowVision.Application;
using FlowVision.Domain;
using Microsoft.EntityFrameworkCore;

namespace FlowVision.Infrastructure;

/// <summary>Revision-checked C4 conversion and snapshot recovery in PostgreSQL.</summary>
public sealed class PostgresC4Migration(FlowDatabase db) : IC4MigrationStore
{
    private sealed record Row(int AppliedRevision, int? RestoredRevision, string Plan, string Original);

    public async Task<StoredC4Migration?> ReadC4Migration(Guid projectId, Guid operationId, CancellationToken ct)
    {
        var row = await db.Database.SqlQuery<Row>($"""
            SELECT "AppliedRevision", "RestoredRevision", "Plan"::text AS "Plan", "Original"::text AS "Original"
            FROM "C4Migrations" WHERE "ProjectId" = {projectId} AND "OperationId" = {operationId}
            """).SingleOrDefaultAsync(ct);
        return row is null ? null : new(new C4MigrationReceipt(operationId, row.AppliedRevision, row.RestoredRevision),
            JsonSerializer.Deserialize<C4MigrationPlan>(row.Plan, DraftGraph.JsonOptions)!, PostgresProjects.Decode(row.Original));
    }

    public async Task<bool> ApplyC4Migration(Project before, Project after, C4MigrationPlan plan, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        if (!await SwitchDraft(after, before.Revision, ct)) return false;
        var snapshot = PostgresProjects.Encode(before);
        // Check the stored representation before it becomes the only copy of the original draft.
        PostgresProjects.Decode(snapshot).ValidateAfterMerge();
        var decisions = JsonSerializer.Serialize(plan, DraftGraph.JsonOptions);
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "C4Migrations" ("ProjectId", "OperationId", "AppliedRevision", "MigrationVersion", "Plan", "Original")
            VALUES ({after.Id}, {plan.OperationId}, {after.Revision}, 1, CAST({decisions} AS jsonb), CAST({snapshot} AS jsonb))
            """, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    public async Task<bool> RestoreC4Migration(StoredC4Migration migration, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var source = migration.Original;
        source.Revision = migration.Receipt.AppliedRevision + 1;
        if (!await SwitchDraft(source, migration.Receipt.AppliedRevision, ct)) return false;
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE "C4Migrations" SET "RestoredRevision" = {source.Revision}
            WHERE "ProjectId" = {source.Id} AND "OperationId" = {migration.Receipt.OperationId}
            """, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    private async Task<bool> SwitchDraft(Project project, int expected, CancellationToken ct)
    {
        var updated = await db.Drafts.Where(draft => draft.Id == project.Id && draft.Revision == expected && draft.IsC4 != project.IsC4)
            .ExecuteUpdateAsync(set => set.SetProperty(draft => draft.Revision, project.Revision)
                .SetProperty(draft => draft.IsC4, project.IsC4), ct);
        if (updated == 0) return false;
        var hasOpenProposal = await db.Database.SqlQuery<int>($"""
            SELECT 1 AS "Value" FROM "ProjectProposals" WHERE "ProjectId" = {project.Id} AND "MergedRevision" IS NULL
            """).AnyAsync(ct);
        if (hasOpenProposal) throw new ModelException("conflict", "Завершите открытые предложения перед изменением формата.");
        await DraftGraph.Synchronize(db, project, ct);
        return true;
    }
}
