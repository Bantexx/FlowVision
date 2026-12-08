namespace FlowVision.Domain;

public sealed partial class Project
{
    public List<TagGroup> TagGroups { get; init; } = [];
    public List<TagValue> TagValues { get; init; } = [];
    public List<TagAssignment> ComponentTags { get; init; } = [];
    public List<TagAssignment> RelationshipTags { get; init; } = [];

    public TagGroup SaveTagGroup(Guid? id, string? name)
    {
        var updated = new TagGroup(id ?? Guid.NewGuid(), RequiredName(name));
        if (id is Guid existing) TagGroups[TagGroups.IndexOf(FindTagGroup(existing))] = updated;
        else TagGroups.Add(updated);
        return updated;
    }

    public TagGroup RemoveTagGroup(Guid id)
    {
        var group = FindTagGroup(id);
        ComponentTags.RemoveAll(tag => tag.GroupId == id);
        RelationshipTags.RemoveAll(tag => tag.GroupId == id);
        TagValues.RemoveAll(tag => tag.GroupId == id);
        TagGroups.Remove(group);
        return group;
    }

    public TagValue SaveTagValue(Guid groupId, Guid? id, string? name, string? color)
    {
        FindTagGroup(groupId);
        var existing = id is Guid key ? FindTagValue(groupId, key) : null;
        var updated = new TagValue(existing?.Id ?? Guid.NewGuid(), groupId, RequiredName(name),
            RequiredColor(color ?? existing?.Color, TagValues.Count, "тега"));
        if (existing is null) TagValues.Add(updated);
        else TagValues[TagValues.IndexOf(existing)] = updated;
        return updated;
    }

    public TagValue RemoveTagValue(Guid groupId, Guid valueId)
    {
        var value = FindTagValue(groupId, valueId);
        ComponentTags.RemoveAll(tag => tag.ValueId == valueId);
        RelationshipTags.RemoveAll(tag => tag.ValueId == valueId);
        TagValues.Remove(value);
        return value;
    }

    public TagGroup SetTag(Guid objectId, bool isRelationship, Guid groupId, Guid? valueId)
    {
        if (isRelationship) Relationship(objectId);
        else Component(objectId);
        var group = FindTagGroup(groupId);
        if (valueId is Guid value && !TagValues.Any(item => item.GroupId == groupId && item.Id == value))
            throw new ModelException("invalid", "Значение не входит в выбранную группу тегов.");

        var assignments = isRelationship ? RelationshipTags : ComponentTags;
        assignments.RemoveAll(tag => tag.ObjectId == objectId && tag.GroupId == groupId);
        if (valueId is Guid assigned) assignments.Add(new TagAssignment(objectId, groupId, assigned));
        return group;
    }

    private TagGroup FindTagGroup(Guid id) => TagGroups.Find(group => group.Id == id) ?? throw Missing("Группа тегов");

    private TagValue FindTagValue(Guid groupId, Guid id) =>
        TagValues.Find(value => value.GroupId == groupId && value.Id == id) ?? throw Missing("Значение тега");
}
