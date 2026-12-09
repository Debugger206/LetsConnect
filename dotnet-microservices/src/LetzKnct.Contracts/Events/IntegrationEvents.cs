namespace LetzKnct.Contracts.Events;

public sealed record AppointmentScheduledEvent
{
    public required Guid AppointmentId { get; init; }
    public required Guid HostId { get; init; }
    public required string HostName { get; init; }
    public required string HostEmail { get; init; }
    public required string TemplateTitle { get; init; }
    public required string AttendeeName { get; init; }
    public string? AttendeeEmail { get; init; }
    public string? AttendeePhone { get; init; }
    public required string Purpose { get; init; }
    public string? Notes { get; init; }
    public required string Mode { get; init; }
    public required string LocationOrLink { get; init; }
    public required DateTimeOffset StartUtc { get; init; }
    public required DateTimeOffset EndUtc { get; init; }
    public required string AttendeeTimezone { get; init; }
    public required string HostTimezone { get; init; }
    public DateTimeOffset OccurredAtUtc { get; init; } = DateTimeOffset.UtcNow;
}

public sealed record AppointmentCancelledEvent
{
    public required Guid AppointmentId { get; init; }
    public required Guid HostId { get; init; }
    public string? AttendeeEmail { get; init; }
    public string? AttendeePhone { get; init; }
    public required string Reason { get; init; }
    public DateTimeOffset OccurredAtUtc { get; init; } = DateTimeOffset.UtcNow;
}

public sealed record CalendarSyncCompletedEvent
{
    public required Guid AppointmentId { get; init; }
    public required string Provider { get; init; }
    public required string ExternalEventId { get; init; }
    public string? ConferenceLink { get; init; }
    public DateTimeOffset SyncedAtUtc { get; init; } = DateTimeOffset.UtcNow;
}

public sealed record ReminderDispatchedEvent
{
    public required Guid ReminderId { get; init; }
    public required Guid AppointmentId { get; init; }
    public required string Channel { get; init; } // Email | Sms
    public required string Recipient { get; init; }
    public required DateTimeOffset SentAtUtc { get; init; }
}
