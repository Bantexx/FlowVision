using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

/// <summary>Allows each relationship endpoint to reference a component or a block in its project.</summary>
[DbContext(typeof(FlowDatabase))]
[Migration("20261204000400_BlockRelationshipEndpoints")]
public sealed class BlockRelationshipEndpoints : Migration
{
    protected override void Up(MigrationBuilder migration)
    {
        migration.Sql("""
            ALTER TABLE "Relationships"
                DROP CONSTRAINT "Relationships_ProjectId_SourceId_fkey",
                DROP CONSTRAINT "Relationships_ProjectId_TargetId_fkey";
            """);
        foreach (var endpoint in new[] { "Source", "Target" })
        {
            migration.Sql($"""
                ALTER TABLE "Relationships" ADD COLUMN "{endpoint}IsBlock" boolean NOT NULL DEFAULT false;
                ALTER TABLE "Relationships"
                    ADD COLUMN "{endpoint}ComponentId" uuid GENERATED ALWAYS AS
                        (CASE WHEN NOT "{endpoint}IsBlock" THEN "{endpoint}Id" END) STORED,
                    ADD COLUMN "{endpoint}BlockId" uuid GENERATED ALWAYS AS
                        (CASE WHEN "{endpoint}IsBlock" THEN "{endpoint}Id" END) STORED;
                ALTER TABLE "Relationships"
                    ADD FOREIGN KEY ("ProjectId", "{endpoint}ComponentId") REFERENCES "Components" DEFERRABLE INITIALLY DEFERRED,
                    ADD FOREIGN KEY ("ProjectId", "{endpoint}BlockId") REFERENCES "Blocks" DEFERRABLE INITIALLY DEFERRED;
                CREATE INDEX ON "Relationships" ("ProjectId", "{endpoint}ComponentId");
                CREATE INDEX ON "Relationships" ("ProjectId", "{endpoint}BlockId");
                """);
        }
    }

    protected override void Down(MigrationBuilder migration)
    {
        foreach (var endpoint in new[] { "Source", "Target" })
        {
            migration.Sql($"""
                ALTER TABLE "Relationships"
                    ADD FOREIGN KEY ("ProjectId", "{endpoint}Id") REFERENCES "Components" DEFERRABLE INITIALLY DEFERRED;
                ALTER TABLE "Relationships"
                    DROP COLUMN "{endpoint}ComponentId", DROP COLUMN "{endpoint}BlockId", DROP COLUMN "{endpoint}IsBlock";
                """);
        }
    }

    protected override void BuildTargetModel(ModelBuilder model) => ProjectSchema.Configure(model);
}
