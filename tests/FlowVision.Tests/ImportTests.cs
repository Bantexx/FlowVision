using FlowVision.Application;
using FlowVision.Domain;
using Xunit;

public sealed class ImportTests
{
    private sealed class MemoryStore : IProjectStore
    {
        public Project? Saved { get; private set; }
        public Task<ProjectSummary[]> List(CancellationToken ct) => Task.FromResult<ProjectSummary[]>([]);
        public Task Add(Project project, CancellationToken ct) { Saved = project; return Task.CompletedTask; }
        public Task<Project?> Read(Guid id, Guid? version, CancellationToken ct) => Task.FromResult<Project?>(null);
        public Task<bool> Save(Project project, int expectedRevision, CancellationToken ct) => Task.FromResult(false);
        public Task<VersionSummary[]> Versions(Guid id, CancellationToken ct) => Task.FromResult<VersionSummary[]>([]);
        public Task<bool> Publish(Project snapshot, VersionSummary version, CancellationToken ct) => Task.FromResult(false);
    }

    [Fact]
    public async Task ImportPlacesCardsOnEveryRequestedDiagram()
    {
        var store = new MemoryStore();
        var projects = new Projects(store);

        await projects.Import(new ImportProject("CRAG", null,
            [
                new ImportComponent("frontend", "Frontend", Diagrams: ["calls", "overview"]),
                new ImportComponent("backend", "Backend", Diagrams: ["calls", "overview"]),
                new ImportComponent("access", "Access", Diagrams: ["calls"]),
            ],
            [new ImportDiagram("calls", "HTTP · gRPC вызовы"), new ImportDiagram("overview", "Обзор")],
            [
                new ImportRelationship("frontend", "backend", "GET /api/v1/knowledge-bases", RelationshipProtocol.Http, ["calls"]),
                new ImportRelationship("backend", "access", "ValidatePat", RelationshipProtocol.Grpc, ["calls"]),
            ],
            [
                new ImportPlacement("calls", "frontend", 48, 48),
                new ImportPlacement("calls", "backend", 348, 48),
                new ImportPlacement("calls", "access", 648, 48),
            ]), default);

        var saved = Assert.IsType<Project>(store.Saved);
        var calls = saved.Diagrams.Single(diagram => diagram.Name.StartsWith("HTTP"));
        Assert.Equal(3, saved.Placements.Count(placement => placement.DiagramId == calls.Id));
        Assert.Equal(2, saved.Relationships.Count);
        Assert.Equal(RelationshipProtocol.Http, saved.Relationships.Single(link => link.Name.StartsWith("GET")).Protocol);
        Assert.Equal(RelationshipProtocol.Grpc, saved.Relationships.Single(link => link.Name == "ValidatePat").Protocol);
        Assert.Equal(2, saved.Visibility.Count(visible => visible.DiagramId == calls.Id));
    }
}
