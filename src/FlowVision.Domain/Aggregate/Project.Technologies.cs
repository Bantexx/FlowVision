namespace FlowVision.Domain;

public sealed partial class Project
{
    public List<Technology> Technologies { get; init; } = [];
    public List<TechnologyAssignment> ComponentTechnologies { get; init; } = [];
    public List<TechnologyAssignment> RelationshipTechnologies { get; init; } = [];

    public Technology Technology(Guid id) =>
        Technologies.Find(item => item.Id == id) ?? throw Missing("Технология");

    public Technology SaveTechnology(Guid? id, string? name, string? category, string? documentation)
    {
        var existing = id is Guid key ? Technology(key) : null;
        var updated = new Technology(existing?.Id ?? Guid.NewGuid(), RequiredName(name),
            RequiredName(category), OptionalDocumentation(documentation));
        if (existing is null) Technologies.Add(updated);
        else Technologies[Technologies.IndexOf(existing)] = updated;
        return updated;
    }

    public Technology RemoveTechnology(Guid id)
    {
        var item = Technology(id);
        ComponentTechnologies.RemoveAll(assignment => assignment.TechnologyId == id);
        RelationshipTechnologies.RemoveAll(assignment => assignment.TechnologyId == id);
        Technologies.Remove(item);
        return item;
    }

    public Technology SetTechnology(Guid objectId, bool isRelationship, Guid technologyId, bool assigned)
    {
        if (isRelationship) Relationship(objectId);
        else Component(objectId);
        var technology = Technology(technologyId);
        var assignments = isRelationship ? RelationshipTechnologies : ComponentTechnologies;
        var assignment = new TechnologyAssignment(objectId, technologyId);
        if (!assigned) assignments.Remove(assignment);
        else if (!assignments.Contains(assignment)) assignments.Add(assignment);
        return technology;
    }

    private static string? OptionalDocumentation(string? documentation)
    {
        var value = documentation?.Trim();
        if (string.IsNullOrEmpty(value)) return null;
        if (value.Length <= 2048 && Uri.TryCreate(value, UriKind.Absolute, out var uri) &&
            uri.Scheme is "http" or "https" && !string.IsNullOrEmpty(uri.Host) && string.IsNullOrEmpty(uri.UserInfo))
            return value;
        throw new ModelException("invalid", "Укажите ссылку на документацию в формате HTTP или HTTPS.");
    }
}
