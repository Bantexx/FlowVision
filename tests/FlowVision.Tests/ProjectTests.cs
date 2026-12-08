using FlowVision.Domain;
using Xunit;

public sealed class ProjectTests
{
    [Fact]
    public void ViewDisplaySettingsBelongToTheMapAndSurviveValidation()
    {
        var project = Project.Create("Магазин", c4: true);
        var landscape = Assert.Single(project.Diagrams);
        var system = project.AddComponent("Магазин", null, null, landscape.Id, c4Type: C4Type.System);
        var containers = project.OpenDetail(system.Id);

        Assert.True(containers.ShowStatuses);
        Assert.False(containers.ShowTechnologies);

        var updated = project.SetViewDisplay(containers.Id, statuses: false, technologies: true);

        Assert.False(updated.ShowStatuses);
        Assert.True(updated.ShowTechnologies);
        Assert.Equal(updated, project.Diagram(containers.Id));
        Assert.True(project.Diagram(landscape.Id).ShowStatuses);
        Assert.False(project.Diagram(landscape.Id).ShowTechnologies);
        project.ValidateAfterMerge();
    }

    [Fact]
    public void AddingAnUnplacedComponentToABlockPlacesItOnTheCurrentMap()
    {
        var project = Project.Create("System");
        var map = project.AddDiagram("Overview");
        var otherMap = project.AddDiagram("Other");
        var block = project.AddBlock("Payments");
        var component = project.AddComponent("Checkout", null, null, otherMap.Id);
        project.MoveBlock(map.Id, block.Id, 300, 420, 0, 0);

        var assigned = project.AddToBlock(map.Id, block.Id, component.Id);

        Assert.Equal(block.Id, assigned.BlockId);
        Assert.Equal(new Placement(map.Id, component.Id, 318, 454), Assert.Single(project.Placements, p => p.DiagramId == map.Id));
        var placed = project.Place(map.Id, component.Id, 49, 57);
        project.AddToBlock(map.Id, block.Id, component.Id);
        Assert.Contains(placed, project.Placements);
        Assert.Equal(2, project.Placements.Count);
    }

    [Fact]
    public void MovingABlockShiftsItsMembersOnlyOnTheCurrentMap()
    {
        var project = Project.Create("System");
        var map = project.AddDiagram("Overview");
        var otherMap = project.AddDiagram("Other");
        var block = project.AddBlock("Payments");
        var member = project.AddComponent("Checkout", null, null, null, blockId: block.Id);
        var unrelated = project.AddComponent("Reporting", null, null, null);
        project.Place(map.Id, member.Id, 100, 200);
        var otherPlacement = project.Place(otherMap.Id, member.Id, 15, 20);
        var unrelatedPlacement = project.Place(map.Id, unrelated.Id, 150, 300);

        project.MoveBlock(map.Id, block.Id, 122, 116, 40, -50);

        Assert.Contains(new Placement(map.Id, member.Id, 140, 150), project.Placements);
        Assert.Contains(otherPlacement, project.Placements);
        Assert.Contains(unrelatedPlacement, project.Placements);
        Assert.Equal(new BlockPlacement(map.Id, block.Id, 122, 116), Assert.Single(project.BlockPlacements));
    }

    [Fact]
    public void RelationshipProtocolCanBeSetAndKeptWhenOnlyTheNameChanges()
    {
        var project = Project.Create("Calls");
        var map = project.AddDiagram("Calls");
        var source = project.AddComponent("Backend", null, null, map.Id);
        var target = project.AddComponent("Access", null, null, map.Id);

        var link = project.AddRelationship(map.Id, source.Id, target.Id, "ValidatePat", RelationshipProtocol.Grpc);

        Assert.Equal(RelationshipProtocol.Grpc, link.Protocol);
        Assert.Equal(RelationshipProtocol.Grpc, project.EditRelationship(link.Id, "ValidatePat v2").Protocol);
        Assert.Equal(RelationshipProtocol.Http, project.EditRelationship(link.Id, "ValidatePat v2", RelationshipProtocol.Http).Protocol);
    }

    [Fact]
    public void BlocksCanBeLinkedOnAMapAndReferencedByAFlow()
    {
        var project = Project.Create("System");
        var map = project.AddDiagram("Overview");
        var payments = project.AddBlock("Payments");
        var reporting = project.AddBlock("Reporting");

        var link = project.AddRelationship(map.Id, payments.Id, reporting.Id, "Events");
        project.SaveFlow(null, "Reports", map.Id, null, [link.Id]);

        Assert.Equal(payments.Id, link.SourceId);
        Assert.Equal(reporting.Id, link.TargetId);
        Assert.Contains(new VisibleRelationship(map.Id, link.Id), project.Visibility);
        Assert.NotEmpty(Assert.Throws<ModelException>(() => project.RemoveBlock(payments.Id)).Dependencies);
    }

    [Fact]
    public void RenameIsSharedWhilePlacementRemainsLocal()
    {
        var project = Project.Create("System");
        var overview = project.AddDiagram("Overview");
        var secondary = project.AddDiagram("Secondary");
        var service = project.AddComponent("Payment", null, null, overview.Id);
        project.Place(secondary.Id, service.Id, 37, 58);

        project.EditComponent(service.Id, "Checkout", null, null);
        project.Place(overview.Id, service.Id, 15, 90);

        Assert.Equal("Checkout", project.Component(service.Id).Name);
        Assert.Equal(new Placement(secondary.Id, service.Id, 37, 58),
            Assert.Single(project.Placements, card => card.DiagramId == secondary.Id));
    }

    [Fact]
    public void ChildrenShareOneDetailMapAndCannotBecomeTheirAncestorsParent()
    {
        var project = Project.Create("System");
        var service = project.AddComponent("Payment", null, null, null);
        var receive = project.AddComponent("Receive", null, service.Id, null);
        var verify = project.AddComponent("Verify", null, service.Id, null);

        var diagram = Assert.Single(project.Diagrams);
        Assert.Equal(service.Id, diagram.ScopeId);
        Assert.Contains(project.Placements, card => card.ComponentId == receive.Id && card.DiagramId == diagram.Id);
        Assert.Contains(project.Placements, card => card.ComponentId == verify.Id && card.DiagramId == diagram.Id);
        Assert.Throws<ModelException>(() => project.EditComponent(service.Id, "Payment", null, receive.Id));
        Assert.Null(project.Component(service.Id).ParentId);
    }

    [Fact]
    public void RelationshipDependenciesAreListedAndFlowOwnersKeepTheirStepOrder()
    {
        var project = Project.Create("System");
        var map = project.AddDiagram("Overview");
        var service = project.AddComponent("Payment", null, null, map.Id);
        var handler = project.AddComponent("Receive", null, service.Id, map.Id);
        var request = project.AddRelationship(map.Id, service.Id, handler.Id, "Request");
        var response = project.AddRelationship(map.Id, handler.Id, service.Id, "Response");

        foreach (var owner in new Guid?[] { null, service.Id, handler.Id })
        {
            var flow = project.SaveFlow(null, "Checkout", map.Id, owner, [response.Id, request.Id]);
            Assert.Equal(owner, flow.OwnerId);
            Assert.Equal(new[] { response.Id, request.Id }, flow.Steps);
        }

        Assert.NotEmpty(Assert.Throws<ModelException>(() => project.RemovePlacement(map.Id, handler.Id)).Dependencies);
        foreach (var flow in project.Flows.ToArray()) project.RemoveFlow(flow.Id);
        project.RemovePlacement(map.Id, handler.Id);
        Assert.Equal(handler, project.Component(handler.Id));
        Assert.Contains(request, project.Relationships);
        Assert.Empty(project.Visibility);
        Assert.NotEmpty(Assert.Throws<ModelException>(() => project.RemoveComponent(handler.Id)).Dependencies);
    }

    [Fact]
    public void NestedComponentsCanBeLinkedInsideAnExpandedComponent()
    {
        var project = Project.Create("System");
        var map = project.AddDiagram("Overview");
        var service = project.AddComponent("Payment", null, null, map.Id);
        var receive = project.AddComponent("Receive", null, service.Id, null);
        var verify = project.AddComponent("Verify", null, service.Id, null);

        Assert.Contains(receive.Id, project.PresentComponents(map.Id));
        Assert.Contains(verify.Id, project.PresentComponents(map.Id));

        var relationship = project.AddRelationship(map.Id, receive.Id, verify.Id, "check");
        Assert.Contains(relationship, project.Relationships);
        Assert.Contains(new VisibleRelationship(map.Id, relationship.Id), project.Visibility);
    }

    [Fact]
    public void RemovingTheWholeMapCascadesCardsLinksAndFlowsButKeepsTheModel()
    {
        var project = Project.Create("System");
        var map = project.AddDiagram("Overview");
        var service = project.AddComponent("Payment", null, null, map.Id);
        var storage = project.AddComponent("Ledger", null, null, map.Id);
        var relationship = project.AddRelationship(map.Id, service.Id, storage.Id, "write");
        project.SaveFlow(null, "Payment", map.Id, service.Id, [relationship.Id]);

        project.RemoveDiagram(map.Id);

        Assert.Empty(project.Diagrams);
        Assert.Empty(project.Placements);
        Assert.Empty(project.Visibility);
        Assert.Empty(project.Flows);
        Assert.Contains(service, project.Components);
        Assert.Contains(storage, project.Components);
        Assert.Contains(relationship, project.Relationships);
    }

    [Fact]
    public void BlocksGroupComponentsAndCanBeCleared()
    {
        var project = Project.Create("System");
        var map = project.AddDiagram("Overview");
        var service = project.AddComponent("Payment", null, null, map.Id);
        var block = project.AddBlock("Payments");

        project.AssignBlock(service.Id, block.Id);
        Assert.Equal(block.Id, project.Component(service.Id).BlockId);
        Assert.Equal(block.Id, Assert.Single(project.Blocks).Id);

        var renamed = project.EditBlock(block.Id, "Core payments");
        Assert.Equal("Core payments", renamed.Name);
        Assert.Throws<ModelException>(() => project.AddBlock("Invalid", "red"));

        project.RemoveBlock(block.Id);
        Assert.Null(project.Component(service.Id).BlockId);
        Assert.Empty(project.Blocks);
    }

    [Fact]
    public void ComponentProfileAndRelationshipLabelAreEditable()
    {
        var project = Project.Create("System");
        var map = project.AddDiagram("Overview");
        var service = project.AddComponent("Payment", null, null, map.Id);
        var storage = project.AddComponent("Ledger", null, null, map.Id);
        var relationship = project.AddRelationship(map.Id, service.Id, storage.Id, "write");

        var updated = project.EditComponent(service.Id, "Payment", null, null, ComponentKind.Gateway, ComponentStatus.Deprecated);
        Assert.Equal(ComponentKind.Gateway, updated.Kind);
        Assert.Equal(ComponentStatus.Deprecated, updated.Status);

        var renamed = project.EditRelationship(relationship.Id, "append entry");
        Assert.Equal("append entry", renamed.Name);
        Assert.Equal("append entry", project.Relationships.Single().Name);
    }

    [Fact]
    public void DomainAndApplicationDoNotReferenceOuterLayers()
    {
        var domain = typeof(Project).Assembly.GetReferencedAssemblies();
        var application = typeof(FlowVision.Application.Projects).Assembly.GetReferencedAssemblies();
        Assert.Equal("FlowVision.Shared", Assert.Single(domain, reference => reference.Name!.StartsWith("FlowVision.")).Name);
        Assert.DoesNotContain(application, reference => reference.Name!.StartsWith("FlowVision.")
            && reference.Name is not ("FlowVision.Domain" or "FlowVision.Shared"));
    }
}
