using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

[DbContext(typeof(FlowDatabase))]
[Migration("20261205000100_DiagramGeometry")]
public sealed class DiagramGeometry : Migration
{
    protected override void Up(MigrationBuilder migration)
    {
        migration.Sql("""
            CREATE TABLE "BlockSizes" (
                "ProjectId" uuid, "DiagramId" uuid, "BlockId" uuid,
                "Width" double precision NOT NULL, "Height" double precision NOT NULL,
                PRIMARY KEY ("ProjectId", "DiagramId", "BlockId"),
                FOREIGN KEY ("ProjectId", "DiagramId") REFERENCES "Diagrams" DEFERRABLE INITIALLY DEFERRED,
                FOREIGN KEY ("ProjectId", "BlockId") REFERENCES "Blocks" DEFERRABLE INITIALLY DEFERRED
            );
            CREATE TABLE "RelationshipBends" (
                "ProjectId" uuid, "DiagramId" uuid, "RelationshipId" uuid,
                "X" double precision NOT NULL, "Y" double precision NOT NULL,
                PRIMARY KEY ("ProjectId", "DiagramId", "RelationshipId"),
                FOREIGN KEY ("ProjectId", "DiagramId", "RelationshipId") REFERENCES "Visibility" DEFERRABLE INITIALLY DEFERRED
            );
            DROP VIEW "DraftGraph";
            """);
        migration.Sql(DraftGraph.GeometryView);
    }

    protected override void Down(MigrationBuilder migration)
    {
        migration.Sql("""
            DROP VIEW "DraftGraph";
            DROP TABLE "RelationshipBends", "BlockSizes";
            """);
        migration.Sql(DraftGraph.PlacementView);
    }

    protected override void BuildTargetModel(ModelBuilder model) => ProjectSchema.Configure(model);
}
