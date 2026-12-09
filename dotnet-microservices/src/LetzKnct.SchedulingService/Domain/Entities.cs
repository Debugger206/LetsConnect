namespace LetzKnct.SchedulingService.Domain;

public sealed class HostProfile
{
    public Guid Id { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string Handle { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string HostTimezone { get; set; } = "America/Los_Angeles";
    public bool AutoDetectVisitorTimezone { get; set; } = true;
    public string DefaultLocationAddress { get; set; } = string.Empty;
    public ICollection<MeetingTemplate> Templates { get; set; } = new List<MeetingTemplate>();
    public ICollection<Appointment> Appointments { get; set; } = new List<Appointment>();
}

public sealed class MeetingTemplate
{
    public Guid Id { get; set; }
    public Guid HostId { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public int DurationMinutes { get; set; } = 30;
    public string Mode { get; set; } = "online"; // online | in_person | phone
    public string VideoProvider { get; set; } = "google_meet";
    public string LocationAddress { get; set; } = string.Empty;
    public string DefaultPurpose { get; set; } = string.Empty;
    public int? BufferBeforeMinutes { get; set; }
    public int? BufferAfterMinutes { get; set; }
    public bool IsActive { get; set; } = true;
    public HostProfile? Host { get; set; }
}

public sealed class Appointment
{
    public Guid Id { get; set; }
    public Guid HostId { get; set; }
    public Guid TemplateId { get; set; }
    public string TemplateTitle { get; set; } = string.Empty;
    public string AttendeeName { get; set; } = string.Empty;
    public string AttendeeEmail { get; set; } = string.Empty;
    public string AttendeePhone { get; set; } = string.Empty;
    public string Purpose { get; set; } = string.Empty;
    public string Notes { get; set; } = string.Empty;
    public string Mode { get; set; } = "online";
    public string LocationOrLink { get; set; } = string.Empty;
    public DateTimeOffset StartUtc { get; set; }
    public DateTimeOffset EndUtc { get; set; }
    public string AttendeeTimezone { get; set; } = "UTC";
    public string HostTimezone { get; set; } = "America/Los_Angeles";
    public int BufferBeforeMinutes { get; set; }
    public int BufferAfterMinutes { get; set; }
    public string Status { get; set; } = "confirmed"; // confirmed | cancelled | rescheduled
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public HostProfile? Host { get; set; }
}
