using FlowVision.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

[DbContext(typeof(FlowDatabase))]
[Migration("20261204000100_Projects")]
public sealed class CreateProjects : Migration
{
    protected override void Up(MigrationBuilder migration)
    {
        migration.Sql("""
            CREATE TABLE "Drafts" (
              "Id" uuid PRIMARY KEY, "Name" text NOT NULL, "Revision" integer NOT NULL, "Document" jsonb NOT NULL
            );
            CREATE TABLE "Publications" (
              "Id" uuid PRIMARY KEY, "ProjectId" uuid NOT NULL REFERENCES "Drafts" ("Id"),
              "Name" text NOT NULL, "Revision" integer NOT NULL, "PublishedAt" timestamptz NOT NULL,
              "Document" jsonb NOT NULL
            );
            CREATE INDEX "IX_Publications_ProjectId_PublishedAt" ON "Publications" ("ProjectId", "PublishedAt");
            """);
    }

    protected override void BuildTargetModel(ModelBuilder model) => ProjectSchema.Configure(model, legacy: true);

    protected override void Down(MigrationBuilder migration) =>
        migration.Sql("""DROP TABLE "Publications"; DROP TABLE "Drafts";""");
}
