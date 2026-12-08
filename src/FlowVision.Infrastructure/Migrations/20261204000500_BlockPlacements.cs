using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

/// <summary>Stores the position of empty functional blocks per diagram.</summary>
[DbContext(typeof(FlowDatabase))]
[Migration("20261204000500_BlockPlacements")]
public sealed class BlockPlacements : Migration
{
    protected override void Up(MigrationBuilder migration)
    {
        migration.Sql("""
            CREATE TABLE "BlockPlacements" (
                "ProjectId" uuid, "DiagramId" uuid, "BlockId" uuid,
                "X" double precision NOT NULL, "Y" double precision NOT NULL,
                PRIMARY KEY ("ProjectId", "DiagramId", "BlockId"),
                FOREIGN KEY ("ProjectId", "DiagramId") REFERENCES "Diagrams" DEFERRABLE INITIALLY DEFERRED,
                FOREIGN KEY ("ProjectId", "BlockId") REFERENCES "Blocks" DEFERRABLE INITIALLY DEFERRED
            );
            CREATE INDEX ON "BlockPlacements" ("ProjectId", "BlockId");
            DROP VIEW "DraftGraph";
            """);
        migration.Sql(DraftGraph.PlacementView);
    }

    protected override void Down(MigrationBuilder migration)
    {
        migration.Sql("""
            DROP VIEW "DraftGraph";
            DROP TABLE "BlockPlacements";
            """);
        migration.Sql(DraftGraph.ProfileView);
    }

    protected override void BuildTargetModel(ModelBuilder model) => ProjectSchema.Configure(model);
}
