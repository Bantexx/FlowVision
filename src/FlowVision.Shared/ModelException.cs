namespace FlowVision.Domain;

/// <summary>A violation of model rules or a missing resource.</summary>
public sealed class ModelException(string code, string message, IReadOnlyList<string>? dependencies = null)
    : Exception(message)
{
    public string Code { get; } = code;
    public IReadOnlyList<string> Dependencies { get; } = dependencies ?? [];

    /// <summary>Reports that the named resource was absent from the selected project state.</summary>
    public static ModelException Missing(string resource) => new("not_found", $"{resource}: ресурс не найден.");

    /// <summary>Reports an outdated project revision.</summary>
    public static ModelException Conflict() => new("conflict", "Проект изменился в другом сеансе.");
}
