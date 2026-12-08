using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace FlowVision.Actuality.PathChecks;

internal sealed class PathCheckWorker(IServiceScopeFactory scopes, GitHubPathChecker checker, IConfiguration configuration,
    TimeProvider clock, ILogger<PathCheckWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var repositories = configuration.GetSection("Actuality:GitHub:Repositories").Get<string[]>()?
            .Select(value => value.Trim().ToLowerInvariant()).Where(value => value.Length > 0).Distinct().ToArray() ?? [];
        if (repositories.Length == 0) return;

        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1), clock);
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var store = scope.ServiceProvider.GetRequiredService<IActualityStore>();
                var targets = await store.DueChecks(repositories, clock.GetUtcNow().AddHours(-1), 12, stoppingToken);
                foreach (var target in targets)
                {
                    var (status, sha) = await checker.Check(target, stoppingToken);
                    await store.Record(new PathObservation(Guid.NewGuid(), target.ProjectId, target.ComponentId,
                        target.BindingId, clock.GetUtcNow(), status, sha), stoppingToken);
                    if (status == PathCheckStatus.TemporaryFailure) break;
                }
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning(error, "Could not record implementation checks");
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken));
    }
}
