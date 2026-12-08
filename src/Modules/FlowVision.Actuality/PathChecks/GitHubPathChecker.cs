using System.Net;
using System.Text.Json;

namespace FlowVision.Actuality.PathChecks;

/// <summary>Resolves a GitHub branch and checks the path against that immutable commit.</summary>
public sealed class GitHubPathChecker(HttpClient http)
{
    public async Task<(PathCheckStatus Status, string? CommitSha)> Check(PathCheckTarget target, CancellationToken ct)
    {
        string? sha = null;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(15));
        var token = timeout.Token;
        try
        {
            var repo = string.Join('/', target.Repository.Split('/').Select(Uri.EscapeDataString));
            var branch = $"repos/{repo}/branches/{Uri.EscapeDataString(target.Branch)}";
            using var head = await http.GetAsync(branch, HttpCompletionOption.ResponseHeadersRead, token);
            if (!head.IsSuccessStatusCode) return (await Failed(head, token), null);
            using var revision = await JsonDocument.ParseAsync(await head.Content.ReadAsStreamAsync(token), cancellationToken: token);
            if (revision.RootElement.ValueKind != JsonValueKind.Object ||
                !revision.RootElement.TryGetProperty("commit", out var commit) || commit.ValueKind != JsonValueKind.Object ||
                !commit.TryGetProperty("sha", out var identifier) || identifier.ValueKind != JsonValueKind.String)
                return (PathCheckStatus.TemporaryFailure, null);
            var value = identifier.GetString();
            if (value is null || value.Length != 40 || !value.All(Uri.IsHexDigit))
                return (PathCheckStatus.TemporaryFailure, null);
            sha = value;

            var path = string.Join('/', target.Path.Split('/').Select(Uri.EscapeDataString));
            using var contents = await http.GetAsync($"repos/{repo}/contents/{path}?ref={sha}",
                HttpCompletionOption.ResponseHeadersRead, token);
            if (contents.IsSuccessStatusCode) return (PathCheckStatus.Found, sha);
            if (contents.StatusCode != HttpStatusCode.NotFound) return (await Failed(contents, token), sha);

            // GitHub uses 404 for inaccessible resources as well as missing paths.
            using var accessible = await http.GetAsync(branch, HttpCompletionOption.ResponseHeadersRead, token);
            return (accessible.IsSuccessStatusCode ? PathCheckStatus.Missing : await Failed(accessible, token), sha);
        }
        catch (Exception error) when (error is HttpRequestException or JsonException or IOException
            || error is OperationCanceledException && !ct.IsCancellationRequested)
        {
            return (PathCheckStatus.TemporaryFailure, sha);
        }
    }

    private static async Task<PathCheckStatus> Failed(HttpResponseMessage response, CancellationToken ct)
    {
        if (response.StatusCode == HttpStatusCode.Forbidden &&
            (response.Headers.RetryAfter is not null ||
             response.Headers.TryGetValues("X-RateLimit-Remaining", out var values) && values.Contains("0") ||
             (await response.Content.ReadAsStringAsync(ct)).Contains("rate limit", StringComparison.OrdinalIgnoreCase)))
            return PathCheckStatus.TemporaryFailure;
        return response.StatusCode switch
        {
            HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden => PathCheckStatus.AccessDenied,
            HttpStatusCode.NotFound or HttpStatusCode.UnprocessableEntity => PathCheckStatus.Unavailable,
            _ => PathCheckStatus.TemporaryFailure,
        };
    }
}
