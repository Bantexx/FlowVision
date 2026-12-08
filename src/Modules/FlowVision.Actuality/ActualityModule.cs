using System.Net.Http.Headers;
using FlowVision.Actuality.PathChecks;
using FlowVision.Actuality.Persistence;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace FlowVision.Actuality;

/// <summary>Registers and exposes the review journal and background implementation checks.</summary>
public static class ActualityModule
{
    /// <summary>Wires the journal, its project reader, and the optional GitHub worker into the host.</summary>
    public static IServiceCollection AddActualityModule<TProjectReader>(this IServiceCollection services)
        where TProjectReader : class, IProjectComponentReader
    {
        services.AddScoped<IProjectComponentReader, TProjectReader>();
        services.AddDbContext<ActualityDatabase>((provider, options) => options.UseNpgsql(
            provider.GetRequiredService<IConfiguration>().GetConnectionString("FlowVision")
            ?? throw new InvalidOperationException("Configure ConnectionStrings:FlowVision.")));
        services.AddScoped<IActualityStore, PostgresActuality>();
        services.AddScoped<Actuality>();
        services.AddSingleton(TimeProvider.System);
        services.AddHttpClient<GitHubPathChecker>((provider, http) =>
        {
            http.BaseAddress = new Uri("https://api.github.com/");
            http.DefaultRequestHeaders.UserAgent.ParseAdd("FlowVision");
            http.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
            http.DefaultRequestHeaders.Add("X-GitHub-Api-Version", "2026-03-10");
            var token = provider.GetRequiredService<IConfiguration>()["Actuality:GitHub:Token"];
            if (!string.IsNullOrWhiteSpace(token))
                http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
        services.AddHostedService<PathCheckWorker>();
        return services;
    }

    /// <summary>Maps the journal operations at the component's established URL.</summary>
    public static IEndpointRouteBuilder MapActualityModule(this IEndpointRouteBuilder app)
    {
        ActualityEndpoints.Map(app);
        return app;
    }
}
