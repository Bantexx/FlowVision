using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

[DbContext(typeof(FlowDatabase))]
[Migration("20261206000100_C4Views")]
public sealed class C4ViewsMigration : Migration
{
    protected override void Up(MigrationBuilder migration)
    {
        migration.Sql("""
            DROP VIEW "DraftGraph";
            CREATE TABLE "C4Migrations" (
                "ProjectId" uuid NOT NULL REFERENCES "Drafts" ("Id"), "OperationId" uuid NOT NULL,
                "AppliedRevision" integer NOT NULL, "RestoredRevision" integer,
                "MigrationVersion" integer NOT NULL, "Plan" jsonb NOT NULL, "Original" jsonb NOT NULL,
                PRIMARY KEY ("ProjectId", "OperationId")
            );
            CREATE TABLE "ProposalBatches" (
                "ProjectId" uuid, "ProposalId" uuid, "OperationId" uuid, "Document" jsonb NOT NULL,
                PRIMARY KEY ("ProjectId", "ProposalId", "OperationId"),
                FOREIGN KEY ("ProjectId", "ProposalId") REFERENCES "ProjectProposals" ("ProjectId", "Id")
            );
            ALTER TABLE "Drafts" ADD COLUMN "IsC4" boolean NOT NULL DEFAULT false;
            ALTER TABLE "Components" ADD COLUMN "C4Type" text;
            ALTER TABLE "Diagrams" ADD COLUMN "ViewKind" text, ADD COLUMN "IsPrimary" boolean NOT NULL DEFAULT true;
            ALTER TABLE "Relationships" ADD COLUMN "Direction" text NOT NULL DEFAULT 'Forward';
            CREATE TABLE "RelationshipStyles" (
                "ProjectId" uuid, "DiagramId" uuid, "RelationshipId" uuid, "Shape" text NOT NULL,
                "LabelFraction" double precision NOT NULL, "LabelOffset" double precision NOT NULL,
                "RouteOffset" double precision, "RouteOffsetEnd" double precision,
                PRIMARY KEY ("ProjectId", "DiagramId", "RelationshipId"),
                FOREIGN KEY ("ProjectId", "DiagramId", "RelationshipId") REFERENCES "Visibility"
                    DEFERRABLE INITIALLY DEFERRED
            );
            ALTER TABLE "Diagrams" DROP CONSTRAINT "Diagrams_ProjectId_ScopeId_key";
            CREATE UNIQUE INDEX "Diagrams_PrimaryScope"
                ON "Diagrams" ("ProjectId", "ScopeId", "ViewKind") NULLS NOT DISTINCT
                WHERE "ScopeId" IS NOT NULL AND "IsPrimary";
            """);
        migration.Sql(DraftGraph.C4View);
    }

    protected override void Down(MigrationBuilder migration)
    {
        migration.Sql("""
            DROP VIEW "DraftGraph";
            DROP TABLE "RelationshipStyles";
            DROP TABLE "C4Migrations";
            DROP TABLE "ProposalBatches";
            ALTER TABLE "Relationships" DROP COLUMN "Direction";
            DROP INDEX "Diagrams_PrimaryScope";
            ALTER TABLE "Diagrams" ADD UNIQUE ("ProjectId", "ScopeId");
            ALTER TABLE "Diagrams" DROP COLUMN "ViewKind", DROP COLUMN "IsPrimary";
            ALTER TABLE "Components" DROP COLUMN "C4Type";
            ALTER TABLE "Drafts" DROP COLUMN "IsC4";
            """);
        migration.Sql(DraftGraph.PreC4View);
    }

    protected override void BuildTargetModel(ModelBuilder model) => ProjectSchema.Configure(model, c4: true);
}
