using FlowVision.Application;
using FlowVision.Domain;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace FlowVision.Infrastructure;

public sealed class PostgresProposals(FlowDatabase db, PostgresProjects projects) : IProposalStore
{
    private sealed record ProposalRow(Guid Id, string Name, int BaseRevision, int Revision, int? MergedRevision,
        string BaseDocument, string WorkDocument);
    private sealed record ProposalRevision(int Revision, int? MergedRevision);

    public Task<Project?> ReadDraft(Guid projectId, CancellationToken ct) => projects.Read(projectId, null, ct);

    public Task<ProposalSummary[]> List(Guid projectId, CancellationToken ct) =>
        db.Database.SqlQuery<ProposalSummary>($"""
            SELECT "Id", "Name", "BaseRevision", "Revision", "MergedRevision"
            FROM "ProjectProposals" WHERE "ProjectId" = {projectId} ORDER BY "Name", "Id"
            """).ToArrayAsync(ct);

    public async Task<ProposalDocument?> Read(Guid projectId, Guid proposalId, CancellationToken ct)
    {
        var row = await db.Database.SqlQuery<ProposalRow>($"""
            SELECT "Id", "Name", "BaseRevision", "Revision", "MergedRevision",
                "BaseDocument"::text AS "BaseDocument", "WorkDocument"::text AS "WorkDocument"
            FROM "ProjectProposals" WHERE "ProjectId" = {projectId} AND "Id" = {proposalId}
            """).SingleOrDefaultAsync(ct);
        return row is null ? null : new(new ProposalSummary(row.Id, row.Name, row.BaseRevision, row.Revision, row.MergedRevision),
            PostgresProjects.Decode(row.BaseDocument), PostgresProjects.Decode(row.WorkDocument));
    }

    public async Task<Project?> ReadWork(Guid projectId, Guid proposalId, CancellationToken ct)
    {
        var document = await db.Database.SqlQuery<string>($"""
            SELECT "WorkDocument"::text AS "Value" FROM "ProjectProposals"
            WHERE "ProjectId" = {projectId} AND "Id" = {proposalId}
            """).SingleOrDefaultAsync(ct);
        return document is null ? null : PostgresProjects.Decode(document);
    }

    public async Task<ProposalSummary?> Create(Project draft, string name, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        var document = PostgresProjects.Encode(draft);
        var created = await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "ProjectProposals" ("ProjectId", "Id", "Name", "BaseRevision", "Revision", "BaseDocument", "WorkDocument")
            SELECT "Id", {id}, {name}, "Revision", 0, CAST({document} AS jsonb),
                jsonb_set(CAST({document} AS jsonb), ARRAY['Project', 'Revision'], '0')
            FROM "Drafts" WHERE "Id" = {draft.Id} AND "Revision" = {draft.Revision}
            FOR SHARE
            """, ct);
        return created == 1 ? new ProposalSummary(id, name, draft.Revision, 0, null) : null;
    }

    public async Task<bool> SaveWork(Guid proposalId, Project work, int expectedRevision, CancellationToken ct) =>
        await db.Database.ExecuteSqlInterpolatedAsync($"""
            UPDATE "ProjectProposals"
            SET "Revision" = {work.Revision}, "WorkDocument" = CAST({PostgresProjects.Encode(work)} AS jsonb)
            WHERE "ProjectId" = {work.Id} AND "Id" = {proposalId} AND "Revision" = {expectedRevision} AND "MergedRevision" IS NULL
            """, ct) == 1;

    public async Task<ProposalMerge?> Apply(Guid proposalId, Project merged, int draftRevision, int proposalRevision, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        try
        {
            var locked = await db.Database.SqlQuery<ProposalRevision>($"""
                SELECT "Revision", "MergedRevision" FROM "ProjectProposals"
                WHERE "ProjectId" = {merged.Id} AND "Id" = {proposalId} FOR UPDATE
                """).ToArrayAsync(ct);
            var row = locked.SingleOrDefault();
            if (row?.MergedRevision is int previous) return new ProposalMerge(proposalId, previous);
            if (row?.Revision != proposalRevision) return null;

            var updated = await db.Drafts.Where(draft => draft.Id == merged.Id && draft.Revision == draftRevision)
                .ExecuteUpdateAsync(update => update.SetProperty(draft => draft.Revision, merged.Revision), ct);
            if (updated == 0) return null;
            await DraftGraph.Synchronize(db, merged, ct);
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                UPDATE "ProjectProposals" SET "MergedRevision" = {merged.Revision}
                WHERE "ProjectId" = {merged.Id} AND "Id" = {proposalId}
                """, ct);
            await transaction.CommitAsync(ct);
            return new ProposalMerge(proposalId, merged.Revision);
        }
        catch (PostgresException error) when (error.SqlState is PostgresErrorCodes.ForeignKeyViolation
            or PostgresErrorCodes.UniqueViolation or PostgresErrorCodes.CheckViolation)
        {
            throw new ModelException("invalid", "Объединённая модель нарушает целостность проекта.");
        }
    }
}
