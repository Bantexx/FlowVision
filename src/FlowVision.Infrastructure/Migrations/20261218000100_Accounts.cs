using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

/// <summary>Local accounts and their project and diagram grants.</summary>
[DbContext(typeof(FlowDatabase))]
[Migration("20261218000100_Accounts")]
public sealed class AccountsMigration : Migration
{
    protected override void Up(MigrationBuilder migration) => migration.Sql("""
        CREATE TABLE "Accounts" (
            "Id" uuid PRIMARY KEY,
            "Login" text NOT NULL UNIQUE,
            "Name" text NOT NULL,
            "PasswordHash" text NOT NULL,
            "Admin" boolean NOT NULL,
            "Enabled" boolean NOT NULL,
            "Stamp" uuid NOT NULL
        );
        CREATE TABLE "AccessGrants" (
            "AccountId" uuid NOT NULL REFERENCES "Accounts" ON DELETE CASCADE,
            "ProjectId" uuid NOT NULL REFERENCES "Drafts" ON DELETE CASCADE,
            "DiagramId" uuid,
            "Level" integer NOT NULL CHECK ("Level" BETWEEN 1 AND 3),
            UNIQUE NULLS NOT DISTINCT ("AccountId", "ProjectId", "DiagramId"),
            FOREIGN KEY ("ProjectId", "DiagramId") REFERENCES "Diagrams" ON DELETE CASCADE
        );
        """);

    protected override void Down(MigrationBuilder migration) => migration.Sql("""DROP TABLE "AccessGrants", "Accounts";""");

    protected override void BuildTargetModel(ModelBuilder model) => ProjectSchema.Configure(model, c4: true);
}
