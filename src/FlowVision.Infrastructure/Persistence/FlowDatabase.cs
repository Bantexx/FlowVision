using System.Text.Json;
using FlowVision.Application;
using FlowVision.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

public sealed class FlowDatabase(DbContextOptions<FlowDatabase> options) : DbContext(options)
{
    internal DbSet<DraftRow> Drafts => Set<DraftRow>();
    internal DbSet<VersionRow> Publications => Set<VersionRow>();

    protected override void OnModelCreating(ModelBuilder model) => ProjectSchema.Configure(model, c4: true);
}

internal sealed record DraftRow(Guid Id, string Name, int Revision, bool IsC4);
internal sealed record VersionRow(Guid Id, Guid ProjectId, string Name, int Revision, DateTimeOffset PublishedAt, string Document);
