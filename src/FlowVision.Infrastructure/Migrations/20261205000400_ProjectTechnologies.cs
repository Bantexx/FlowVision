using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

[DbContext(typeof(FlowDatabase))]
[Migration("20261205000400_ProjectTechnologies")]
public sealed class ProjectTechnologiesMigration : Migration
{
    protected override void Up(MigrationBuilder migration)
    {
        migration.Sql("""
            CREATE TABLE "Technologies" (
                "ProjectId" uuid REFERENCES "Drafts" ("Id"), "Id" uuid, "Name" text NOT NULL,
                "Category" text NOT NULL, "Documentation" text,
                PRIMARY KEY ("ProjectId", "Id")
            );
            CREATE TABLE "ComponentTechnologies" (
                "ProjectId" uuid, "ObjectId" uuid, "TechnologyId" uuid,
                PRIMARY KEY ("ProjectId", "ObjectId", "TechnologyId"),
                FOREIGN KEY ("ProjectId", "ObjectId") REFERENCES "Components" DEFERRABLE INITIALLY DEFERRED,
                FOREIGN KEY ("ProjectId", "TechnologyId") REFERENCES "Technologies" DEFERRABLE INITIALLY DEFERRED
            );
            CREATE TABLE "RelationshipTechnologies" (
                "ProjectId" uuid, "ObjectId" uuid, "TechnologyId" uuid,
                PRIMARY KEY ("ProjectId", "ObjectId", "TechnologyId"),
                FOREIGN KEY ("ProjectId", "ObjectId") REFERENCES "Relationships" DEFERRABLE INITIALLY DEFERRED,
                FOREIGN KEY ("ProjectId", "TechnologyId") REFERENCES "Technologies" DEFERRABLE INITIALLY DEFERRED
            );
            DROP VIEW "DraftGraph";
            """);
        migration.Sql(DraftGraph.TechnologyView);
    }

    protected override void Down(MigrationBuilder migration)
    {
        migration.Sql("""
            DROP VIEW "DraftGraph";
            DROP TABLE "RelationshipTechnologies", "ComponentTechnologies", "Technologies";
            """);
        migration.Sql(DraftGraph.TagView);
    }

    protected override void BuildTargetModel(ModelBuilder model) => ProjectSchema.Configure(model);
}
