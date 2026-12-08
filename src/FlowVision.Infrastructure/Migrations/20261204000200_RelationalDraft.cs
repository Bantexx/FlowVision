using FlowVision.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

[DbContext(typeof(FlowDatabase))]
[Migration("20261204000200_RelationalDraft")]
public sealed class RelationalDraft : Migration
{
    protected override void Up(MigrationBuilder migration)
    {
        migration.Sql("""
            CREATE TABLE "Components" (
                "ProjectId" uuid REFERENCES "Drafts" ("Id"), "Id" uuid, "Name" text NOT NULL,
                "Description" text NOT NULL, "ParentId" uuid,
                PRIMARY KEY ("ProjectId", "Id"),
                FOREIGN KEY ("ProjectId", "ParentId") REFERENCES "Components" DEFERRABLE INITIALLY DEFERRED
            );
            CREATE INDEX ON "Components" ("ProjectId", "ParentId");
            CREATE TABLE "Diagrams" (
                "ProjectId" uuid REFERENCES "Drafts" ("Id"), "Id" uuid, "Name" text NOT NULL, "ScopeId" uuid,
                PRIMARY KEY ("ProjectId", "Id"),
                UNIQUE ("ProjectId", "ScopeId"),
                FOREIGN KEY ("ProjectId", "ScopeId") REFERENCES "Components" DEFERRABLE INITIALLY DEFERRED
            );
            CREATE TABLE "Placements" (
                "ProjectId" uuid, "DiagramId" uuid, "ComponentId" uuid, "X" double precision NOT NULL,
                "Y" double precision NOT NULL,
                PRIMARY KEY ("ProjectId", "DiagramId", "ComponentId"),
                FOREIGN KEY ("ProjectId", "DiagramId") REFERENCES "Diagrams" DEFERRABLE INITIALLY DEFERRED,
                FOREIGN KEY ("ProjectId", "ComponentId") REFERENCES "Components" DEFERRABLE INITIALLY DEFERRED
            );
            CREATE INDEX ON "Placements" ("ProjectId", "ComponentId");
            CREATE TABLE "Relationships" (
                "ProjectId" uuid REFERENCES "Drafts" ("Id"), "Id" uuid, "SourceId" uuid NOT NULL,
                "TargetId" uuid NOT NULL, "Name" text NOT NULL,
                PRIMARY KEY ("ProjectId", "Id"),
                FOREIGN KEY ("ProjectId", "SourceId") REFERENCES "Components" DEFERRABLE INITIALLY DEFERRED,
                FOREIGN KEY ("ProjectId", "TargetId") REFERENCES "Components" DEFERRABLE INITIALLY DEFERRED,
                CHECK ("SourceId" <> "TargetId")
            );
            CREATE INDEX ON "Relationships" ("ProjectId", "SourceId");
            CREATE INDEX ON "Relationships" ("ProjectId", "TargetId");
            CREATE TABLE "Visibility" (
                "ProjectId" uuid, "DiagramId" uuid, "RelationshipId" uuid,
                PRIMARY KEY ("ProjectId", "DiagramId", "RelationshipId"),
                FOREIGN KEY ("ProjectId", "DiagramId") REFERENCES "Diagrams" DEFERRABLE INITIALLY DEFERRED,
                FOREIGN KEY ("ProjectId", "RelationshipId") REFERENCES "Relationships" DEFERRABLE INITIALLY DEFERRED
            );
            CREATE INDEX ON "Visibility" ("ProjectId", "RelationshipId");
            CREATE TABLE "Flows" (
                "ProjectId" uuid, "Id" uuid, "Name" text NOT NULL, "DiagramId" uuid NOT NULL, "OwnerId" uuid,
                PRIMARY KEY ("ProjectId", "Id"),
                UNIQUE ("ProjectId", "Id", "DiagramId"),
                FOREIGN KEY ("ProjectId", "DiagramId") REFERENCES "Diagrams" DEFERRABLE INITIALLY DEFERRED,
                FOREIGN KEY ("ProjectId", "OwnerId") REFERENCES "Components" DEFERRABLE INITIALLY DEFERRED
            );
            CREATE INDEX ON "Flows" ("ProjectId", "DiagramId");
            CREATE INDEX ON "Flows" ("ProjectId", "OwnerId");
            CREATE TABLE "FlowSteps" (
                "ProjectId" uuid, "FlowId" uuid, "DiagramId" uuid NOT NULL, "Position" integer,
                "RelationshipId" uuid NOT NULL,
                PRIMARY KEY ("ProjectId", "FlowId", "Position"),
                FOREIGN KEY ("ProjectId", "FlowId", "DiagramId")
                    REFERENCES "Flows" ("ProjectId", "Id", "DiagramId") DEFERRABLE INITIALLY DEFERRED,
                FOREIGN KEY ("ProjectId", "DiagramId", "RelationshipId")
                    REFERENCES "Visibility" DEFERRABLE INITIALLY DEFERRED
            );
            CREATE INDEX ON "FlowSteps" ("ProjectId", "DiagramId", "RelationshipId");
            """);

        foreach (var table in DraftGraph.LegacyTables.Where(table => table.Name != "FlowSteps"))
            migration.Sql($"""
                INSERT INTO "{table.Name}" ("ProjectId", {table.ColumnList})
                SELECT draft."Id", {table.Fields("item")}
                FROM "Drafts" draft, jsonb_populate_recordset(NULL::"{table.Name}",
                    draft."Document"->'Project'->'{table.Name}') item;
                """);
        migration.Sql("""
            INSERT INTO "FlowSteps" ("ProjectId", "FlowId", "DiagramId", "Position", "RelationshipId")
            SELECT draft."Id", (flow->>'Id')::uuid, (flow->>'DiagramId')::uuid, position - 1, step::uuid
            FROM "Drafts" draft, jsonb_array_elements(draft."Document"->'Project'->'Flows') flow,
                jsonb_array_elements_text(flow->'Steps') WITH ORDINALITY AS steps(step, position);
            ALTER TABLE "Drafts" DROP COLUMN "Document";
            """);
        migration.Sql(DraftGraph.LegacyView);
    }

    protected override void Down(MigrationBuilder migration)
    {
        migration.Sql("""
            ALTER TABLE "Drafts" ADD COLUMN "Document" jsonb;
            UPDATE "Drafts" draft SET "Document" = graph."Document"::jsonb
                FROM "DraftGraph" graph WHERE draft."Id" = graph."Id";
            ALTER TABLE "Drafts" ALTER COLUMN "Document" SET NOT NULL;
            DROP VIEW "DraftGraph";
            DROP TABLE "FlowSteps", "Flows", "Visibility", "Relationships", "Placements", "Diagrams", "Components";
            """);
    }

    protected override void BuildTargetModel(ModelBuilder model) => ProjectSchema.Configure(model);
}
