using Microsoft.EntityFrameworkCore;

namespace FlowVision.Actuality.Persistence;

internal sealed class ActualityDatabase(DbContextOptions<ActualityDatabase> options) : DbContext(options);
