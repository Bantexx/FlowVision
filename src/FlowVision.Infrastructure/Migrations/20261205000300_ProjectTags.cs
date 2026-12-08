using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

[DbContext(typeof(FlowDatabase))]
[Migration("20261205000300_ProjectTags")]
public sealed class ProjectTagsMigration : Migration
{
    protected override void Up(MigrationBuilder migration)
    {
        migration.Sql("""
            CREATE TABLE "TagGroups" (
                "ProjectId" uuid REFERENCES "Drafts" ("Id"), "Id" uuid, "Name" text NOT NULL,
                PRIMARY KEY ("ProjectId", "Id")
            );
            CREATE TABLE "TagValues" (
                "ProjectId" uuid, "GroupId" uuid, "Id" uuid, "Name" text NOT NULL, "Color" text NOT NULL,
                PRIMARY KEY ("ProjectId", "GroupId", "Id"),
                FOREIGN KEY ("ProjectId", "GroupId") REFERENCES "TagGroups" DEFERRABLE INITIALLY DEFERRED
            );
            CREATE TABLE "ComponentTags" (
                "ProjectId" uuid, "ObjectId" uuid, "GroupId" uuid, "ValueId" uuid NOT NULL,
                PRIMARY KEY ("ProjectId", "ObjectId", "GroupId"),
                FOREIGN KEY ("ProjectId", "ObjectId") REFERENCES "Components" DEFERRABLE INITIALLY DEFERRED,
                FOREIGN KEY ("ProjectId", "GroupId", "ValueId") REFERENCES "TagValues" DEFERRABLE INITIALLY DEFERRED
            );
            CREATE TABLE "RelationshipTags" (
                "ProjectId" uuid, "ObjectId" uuid, "GroupId" uuid, "ValueId" uuid NOT NULL,
                PRIMARY KEY ("ProjectId", "ObjectId", "GroupId"),
                FOREIGN KEY ("ProjectId", "ObjectId") REFERENCES "Relationships" DEFERRABLE INITIALLY DEFERRED,
                FOREIGN KEY ("ProjectId", "GroupId", "ValueId") REFERENCES "TagValues" DEFERRABLE INITIALLY DEFERRED
            );
            DROP VIEW "DraftGraph";
            """);
        migration.Sql(DraftGraph.TagView);
    }

    protected override void Down(MigrationBuilder migration)
    {
        migration.Sql("""
            DROP VIEW "DraftGraph";
            DROP TABLE "RelationshipTags", "ComponentTags", "TagValues", "TagGroups";
            """);
        migration.Sql(DraftGraph.ProtocolView);
    }

    protected override void BuildTargetModel(ModelBuilder model) => ProjectSchema.Configure(model);
}
