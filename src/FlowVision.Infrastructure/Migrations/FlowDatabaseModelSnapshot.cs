using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace FlowVision.Infrastructure;

[DbContext(typeof(FlowDatabase))]
public sealed class FlowDatabaseModelSnapshot : ModelSnapshot
{
    protected override void BuildModel(ModelBuilder model) => ProjectSchema.Configure(model, c4: true);
}
