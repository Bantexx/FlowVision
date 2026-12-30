using FlowVision.Application;
using FlowVision.Domain;
using ProjectsService = FlowVision.Application.Projects;

namespace FlowVision.WebApi.Modules.Projects;

/// <summary>HTTP surface for projects, maps, components, relationships, flows and versions.</summary>
internal static class ProjectEndpoints
{
    public static IEndpointRouteBuilder MapProjectEndpoints(this IEndpointRouteBuilder app)
    {
        var projects = app.MapGroup("/api/projects");
        projects.MapGet("", (ProjectsService service, CancellationToken ct) => service.List(ct));
        projects.MapPost("", (CreateProject input, ProjectsService service, CancellationToken ct) => service.Create(input.Name, ct, input.IsC4));
        projects.MapPost("/import", (ImportProject input, ProjectsService service, CancellationToken ct) => service.Import(input, ct));

        var project = projects.MapGroup("/{id:guid}");
        project.MapGet("", (Guid id, Guid? version, ProjectsService service, CancellationToken ct) => service.Tree(id, version, ct));
        project.MapGet("/model-context", (Guid id, Guid? diagramId, Guid? version, ProjectsService service, CancellationToken ct) =>
            service.Context(id, diagramId, version, ct));
        project.MapGet("/export", (Guid id, Guid? version, ProjectsService service, CancellationToken ct) => service.Export(id, version, ct));
        project.MapC4MigrationEndpoints();
        project.MapProposalEndpoints();
        project.MapGet("/diagrams", async (Guid id, Guid? version, ProjectsService service, CancellationToken ct) =>
            (await service.Tree(id, version, ct)).Diagrams);
        project.MapGet("/diagrams/{diagramId:guid}", (Guid id, Guid diagramId, Guid? version, ProjectsService service, CancellationToken ct) =>
            service.Diagram(id, diagramId, version, ct));
        project.MapPost("/diagrams", (Guid id, CreateDiagram input, ProjectsService service, CancellationToken ct) =>
            service.Change(id, input.Revision, p => p.AddDiagram(input.Name, input.ScopeId, input.ViewKind, input.IsPrimary), ct));
        project.MapPut("/diagrams/{diagramId:guid}", (Guid id, Guid diagramId, RenameDiagram input, ProjectsService service, CancellationToken ct) =>
            service.Change(id, input.Revision, p => p.RenameDiagram(diagramId, input.Name), ct));
        project.MapPut("/diagrams/{diagramId:guid}/display",
            (Guid id, Guid diagramId, SetDiagramDisplay input, ProjectsService service, CancellationToken ct) =>
                service.Change(id, input.Revision, p => p.SetViewDisplay(diagramId, input.ShowStatuses, input.ShowTechnologies), ct));
        project.MapDelete("/diagrams/{diagramId:guid}", (Guid id, Guid diagramId, int revision, ProjectsService service, CancellationToken ct) =>
            service.Change(id, revision, p => p.RemoveDiagram(diagramId), ct));
        project.MapPost("/components", (Guid id, CreateComponent input, ProjectsService service, CancellationToken ct) =>
            service.Change(id, input.Revision, p => p.AddComponent(input.Name, input.Description, input.ParentId, input.DiagramId, input.Kind, input.Status, input.BlockId, c4Type: input.C4Type), ct));
        project.MapPut("/components/{componentId:guid}", (Guid id, Guid componentId, EditComponent input, ProjectsService service, CancellationToken ct) =>
            service.Change(id, input.Revision, p =>
            {
                if (p.IsC4 && input.BlockId is not null)
                    throw new ModelException("invalid", "В проекте C4 используйте состав объектов или теги.");
                var parent = p.IsC4 ? p.Component(componentId).ParentId : input.ParentId;
                p.EditComponent(componentId, input.Name, input.Description, parent, input.Kind, input.Status);
                return input.DiagramId is Guid diagramId && input.BlockId is Guid blockId
                    ? p.AddToBlock(diagramId, blockId, componentId)
                    : p.AssignBlock(componentId, input.BlockId);
            }, ct));
        project.MapPost("/components/{componentId:guid}/detail", (Guid id, Guid componentId, ChangeRevision input, ProjectsService service, CancellationToken ct) =>
            service.Change(id, input.Revision, p => p.OpenDetail(componentId), ct));
        project.MapPost("/components/{componentId:guid}/context",
            (Guid id, Guid componentId, ChangeRevision input, ProjectsService service, CancellationToken ct) =>
                service.Change(id, input.Revision, p => p.OpenContext(componentId), ct));
        project.MapPost("/components/{componentId:guid}/move",
            (Guid id, Guid componentId, MoveComponent input, ProjectsService service, CancellationToken ct) =>
                service.Change(id, input.Revision, p => p.MoveComponent(componentId, input.ParentId), ct));
        project.MapGet("/components/{componentId:guid}/deletion-impact",
            (Guid id, Guid componentId, Guid? version, ProjectsService service, CancellationToken ct) =>
                service.ComponentDependencies(id, componentId, version, ct));
        project.MapDelete("/components/{componentId:guid}", (Guid id, Guid componentId, int revision, ProjectsService service, CancellationToken ct) =>
            service.Change(id, revision, p => p.RemoveComponent(componentId), ct));
        project.MapPut("/diagrams/{diagramId:guid}/placements/{componentId:guid}",
            (Guid id, Guid diagramId, Guid componentId, SetComponentPlacement input, ProjectsService service, CancellationToken ct) =>
                service.Change(id, input.Revision, p => p.Place(diagramId, componentId, input.X, input.Y, input.Frame), ct));
        project.MapPut("/diagrams/{diagramId:guid}/blocks/{blockId:guid}/position",
            (Guid id, Guid diagramId, Guid blockId, MoveBlock input, ProjectsService service, CancellationToken ct) =>
                service.Change(id, input.Revision, p => p.MoveBlock(diagramId, blockId, input.X, input.Y, input.DeltaX, input.DeltaY), ct));
        project.MapPut("/diagrams/{diagramId:guid}/blocks/{blockId:guid}/size",
            (Guid id, Guid diagramId, Guid blockId, SetBlockSize input, ProjectsService service, CancellationToken ct) =>
                service.Change(id, input.Revision, p => p.ResizeBlock(diagramId, blockId, input.Width, input.Height), ct));
        project.MapPut("/diagrams/{diagramId:guid}/blocks/{blockId:guid}/components/{componentId:guid}",
            (Guid id, Guid diagramId, Guid blockId, Guid componentId, ChangeRevision input, ProjectsService service, CancellationToken ct) =>
                service.Change(id, input.Revision, p => p.AddToBlock(diagramId, blockId, componentId), ct));
        project.MapDelete("/diagrams/{diagramId:guid}/placements/{componentId:guid}",
            (Guid id, Guid diagramId, Guid componentId, int revision, ProjectsService service, CancellationToken ct) =>
                service.Change(id, revision, p => p.RemovePlacement(diagramId, componentId), ct));
        project.MapPost("/diagrams/{diagramId:guid}/relationships",
            (Guid id, Guid diagramId, CreateRelationship input, ProjectsService service, CancellationToken ct) =>
                service.Change(id, input.Revision, p => p.AddRelationship(diagramId, input.SourceId, input.TargetId, input.Name, input.Protocol, input.Direction), ct));
        project.MapPut("/diagrams/{diagramId:guid}/relationships/{relationshipId:guid}",
            (Guid id, Guid diagramId, Guid relationshipId, ChangeRevision input, ProjectsService service, CancellationToken ct) =>
                service.Change(id, input.Revision, p => p.ShowRelationship(diagramId, relationshipId), ct));
        project.MapPut("/diagrams/{diagramId:guid}/relationships/{relationshipId:guid}/bend",
            (Guid id, Guid diagramId, Guid relationshipId, SetPlacement input, ProjectsService service, CancellationToken ct) =>
                service.Change(id, input.Revision, p => p.BendRelationship(diagramId, relationshipId, input.X, input.Y), ct));
        project.MapPut("/diagrams/{diagramId:guid}/relationships/{relationshipId:guid}/style",
            (Guid id, Guid diagramId, Guid relationshipId, StyleRelationship input, ProjectsService service, CancellationToken ct) =>
                service.Change(id, input.Revision, p => p.StyleRelationship(diagramId, relationshipId, input.Shape,
                    input.LabelFraction, input.LabelOffset, input.RouteOffset, input.RouteOffsetEnd), ct));
        project.MapDelete("/diagrams/{diagramId:guid}/relationships/{relationshipId:guid}",
            (Guid id, Guid diagramId, Guid relationshipId, int revision, ProjectsService service, CancellationToken ct) =>
                service.Change(id, revision, p => p.HideRelationship(diagramId, relationshipId), ct));
        project.MapGet("/relationships", (Guid id, Guid? version, ProjectsService service, CancellationToken ct) => service.Relationships(id, version, ct));
        project.MapGet("/dependencies/component/{objectId:guid}",
            (Guid id, Guid objectId, Guid? version, bool? includeContents, ProjectsService service, CancellationToken ct) =>
                service.Dependencies(id, objectId, isBlock: false, includeContents ?? false, version, ct));
        project.MapGet("/dependencies/block/{objectId:guid}",
            (Guid id, Guid objectId, Guid? version, ProjectsService service, CancellationToken ct) =>
                service.Dependencies(id, objectId, isBlock: true, includeContents: false, version, ct));
        project.MapPut("/relationships/{relationshipId:guid}",
            (Guid id, Guid relationshipId, RenameRelationship input, ProjectsService service, CancellationToken ct) =>
                service.Change(id, input.Revision, p => p.EditRelationship(relationshipId, input.Name, input.Protocol,
                    input.Direction, input.Reverse, input.ConfirmFlows), ct));
        project.MapGet("/relationships/{relationshipId:guid}/usage", (Guid id, Guid relationshipId, Guid? version, ProjectsService service, CancellationToken ct) =>
            service.RelationshipUsage(id, relationshipId, version, ct));
        project.MapDelete("/relationships/{relationshipId:guid}",
            (Guid id, Guid relationshipId, int revision, ProjectsService service, CancellationToken ct) =>
                service.Change(id, revision, p => p.RemoveRelationship(relationshipId), ct));
        project.MapPost("/flows", (Guid id, SaveFlow input, ProjectsService service, CancellationToken ct) =>
            service.Change(id, input.Revision, p => p.SaveFlow(null, input.Name, input.DiagramId, input.OwnerId, input.Steps), ct));
        project.MapPut("/flows/{flowId:guid}", (Guid id, Guid flowId, SaveFlow input, ProjectsService service, CancellationToken ct) =>
            service.Change(id, input.Revision, p => p.SaveFlow(flowId, input.Name, input.DiagramId, input.OwnerId, input.Steps), ct));
        project.MapDelete("/flows/{flowId:guid}", (Guid id, Guid flowId, int revision, ProjectsService service, CancellationToken ct) =>
            service.Change(id, revision, p => p.RemoveFlow(flowId), ct));
        project.MapPost("/blocks", (Guid id, CreateBlock input, ProjectsService service, CancellationToken ct) =>
            service.Change(id, input.Revision, p => p.AddBlock(input.Name, input.Color), ct));
        project.MapPut("/blocks/{blockId:guid}", (Guid id, Guid blockId, CreateBlock input, ProjectsService service, CancellationToken ct) =>
            service.Change(id, input.Revision, p => p.EditBlock(blockId, input.Name, input.Color), ct));
        project.MapDelete("/blocks/{blockId:guid}", (Guid id, Guid blockId, int revision, ProjectsService service, CancellationToken ct) =>
            service.Change(id, revision, p => p.RemoveBlock(blockId), ct));
        project.MapPost("/tag-groups", (Guid id, SaveTagGroup input, ProjectsService service, CancellationToken ct) =>
            service.Change(id, input.Revision, p => p.SaveTagGroup(null, input.Name), ct));
        project.MapPut("/tag-groups/{groupId:guid}", (Guid id, Guid groupId, SaveTagGroup input, ProjectsService service, CancellationToken ct) =>
            service.Change(id, input.Revision, p => p.SaveTagGroup(groupId, input.Name), ct));
        project.MapDelete("/tag-groups/{groupId:guid}", (Guid id, Guid groupId, int revision, ProjectsService service, CancellationToken ct) =>
            service.Change(id, revision, p => p.RemoveTagGroup(groupId), ct));
        project.MapPost("/tag-groups/{groupId:guid}/values", (Guid id, Guid groupId, SaveTagValue input, ProjectsService service, CancellationToken ct) =>
            service.Change(id, input.Revision, p => p.SaveTagValue(groupId, null, input.Name, input.Color), ct));
        project.MapPut("/tag-groups/{groupId:guid}/values/{valueId:guid}",
            (Guid id, Guid groupId, Guid valueId, SaveTagValue input, ProjectsService service, CancellationToken ct) =>
                service.Change(id, input.Revision, p => p.SaveTagValue(groupId, valueId, input.Name, input.Color), ct));
        project.MapDelete("/tag-groups/{groupId:guid}/values/{valueId:guid}",
            (Guid id, Guid groupId, Guid valueId, int revision, ProjectsService service, CancellationToken ct) =>
                service.Change(id, revision, p => p.RemoveTagValue(groupId, valueId), ct));
        project.MapPut("/components/{objectId:guid}/tags/{groupId:guid}",
            (Guid id, Guid objectId, Guid groupId, AssignTag input, ProjectsService service, CancellationToken ct) =>
                service.Change(id, input.Revision, p => p.SetTag(objectId, false, groupId, input.ValueId), ct));
        project.MapPut("/relationships/{objectId:guid}/tags/{groupId:guid}",
            (Guid id, Guid objectId, Guid groupId, AssignTag input, ProjectsService service, CancellationToken ct) =>
                service.Change(id, input.Revision, p => p.SetTag(objectId, true, groupId, input.ValueId), ct));
        project.MapGet("/technologies/{technologyId:guid}",
            (Guid id, Guid technologyId, Guid? version, ProjectsService service, CancellationToken ct) => service.Technology(id, technologyId, version, ct));
        project.MapPost("/technologies", (Guid id, SaveTechnology input, ProjectsService service, CancellationToken ct) =>
            service.Change(id, input.Revision, p => p.SaveTechnology(null, input.Name, input.Category, input.Documentation), ct));
        project.MapPut("/technologies/{technologyId:guid}", (Guid id, Guid technologyId, SaveTechnology input, ProjectsService service, CancellationToken ct) =>
            service.Change(id, input.Revision, p => p.SaveTechnology(technologyId, input.Name, input.Category, input.Documentation), ct));
        project.MapDelete("/technologies/{technologyId:guid}", (Guid id, Guid technologyId, int revision, ProjectsService service, CancellationToken ct) =>
            service.Change(id, revision, p => p.RemoveTechnology(technologyId), ct));
        MapTechnologyAssignment(project, "components", false);
        MapTechnologyAssignment(project, "relationships", true);
        var binding = project.MapGroup("/components/{componentId:guid}/actuality/binding");
        binding.MapPut("", (Guid id, Guid componentId, SaveCodeBinding input, ProjectsService service, CancellationToken ct) =>
            service.Change(id, input.Revision, p => p.SaveCodeBinding(componentId, input.Repository, input.Branch, input.Path), ct));
        binding.MapDelete("", (Guid id, Guid componentId, int revision, ProjectsService service, CancellationToken ct) =>
            service.Change(id, revision, p => p.RemoveCodeBinding(componentId), ct));
        project.MapGet("/versions", (Guid id, ProjectsService service, CancellationToken ct) => service.Versions(id, ct));
        project.MapPost("/versions", (Guid id, PublishProject input, ProjectsService service, CancellationToken ct) =>
            service.Publish(id, input.Revision, input.Name, ct));

        return app;
    }

    private static void MapTechnologyAssignment(RouteGroupBuilder project, string resource, bool isRelationship)
    {
        var path = "/" + resource + "/{objectId:guid}/technologies/{technologyId:guid}";
        project.MapPut(path, (Guid id, Guid objectId, Guid technologyId, ChangeRevision input, ProjectsService service, CancellationToken ct) =>
            service.Change(id, input.Revision, p => p.SetTechnology(objectId, isRelationship, technologyId, true), ct));
        project.MapDelete(path, (Guid id, Guid objectId, Guid technologyId, int revision, ProjectsService service, CancellationToken ct) =>
            service.Change(id, revision, p => p.SetTechnology(objectId, isRelationship, technologyId, false), ct));
    }
}
