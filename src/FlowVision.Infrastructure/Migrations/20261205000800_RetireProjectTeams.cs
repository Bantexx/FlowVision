using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

[DbContext(typeof(FlowDatabase))]
[Migration("20261205000800_RetireProjectTeams")]
public sealed class RetireProjectTeamsMigration : Migration
{
    protected override void Up(MigrationBuilder migration)
    {
        migration.Sql("""
            DROP VIEW "DraftGraph";
            ALTER TABLE "ComponentOwners" DROP CONSTRAINT "ComponentOwners_ProjectId_ComponentId_fkey";
            ALTER TABLE "Teams" DROP CONSTRAINT "Teams_ProjectId_fkey";
            ALTER TABLE "Teams" RENAME TO "ArchivedTeams";
            ALTER TABLE "ComponentOwners" RENAME TO "ArchivedComponentOwners";
            CREATE TABLE "ArchivedProposalTeams" (
                "ProjectId" uuid, "ProposalId" uuid, "Data" jsonb NOT NULL,
                PRIMARY KEY ("ProjectId", "ProposalId")
            );
            INSERT INTO "ArchivedProposalTeams" ("ProjectId", "ProposalId", "Data")
            SELECT "ProjectId", "Id", jsonb_build_object('Teams', "WorkDocument"->'Project'->'Teams',
                'ComponentOwners', "WorkDocument"->'Project'->'ComponentOwners')
            FROM "ProjectProposals"
            WHERE "WorkDocument"->'Project'->'Teams' <> '[]'::jsonb
               OR "WorkDocument"->'Project'->'ComponentOwners' <> '[]'::jsonb;
            """);
        migration.Sql(DraftGraph.PreC4View);
    }

    protected override void Down(MigrationBuilder migration)
    {
        migration.Sql("""
            DROP VIEW "DraftGraph";
            ALTER TABLE "ArchivedTeams" RENAME TO "Teams";
            ALTER TABLE "ArchivedComponentOwners" RENAME TO "ComponentOwners";
            ALTER TABLE "Teams" ADD FOREIGN KEY ("ProjectId") REFERENCES "Drafts" ("Id");
            ALTER TABLE "ComponentOwners" ADD FOREIGN KEY ("ProjectId", "ComponentId")
                REFERENCES "Components" DEFERRABLE INITIALLY DEFERRED;
            UPDATE "ProjectProposals" proposal SET "WorkDocument" = jsonb_set(proposal."WorkDocument", ARRAY['Project'],
                proposal."WorkDocument"->'Project' || jsonb_strip_nulls(archived."Data"))
            FROM "ArchivedProposalTeams" archived
            WHERE proposal."ProjectId" = archived."ProjectId" AND proposal."Id" = archived."ProposalId";
            DROP TABLE "ArchivedProposalTeams";
            """);
        migration.Sql(DraftGraph.CodeView);
    }

    protected override void BuildTargetModel(ModelBuilder model) => ProjectSchema.Configure(model);
}
