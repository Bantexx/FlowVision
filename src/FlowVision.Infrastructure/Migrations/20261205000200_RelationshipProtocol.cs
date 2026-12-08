using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

/// <summary>Adds the transport of a relationship: HTTP, gRPC or other.</summary>
[DbContext(typeof(FlowDatabase))]
[Migration("20261205000200_RelationshipProtocol")]
public sealed class RelationshipProtocolMigration : Migration
{
    protected override void Up(MigrationBuilder migration)
    {
        migration.Sql("""
            ALTER TABLE "Relationships" ADD COLUMN "Protocol" text NOT NULL DEFAULT 'Other';
            DROP VIEW "DraftGraph";
            """);
        migration.Sql(DraftGraph.ProtocolView);
    }

    protected override void Down(MigrationBuilder migration)
    {
        migration.Sql("""
            DROP VIEW "DraftGraph";
            ALTER TABLE "Relationships" DROP COLUMN "Protocol";
            """);
        migration.Sql(DraftGraph.GeometryView);
    }

    protected override void BuildTargetModel(ModelBuilder model) => ProjectSchema.Configure(model);
}
