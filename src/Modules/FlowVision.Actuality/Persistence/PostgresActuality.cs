using Microsoft.EntityFrameworkCore;

namespace FlowVision.Actuality.Persistence;

internal sealed class PostgresActuality(ActualityDatabase db) : IActualityStore
{
    private sealed record ObservationRow(Guid Id, Guid ProjectId, Guid ComponentId, Guid BindingId,
        DateTimeOffset CheckedAt, string Status, string? CommitSha);

    // Read current project bindings and their last observations together so changed bindings become due.
    public Task<PathCheckTarget[]> DueChecks(string[] repositories, DateTimeOffset cutoff, int limit, CancellationToken ct) =>
        db.Database.SqlQuery<PathCheckTarget>($"""
            SELECT binding."ProjectId", binding."ComponentId", binding."Id" AS "BindingId",
                binding."Repository", binding."Branch", binding."Path"
            FROM "CodeBindings" binding
            LEFT JOIN LATERAL (
                SELECT observed."CheckedAt" FROM "PathObservations" observed
                WHERE observed."ProjectId" = binding."ProjectId" AND observed."ComponentId" = binding."ComponentId"
                  AND observed."BindingId" = binding."Id"
                ORDER BY observed."CheckedAt" DESC LIMIT 1
            ) last_check ON true
            WHERE binding."Repository" = ANY({repositories})
              AND (last_check."CheckedAt" IS NULL OR last_check."CheckedAt" < {cutoff})
            ORDER BY last_check."CheckedAt" NULLS FIRST, binding."ProjectId", binding."ComponentId"
            LIMIT {limit}
            """).ToArrayAsync(ct);

    public async Task<PathObservation?> Latest(Guid projectId, Guid componentId, Guid bindingId, CancellationToken ct)
    {
        var row = await db.Database.SqlQuery<ObservationRow>($"""
            SELECT * FROM "PathObservations" WHERE "ProjectId" = {projectId} AND "ComponentId" = {componentId}
                AND "BindingId" = {bindingId}
            ORDER BY "CheckedAt" DESC, "Id" LIMIT 1
            """).SingleOrDefaultAsync(ct);
        return row is null ? null : new PathObservation(row.Id, row.ProjectId, row.ComponentId, row.BindingId,
            row.CheckedAt, Enum.Parse<PathCheckStatus>(row.Status), row.CommitSha);
    }

    public async Task Record(PathObservation observation, CancellationToken ct) =>
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "PathObservations" ("Id", "ProjectId", "ComponentId", "BindingId", "CheckedAt", "Status", "CommitSha")
            VALUES ({observation.Id}, {observation.ProjectId}, {observation.ComponentId}, {observation.BindingId},
                {observation.CheckedAt}, {observation.Status.ToString()}, {observation.CommitSha})
            ON CONFLICT ("Id") DO NOTHING
            """, ct);

    public Task<ReviewNote[]> Notes(Guid projectId, Guid componentId, CancellationToken ct) =>
        db.Database.SqlQuery<ReviewNote>($"""
            SELECT * FROM "ReviewNotes" WHERE "ProjectId" = {projectId} AND "ComponentId" = {componentId}
            ORDER BY "CreatedAt" DESC, "Id"
            """).ToArrayAsync(ct);

    public async Task Add(ReviewNote note, CancellationToken ct) =>
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "ReviewNotes" ("Id", "ProjectId", "ComponentId", "BindingId", "ProjectRevision", "Text", "CreatedAt")
            VALUES ({note.Id}, {note.ProjectId}, {note.ComponentId}, {note.BindingId}, {note.ProjectRevision}, {note.Text}, {note.CreatedAt})
            """, ct);

    public async Task<ReviewNote?> Resolve(Guid projectId, Guid componentId, Guid noteId, string resolution, DateTimeOffset now,
        CancellationToken ct)
    {
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE "ReviewNotes" SET "Resolution" = {resolution}, "ResolvedAt" = {now}
            WHERE "ProjectId" = {projectId} AND "ComponentId" = {componentId} AND "Id" = {noteId} AND "ResolvedAt" IS NULL
            """, ct);
        return await db.Database.SqlQuery<ReviewNote>($"""
            SELECT * FROM "ReviewNotes" WHERE "ProjectId" = {projectId} AND "ComponentId" = {componentId} AND "Id" = {noteId}
            """).SingleOrDefaultAsync(ct);
    }
}
