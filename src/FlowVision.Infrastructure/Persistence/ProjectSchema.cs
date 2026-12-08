using Microsoft.EntityFrameworkCore;

namespace FlowVision.Infrastructure;

internal static class ProjectSchema
{
    internal static void Configure(ModelBuilder model, bool legacy = false, bool c4 = false)
    {
        model.HasAnnotation("ProductVersion", "10.0.14")
            .HasAnnotation("Relational:MaxIdentifierLength", 63);
        NpgsqlModelBuilderExtensions.UseIdentityByDefaultColumns(model);
        model.Entity<DraftRow>(row =>
        {
            row.ToTable("Drafts");
            row.HasKey(value => value.Id);
            row.Property(value => value.Id).HasColumnType("uuid").ValueGeneratedNever();
            row.Property(value => value.Revision).HasColumnType("integer");
            row.Property(value => value.Name).IsRequired().HasColumnType("text");
            if (c4) row.Property(value => value.IsC4).HasColumnType("boolean");
            else row.Ignore(value => value.IsC4);
            if (legacy) row.Property<string>("Document").IsRequired().HasColumnType("jsonb");
        });
        model.Entity<VersionRow>(row =>
        {
            row.ToTable("Publications");
            row.HasKey(value => value.Id);
            row.Property(value => value.Id).HasColumnType("uuid").ValueGeneratedNever();
            row.Property(value => value.Revision).HasColumnType("integer");
            row.Property(value => value.Name).IsRequired().HasColumnType("text");
            row.Property(value => value.Document).IsRequired().HasColumnType("jsonb");
            row.Property(value => value.ProjectId).HasColumnType("uuid");
            row.Property(value => value.PublishedAt).HasColumnType("timestamp with time zone");
            row.HasIndex(value => new { value.ProjectId, value.PublishedAt });
            row.HasOne<DraftRow>().WithMany().HasForeignKey(value => value.ProjectId).OnDelete(DeleteBehavior.NoAction);
        });
    }
}
