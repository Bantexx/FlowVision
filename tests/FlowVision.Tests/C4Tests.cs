using FlowVision.Domain;
using Xunit;

public sealed class C4Tests
{
    [Fact]
    public void StoreCanBeOpenedThroughEachLevel()
    {
        var project = Project.Create("Магазин", c4: true);
        var landscape = Assert.Single(project.Diagrams);
        var store = project.AddComponent("Магазин", null, null, landscape.Id, c4Type: C4Type.System);
        var context = project.OpenContext(store.Id);
        var containers = project.OpenDetail(store.Id);
        var api = project.AddComponent("Orders API", null, store.Id, containers.Id, c4Type: C4Type.Application);
        var components = project.OpenDetail(api.Id);
        var checkout = project.AddComponent("Оформление заказа", null, api.Id, components.Id, c4Type: C4Type.Component);
        var detail = project.OpenDetail(checkout.Id);
        var reserve = project.AddComponent("Резервирование", null, checkout.Id, detail.Id, c4Type: C4Type.Component);

        Assert.Equal(C4ViewKind.SystemContext, context.ViewKind);
        Assert.Equal(C4ViewKind.Containers, containers.ViewKind);
        Assert.Equal(C4ViewKind.Components, components.ViewKind);
        Assert.Equal(C4ViewKind.ComponentDetail, detail.ViewKind);
        Assert.Equal(checkout.Id, reserve.ParentId);
        Assert.Equal(new[] { checkout.Id }, project.PresentComponents(components.Id));
        project.ValidateAfterMerge();
    }

    [Fact]
    public void InvalidParentDoesNotMutateProject()
    {
        var project = Project.Create("Магазин", c4: true);
        var landscape = Assert.Single(project.Diagrams);
        var customer = project.AddComponent("Покупатель", null, null, landscape.Id, c4Type: C4Type.Person);

        Assert.Throws<ModelException>(() =>
            project.AddComponent("Orders API", null, customer.Id, null, c4Type: C4Type.Application));
        Assert.Throws<ModelException>(() => project.OpenDetail(customer.Id));
        Assert.Equal(customer, Assert.Single(project.Components));
        Assert.Equal(landscape, Assert.Single(project.Diagrams));
        Assert.Single(project.Placements);
    }

    [Fact]
    public void RelationshipRequiresBothEndpointsOnC4View()
    {
        var project = Project.Create("Магазин", c4: true);
        var landscape = Assert.Single(project.Diagrams);
        var store = project.AddComponent("Магазин", null, null, landscape.Id, c4Type: C4Type.System);
        var customer = project.AddComponent("Покупатель", null, null, landscape.Id, c4Type: C4Type.Person);
        var api = project.AddComponent("Orders API", null, store.Id, null, c4Type: C4Type.Application);

        Assert.Throws<ModelException>(() => project.AddRelationship(landscape.Id, customer.Id, api.Id, "Заказывает"));
        Assert.Empty(project.Relationships);
    }

    [Fact]
    public void MoveChecksFlowsBeforeRemovingACardFromItsOriginalView()
    {
        var project = Project.Create("Магазин", c4: true);
        var store = project.AddComponent("Магазин", null, null, null, c4Type: C4Type.System);
        var other = project.AddComponent("Управление заказами", null, null, null, c4Type: C4Type.System);
        var containers = project.OpenDetail(store.Id);
        var api = project.AddComponent("Orders API", null, store.Id, containers.Id, c4Type: C4Type.Application);
        var web = project.AddComponent("Витрина", null, store.Id, containers.Id, c4Type: C4Type.Application);
        var link = project.AddRelationship(containers.Id, web.Id, api.Id, "Передаёт заказ");
        var flow = project.SaveFlow(null, "Покупка", containers.Id, null, [link.Id]);

        var blocked = Assert.Throws<ModelException>(() => project.MoveComponent(api.Id, other.Id));
        Assert.Contains("Покупка", Assert.Single(blocked.Dependencies));
        Assert.Equal(store.Id, project.Component(api.Id).ParentId);
        Assert.Contains(api.Id, project.PresentComponents(containers.Id));

        project.RemoveFlow(flow.Id);
        var moved = project.MoveComponent(api.Id, other.Id);
        Assert.Equal(other.Id, moved.Component.ParentId);
        Assert.DoesNotContain(api.Id, project.PresentComponents(containers.Id));
        Assert.Contains(api.Id, project.PresentComponents(project.OpenDetail(other.Id).Id));
    }

    [Fact]
    public void RoutingIsLocalAndReversingKeepsFlowStep()
    {
        var project = Project.Create("Магазин", c4: true);
        var first = Assert.Single(project.Diagrams);
        var second = project.AddDiagram("Оплата");
        var customer = project.AddComponent("Покупатель", null, null, first.Id, c4Type: C4Type.Person);
        var store = project.AddComponent("Магазин", null, null, first.Id, c4Type: C4Type.System);
        project.Place(second.Id, customer.Id, 0, 0);
        project.Place(second.Id, store.Id, 300, 0);
        var link = project.AddRelationship(first.Id, customer.Id, store.Id, "Заказывает");
        project.ShowRelationship(second.Id, link.Id);
        project.SaveFlow(null, "Покупка", first.Id, null, [link.Id]);

        project.StyleRelationship(first.Id, link.Id, RelationshipShape.Curve, 0.25, 12, 40, -20);
        Assert.Throws<ModelException>(() => project.EditRelationship(link.Id, "Отвечает", reverse: true));
        var updated = project.EditRelationship(link.Id, "Отвечает", reverse: true, confirmFlows: true);

        Assert.Equal(store.Id, updated.SourceId);
        Assert.Equal(link.Id, Assert.Single(project.Flows).Steps.Single());
        var style = Assert.Single(project.RelationshipStyles);
        Assert.Equal(first.Id, style.DiagramId);
        Assert.Equal(0.25, style.LabelFraction);
        Assert.Equal(-20, style.RouteOffsetEnd);
        Assert.Equal(2, project.Visibility.Count);
        project.ValidateAfterMerge();
    }
}
