using LetzKnct.Contracts.Events;
using MassTransit;
using Microsoft.EntityFrameworkCore;

namespace LetzKnct.NotificationService;

public sealed class ReminderJob
{
    public Guid Id { get; set; }
    public Guid AppointmentId { get; set; }
    public string Channel { get; set; } = "Email"; // Email | Sms
    public string Recipient { get; set; } = string.Empty;
    public string MessageBody { get; set; } = string.Empty;
    public DateTimeOffset ScheduledForUtc { get; set; }
    public DateTimeOffset? SentAtUtc { get; set; }
    public string Status { get; set; } = "Scheduled";
}

public sealed class NotificationDbContext : DbContext
{
    public NotificationDbContext(DbContextOptions<NotificationDbContext> options) : base(options) { }
    public DbSet<ReminderJob> ReminderJobs => Set<ReminderJob>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<ReminderJob>(e =>
        {
            e.ToTable("REMINDER_JOBS");
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.Status, x.ScheduledForUtc });
            e.Property(x => x.Channel).HasMaxLength(16).IsRequired();
            e.Property(x => x.Recipient).HasMaxLength(200).IsRequired();
            e.Property(x => x.MessageBody).HasMaxLength(1000).IsRequired();
            e.Property(x => x.Status).HasMaxLength(24).IsRequired();
        });
    }
}

public sealed class ScheduleRemindersConsumer : IConsumer<AppointmentScheduledEvent>
{
    private readonly NotificationDbContext _db;

    public ScheduleRemindersConsumer(NotificationDbContext db)
    {
        _db = db;
    }

    public async Task Consume(ConsumeContext<AppointmentScheduledEvent> context)
    {
        var evt = context.Message;
        var offsets = new[] { 1440, 60, 15 };

        foreach (var offset in offsets)
        {
            var fireAt = evt.StartUtc.AddMinutes(-offset);
            if (!string.IsNullOrWhiteSpace(evt.AttendeeEmail))
            {
                _db.ReminderJobs.Add(new ReminderJob
                {
                    Id = Guid.NewGuid(),
                    AppointmentId = evt.AppointmentId,
                    Channel = "Email",
                    Recipient = evt.AttendeeEmail,
                    MessageBody = $"Reminder: {evt.Purpose} with {evt.HostName} at {evt.StartUtc:u}. Location: {evt.LocationOrLink}",
                    ScheduledForUtc = fireAt
                });
            }
            if (!string.IsNullOrWhiteSpace(evt.AttendeePhone))
            {
                _db.ReminderJobs.Add(new ReminderJob
                {
                    Id = Guid.NewGuid(),
                    AppointmentId = evt.AppointmentId,
                    Channel = "Sms",
                    Recipient = evt.AttendeePhone,
                    MessageBody = $"LetzKnct Reminder: '{evt.Purpose}' with {evt.HostName} starts in {offset}m ({evt.LocationOrLink}).",
                    ScheduledForUtc = fireAt
                });
            }
        }

        await _db.SaveChangesAsync(context.CancellationToken);
    }
}

public sealed class ReminderDispatchWorker : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<ReminderDispatchWorker> _logger;

    public ReminderDispatchWorker(IServiceScopeFactory scopeFactory, ILogger<ReminderDispatchWorker> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<NotificationDbContext>();
            var publisher = scope.ServiceProvider.GetRequiredService<IPublishEndpoint>();

            var now = DateTimeOffset.UtcNow;
            var due = await db.ReminderJobs
                .Where(r => r.Status == "Scheduled" && r.ScheduledForUtc <= now)
                .Take(25)
                .ToListAsync(stoppingToken);

            foreach (var job in due)
            {
                _logger.LogInformation("Dispatching {Channel} reminder {Id} to {Recipient}", job.Channel, job.Id, job.Recipient);
                job.Status = "Sent";
                job.SentAtUtc = now;
                await publisher.Publish(new ReminderDispatchedEvent
                {
                    ReminderId = job.Id,
                    AppointmentId = job.AppointmentId,
                    Channel = job.Channel,
                    Recipient = job.Recipient,
                    SentAtUtc = now
                }, stoppingToken);
            }

            if (due.Count > 0)
            {
                await db.SaveChangesAsync(stoppingToken);
            }

            await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken);
        }
    }
}
