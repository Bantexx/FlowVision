using System.Text.RegularExpressions;

namespace FlowVision.Domain;

public sealed partial class Project
{
    public List<CodeBinding> CodeBindings { get; init; } = [];

    public CodeBinding SaveCodeBinding(Guid componentId, string? repository, string? branch, string? path)
    {
        Component(componentId);
        var repo = repository?.Trim().ToLowerInvariant() ?? "";
        var reference = branch?.Trim() ?? "";
        var file = path?.Trim() ?? "";
        if (repo.Length > 240 || !RepositoryName().IsMatch(repo) ||
            repo.Split('/').Any(segment => segment is "." or ".."))
            throw new ModelException("invalid", "Укажите репозиторий GitHub в формате владелец/репозиторий.");
        if (reference.Length is 0 or > 240 || reference is "@" || reference.StartsWith('-') ||
            reference.Contains("..", StringComparison.Ordinal) || reference.Contains("@{", StringComparison.Ordinal) ||
            reference.Split('/').Any(segment => segment.Length == 0 || segment.StartsWith('.') || segment.EndsWith('.') ||
                segment.EndsWith(".lock", StringComparison.Ordinal)) ||
            reference.Any(character => char.IsWhiteSpace(character) || char.IsControl(character) || "~^:?*[\\]".Contains(character)))
            throw new ModelException("invalid", "Укажите допустимое имя ветки Git.");
        if (file.Length is 0 or > 1024 || file.Split('/').Any(segment => segment is "" or "." or "..") ||
            file.Any(character => char.IsControl(character) || character == '\\'))
            throw new ModelException("invalid", "Укажите путь относительно корня репозитория.");

        var existing = CodeBindings.Find(item => item.ComponentId == componentId);
        if (existing is not null && existing.Repository == repo && existing.Branch == reference && existing.Path == file)
            return existing;
        var binding = new CodeBinding(Guid.NewGuid(), componentId, repo, reference, file);
        CodeBindings.RemoveAll(item => item.ComponentId == componentId);
        CodeBindings.Add(binding);
        return binding;
    }

    public Component RemoveCodeBinding(Guid componentId)
    {
        var component = Component(componentId);
        CodeBindings.RemoveAll(item => item.ComponentId == componentId);
        return component;
    }

    [GeneratedRegex(@"^[a-z0-9][a-z0-9-]*/[a-z0-9_.-]+$", RegexOptions.CultureInvariant)]
    private static partial Regex RepositoryName();
}
