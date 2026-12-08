using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

[DbContext(typeof(FlowDatabase))]
[Migration("20261205000600_ComponentActuality")]
public sealed class ComponentActualityMigration : Migration
{
    protected override void Up(MigrationBuilder migration)
    {
        migration.Sql("""
            CREATE TABLE "CodeBindings" (
                "ProjectId" uuid, "ComponentId" uuid, "Id" uuid NOT NULL, "Repository" text NOT NULL,
                "Branch" text NOT NULL, "Path" text NOT NULL,
                PRIMARY KEY ("ProjectId", "ComponentId"),
                FOREIGN KEY ("ProjectId", "ComponentId") REFERENCES "Components" DEFERRABLE INITIALLY DEFERRED
            );
            CREATE TABLE "PathObservations" (
                "Id" uuid PRIMARY KEY, "ProjectId" uuid NOT NULL REFERENCES "Drafts" ("Id"), "ComponentId" uuid NOT NULL,
                "BindingId" uuid NOT NULL, "CheckedAt" timestamptz NOT NULL, "Status" text NOT NULL, "CommitSha" text
            );
            CREATE INDEX ON "PathObservations" ("ProjectId", "ComponentId", "BindingId", "CheckedAt" DESC);
            CREATE TABLE "ReviewNotes" (
                "Id" uuid PRIMARY KEY, "ProjectId" uuid NOT NULL REFERENCES "Drafts" ("Id"), "ComponentId" uuid NOT NULL,
                "BindingId" uuid, "ProjectRevision" integer NOT NULL, "Text" text NOT NULL, "CreatedAt" timestamptz NOT NULL,
                "Resolution" text, "ResolvedAt" timestamptz
            );
            CREATE INDEX ON "ReviewNotes" ("ProjectId", "ComponentId", "CreatedAt" DESC);
            DROP VIEW "DraftGraph";
            """);
        migration.Sql(DraftGraph.CodeView);
    }

    protected override void Down(MigrationBuilder migration)
    {
        migration.Sql("""
            DROP VIEW "DraftGraph";
            DROP TABLE "ReviewNotes", "PathObservations", "CodeBindings";
            """);
        migration.Sql(DraftGraph.TeamView);
    }

    protected override void BuildTargetModel(ModelBuilder model) => ProjectSchema.Configure(model);
}
