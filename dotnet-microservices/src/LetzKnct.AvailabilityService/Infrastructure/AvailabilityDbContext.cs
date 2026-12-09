using Microsoft.EntityFrameworkCore;

namespace LetzKnct.AvailabilityService.Infrastructure;

public sealed class HostAvailabilityPolicy
{
    public Guid HostId { get; set; }
    public string HostTimezone { get; set; } = "America/Los_Angeles";
    public int BufferBeforeMinutes { get; set; } = 10;
    public int BufferAfterMinutes { get; set; } = 10;
    public int MinimumNoticeMinutes { get; set; } = 60;
    public int SlotIncrementMinutes { get; set; } = 30;
    public int MaxBookingsPerDay { get; set; } = 8;
    public ICollection<WeeklyAvailabilityWindow> WeeklyWindows { get; set; } = new List<WeeklyAvailabilityWindow>();
    public ICollection<BlockedDateOverride> BlockedDates { get; set; } = new List<BlockedDateOverride>();
}

public sealed class WeeklyAvailabilityWindow
{
    public Guid Id { get; set; }
    public Guid HostId { get; set; }
    public int DayOfWeek { get; set; }
    public bool Enabled { get; set; }
    public string StartTime { get; set; } = "09:00";
    public string EndTime { get; set; } = "17:00";
}

public sealed class BlockedDateOverride
{
    public Guid Id { get; set; }
    public Guid HostId { get; set; }
    public DateOnly BlockedDate { get; set; }
    public string Reason { get; set; } = string.Empty;
}

public sealed class AvailabilityDbContext : DbContext
{
    public AvailabilityDbContext(DbContextOptions<AvailabilityDbContext> options) : base(options)
    {
    }

    public DbSet<HostAvailabilityPolicy> Policies => Set<HostAvailabilityPolicy>();
    public DbSet<WeeklyAvailabilityWindow> WeeklyWindows => Set<WeeklyAvailabilityWindow>();
    public DbSet<BlockedDateOverride> BlockedDates => Set<BlockedDateOverride>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<HostAvailabilityPolicy>(e =>
        {
            e.ToTable("HOST_AVAILABILITY_POLICIES");
            e.HasKey(x => x.HostId);
            e.Property(x => x.HostTimezone).HasMaxLength(80).IsRequired();
        });

        modelBuilder.Entity<WeeklyAvailabilityWindow>(e =>
        {
            e.ToTable("WEEKLY_AVAILABILITY_WINDOWS");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.HostId, x.DayOfWeek }).IsUnique();
        });

        modelBuilder.Entity<BlockedDateOverride>(e =>
        {
            e.ToTable("BLOCKED_DATES");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.HostId, x.BlockedDate }).IsUnique();
        });
    }
}
