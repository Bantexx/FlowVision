using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

[DbContext(typeof(FlowDatabase))]
[Migration("20261205000500_ProjectTeams")]
public sealed class ProjectTeamsMigration : Migration
{
    protected override void Up(MigrationBuilder migration)
    {
        migration.Sql("""
            CREATE TABLE "Teams" (
                "ProjectId" uuid REFERENCES "Drafts" ("Id"), "Id" uuid, "Name" text NOT NULL, "Contact" text NOT NULL,
                PRIMARY KEY ("ProjectId", "Id")
            );
            CREATE TABLE "ComponentOwners" (
                "ProjectId" uuid, "ComponentId" uuid, "TeamId" uuid NOT NULL,
                PRIMARY KEY ("ProjectId", "ComponentId"),
                FOREIGN KEY ("ProjectId", "ComponentId") REFERENCES "Components" DEFERRABLE INITIALLY DEFERRED,
                FOREIGN KEY ("ProjectId", "TeamId") REFERENCES "Teams" DEFERRABLE INITIALLY DEFERRED
            );
            DROP VIEW "DraftGraph";
            """);
        migration.Sql(DraftGraph.TeamView);
    }

    protected override void Down(MigrationBuilder migration)
    {
        migration.Sql("""
            DROP VIEW "DraftGraph";
            DROP TABLE "ComponentOwners", "Teams";
            """);
        migration.Sql(DraftGraph.TechnologyView);
    }

    protected override void BuildTargetModel(ModelBuilder model) => ProjectSchema.Configure(model);
}
