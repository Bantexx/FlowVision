using System.Text.Json;
using FlowVision.Actuality;
using FlowVision.Actuality.PathChecks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

public sealed class ModuleBoundaryTests
{
    [Fact]
    public void ActualityJournalAndWorkerAdapterLiveOutsideProjectLayersAndHost()
    {
        var module = typeof(IActualityStore).Assembly;
        Assert.Equal("FlowVision.Actuality", module.GetName().Name);
        Assert.Same(module, typeof(GitHubPathChecker).Assembly);
        Assert.Equal("FlowVision.Shared", Assert.Single(module.GetReferencedAssemblies(),
            reference => reference.Name!.StartsWith("FlowVision.", StringComparison.Ordinal)).Name);
    }

    [Fact]
    public async Task HostPublishesTheExistingActualityRoutes()
    {
        await using var factory = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            builder.UseSetting("ConnectionStrings:FlowVision", "Host=localhost;Database=flowvision")
                .UseSetting("MigrateOnStart", "false"));
        using var http = factory.CreateClient();
        using var openApi = JsonDocument.Parse(await http.GetStringAsync("/openapi/v1.json"));
        var paths = openApi.RootElement.GetProperty("paths");
        const string component = "/api/projects/{id}/components/{componentId}/actuality";

        Assert.True(paths.GetProperty(component).TryGetProperty("get", out _));
        var binding = paths.GetProperty(component + "/binding");
        Assert.True(binding.TryGetProperty("put", out _));
        Assert.True(binding.TryGetProperty("delete", out _));
        Assert.True(paths.GetProperty(component + "/notes").TryGetProperty("post", out _));
        Assert.True(paths.GetProperty(component + "/notes/{noteId}").TryGetProperty("put", out _));
    }
}
