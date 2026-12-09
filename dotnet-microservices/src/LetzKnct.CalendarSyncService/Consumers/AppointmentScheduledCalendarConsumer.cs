using LetzKnct.Contracts.Events;
using MassTransit;

namespace LetzKnct.CalendarSyncService.Consumers;

public sealed class AppointmentScheduledCalendarConsumer : IConsumer<AppointmentScheduledEvent>
{
    private readonly ILogger<AppointmentScheduledCalendarConsumer> _logger;

    public AppointmentScheduledCalendarConsumer(ILogger<AppointmentScheduledCalendarConsumer> logger)
    {
        _logger = logger;
    }
    // To handle event appoints
    public async Task Consume(ConsumeContext<AppointmentScheduledEvent> context)
    {
        var evt = context.Message;
        _logger.LogInformation(
            "Syncing appointment {AppointmentId} ({Purpose}) to Google Calendar & Outlook Graph for Host {HostId}",
            evt.AppointmentId,
            evt.Purpose,
            evt.HostId);

        // In production, invoke Google Calendar v3 Events.Insert and Microsoft Graph /me/events
        await context.Publish(new CalendarSyncCompletedEvent
        {
            AppointmentId = evt.AppointmentId,
            Provider = "google,outlook",
            ExternalEventId = $"ext-{evt.AppointmentId:N}",
            ConferenceLink = evt.LocationOrLink
        });
    }
}
