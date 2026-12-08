using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

[DbContext(typeof(FlowDatabase))]
[Migration("20261205000700_ProjectProposals")]
public sealed class ProjectProposalsMigration : Migration
{
    protected override void Up(MigrationBuilder migration) => migration.Sql("""
        CREATE TABLE "ProjectProposals" (
            "ProjectId" uuid REFERENCES "Drafts" ("Id"), "Id" uuid, "Name" text NOT NULL,
            "BaseRevision" integer NOT NULL, "Revision" integer NOT NULL, "MergedRevision" integer,
            "BaseDocument" jsonb NOT NULL, "WorkDocument" jsonb NOT NULL,
            PRIMARY KEY ("ProjectId", "Id")
        );
        """);

    protected override void Down(MigrationBuilder migration) => migration.Sql("""DROP TABLE "ProjectProposals";""");

    protected override void BuildTargetModel(ModelBuilder model) => ProjectSchema.Configure(model);
}
