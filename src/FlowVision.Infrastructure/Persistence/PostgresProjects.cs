using System.Text.Json;
using FlowVision.Application;
using FlowVision.Domain;
using Microsoft.EntityFrameworkCore;

namespace FlowVision.Infrastructure;

public sealed class PostgresProjects(FlowDatabase db) : IProjectStore
{
    private sealed record StoredProject(int Schema, Project Project);

    public Task<ProjectSummary[]> List(CancellationToken ct) =>
        db.Drafts.OrderBy(row => row.Name).ThenBy(row => row.Id)
            .Select(row => new ProjectSummary(row.Id, row.Name)).ToArrayAsync(ct);

    public async Task Add(Project project, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        db.Drafts.Add(new DraftRow(project.Id, project.Name, project.Revision, project.IsC4));
        await db.SaveChangesAsync(ct);
        await DraftGraph.Synchronize(db, project, ct);
        await transaction.CommitAsync(ct);
    }

    public async Task<Project?> Read(Guid id, Guid? version, CancellationToken ct)
    {
        var document = version is Guid published
            ? await db.Publications.Where(row => row.ProjectId == id && row.Id == published)
                .Select(row => row.Document).SingleOrDefaultAsync(ct)
            : await db.Database.SqlQuery<string>($"""SELECT "Document" AS "Value" FROM "DraftGraph" WHERE "Id" = {id}""")
                .SingleOrDefaultAsync(ct);
        if (document is null) return null;
        return Decode(document);
    }

    public async Task<bool> Save(Project project, int expectedRevision, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var updated = await db.Drafts.Where(row => row.Id == project.Id && row.Revision == expectedRevision)
            .ExecuteUpdateAsync(set => set.SetProperty(row => row.Revision, project.Revision), ct);
        if (updated == 0) return false;
        await DraftGraph.Synchronize(db, project, ct);
        await transaction.CommitAsync(ct);
        return true;
    }

    public Task<VersionSummary[]> Versions(Guid id, CancellationToken ct) =>
        db.Publications.Where(row => row.ProjectId == id).OrderByDescending(row => row.PublishedAt)
            .ThenBy(row => row.Id)
            .Select(row => new VersionSummary(row.Id, row.Name, row.Revision, row.PublishedAt)).ToArrayAsync(ct);

    public async Task<bool> Publish(Project snapshot, VersionSummary version, CancellationToken ct)
    {
        var document = Encode(snapshot);
        return await db.Database.ExecuteSqlInterpolatedAsync($"""
            INSERT INTO "Publications" ("Id", "ProjectId", "Name", "Revision", "PublishedAt", "Document")
            SELECT {version.Id}, "Id", {version.Name}, "Revision", {version.PublishedAt}, CAST({document} AS jsonb)
            FROM "Drafts" WHERE "Id" = {snapshot.Id} AND "Revision" = {snapshot.Revision}
            FOR SHARE
            """, ct) == 1;
    }

    internal static string Encode(Project project) => JsonSerializer.Serialize(new StoredProject(1, project), DraftGraph.JsonOptions);

    internal static Project Decode(string document) =>
        JsonSerializer.Deserialize<StoredProject>(document, DraftGraph.JsonOptions) is { Schema: 1 } stored
            ? stored.Project : throw new InvalidOperationException("Unknown project document schema.");
}
