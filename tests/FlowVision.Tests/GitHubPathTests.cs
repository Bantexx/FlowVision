using System.Net;
using System.Net.Http.Json;
using FlowVision.Actuality;
using FlowVision.Actuality.PathChecks;
using Xunit;

public sealed class GitHubPathTests
{
    [Theory]
    [InlineData(HttpStatusCode.OK, HttpStatusCode.OK, PathCheckStatus.Found)]
    [InlineData(HttpStatusCode.NotFound, HttpStatusCode.OK, PathCheckStatus.Missing)]
    [InlineData(HttpStatusCode.NotFound, HttpStatusCode.Forbidden, PathCheckStatus.AccessDenied)]
    [InlineData(HttpStatusCode.ServiceUnavailable, HttpStatusCode.OK, PathCheckStatus.TemporaryFailure)]
    public async Task ClassifiesThePathAtTheResolvedCommit(HttpStatusCode pathStatus, HttpStatusCode secondBranchStatus,
        PathCheckStatus expected)
    {
        const string sha = "6dcb09b5b57875f334f61aebed695e2e4193db5e";
        var uri = new Uri("https://api.github.com/");
        using var handler = new Responses(sha, pathStatus, secondBranchStatus);
        using var http = new HttpClient(handler) { BaseAddress = uri };
        var checker = new GitHubPathChecker(http);
        var result = await checker.Check(new PathCheckTarget(Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            "acme/payments", "release/1", "src/Pay #1.cs"), default);
        Assert.Equal(expected, result.Status);
        Assert.Equal(sha, result.CommitSha);
        Assert.Equal("/repos/acme/payments/contents/src/Pay%20%231.cs?ref=" + sha, handler.Paths[1]);
    }

    private sealed class Responses(string sha, HttpStatusCode pathStatus, HttpStatusCode secondBranchStatus) : HttpMessageHandler
    {
        public List<string> Paths { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Paths.Add(request.RequestUri!.PathAndQuery);
            return Task.FromResult(Paths.Count switch
            {
                1 => new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(new { commit = new { sha } }) },
                2 => new HttpResponseMessage(pathStatus),
                _ => new HttpResponseMessage(secondBranchStatus)
            });
        }
    }
}
