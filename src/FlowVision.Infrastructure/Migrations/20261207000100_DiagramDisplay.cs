using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

[DbContext(typeof(FlowDatabase))]
[Migration("20261207000100_DiagramDisplay")]
public sealed class DiagramDisplayMigration : Migration
{
    protected override void Up(MigrationBuilder migration)
    {
        migration.Sql("""
            DROP VIEW "DraftGraph";
            ALTER TABLE "Diagrams"
                ADD COLUMN "ShowStatuses" boolean NOT NULL DEFAULT true,
                ADD COLUMN "ShowTechnologies" boolean NOT NULL DEFAULT false;
            """);
        migration.Sql(DraftGraph.ActiveView);
    }

    protected override void Down(MigrationBuilder migration)
    {
        migration.Sql("""
            DROP VIEW "DraftGraph";
            ALTER TABLE "Diagrams" DROP COLUMN "ShowTechnologies", DROP COLUMN "ShowStatuses";
            """);
        migration.Sql(DraftGraph.C4View);
    }

    protected override void BuildTargetModel(ModelBuilder model) => ProjectSchema.Configure(model, c4: true);
}
