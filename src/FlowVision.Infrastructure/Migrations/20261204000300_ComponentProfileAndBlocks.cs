using FlowVision.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

/// <summary>Adds component profiles (kind, status), logical blocks and their map zones.</summary>
[DbContext(typeof(FlowDatabase))]
[Migration("20261204000300_ComponentProfileAndBlocks")]
public sealed class ComponentProfileAndBlocks : Migration
{
    protected override void Up(MigrationBuilder migration)
    {
        migration.Sql("""
            ALTER TABLE "Components" ADD COLUMN "Kind" text NOT NULL DEFAULT 'Service';
            ALTER TABLE "Components" ADD COLUMN "Status" text NOT NULL DEFAULT 'Active';
            ALTER TABLE "Components" ADD COLUMN "BlockId" uuid;
            CREATE TABLE "Blocks" (
                "ProjectId" uuid REFERENCES "Drafts" ("Id"), "Id" uuid, "Name" text NOT NULL,
                "Color" text NOT NULL, PRIMARY KEY ("ProjectId", "Id")
            );
            ALTER TABLE "Components" ADD CONSTRAINT "FK_Components_Blocks"
                FOREIGN KEY ("ProjectId", "BlockId") REFERENCES "Blocks" ("ProjectId", "Id")
                DEFERRABLE INITIALLY DEFERRED;
            CREATE INDEX ON "Components" ("ProjectId", "BlockId");
            DROP VIEW "DraftGraph";
            """);
        migration.Sql(DraftGraph.ProfileView);
    }

    protected override void Down(MigrationBuilder migration)
    {
        migration.Sql("""
            DROP VIEW "DraftGraph";
            ALTER TABLE "Components" DROP CONSTRAINT "FK_Components_Blocks";
            DROP TABLE "Blocks";
            ALTER TABLE "Components" DROP COLUMN "BlockId", DROP COLUMN "Kind", DROP COLUMN "Status";
            """);
        migration.Sql(DraftGraph.LegacyView);
    }

    protected override void BuildTargetModel(ModelBuilder model) => ProjectSchema.Configure(model);
}
