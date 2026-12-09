using System.Text;
using Grpc.Core;
using LetzKnct.Contracts.Grpc;

namespace LetzKnct.CalendarSyncService.Grpc;

public sealed class CalendarSyncGrpcService : CalendarSyncGrpc.CalendarSyncGrpcBase
{
    public override Task<SyncAppointmentResponse> SyncAppointment(
        SyncAppointmentRequest request,
        ServerCallContext context)
    {
        return Task.FromResult(new SyncAppointmentResponse
        {
            Success = true,
            ExternalEventId = $"{request.Provider}-{Guid.NewGuid():N}",
            ConferenceLink = request.Location
        });
    }

    public override Task<GenerateIcsResponse> GenerateIcs(
        GenerateIcsRequest request,
        ServerCallContext context)
    {
        var sb = new StringBuilder();
        sb.AppendLine("BEGIN:VCALENDAR");
        sb.AppendLine("VERSION:2.0");
        sb.AppendLine("PRODID:-//LetzKnct//CalendarSyncService//EN");
        sb.AppendLine("BEGIN:VEVENT");
        sb.AppendLine($"UID:{request.AppointmentId}@letzknct.app");
        sb.AppendLine($"DTSTAMP:{DateTime.UtcNow:yyyyMMddTHHmmssZ}");
        sb.AppendLine("SUMMARY:LetzKnct Scheduled Meeting");
        sb.AppendLine("END:VEVENT");
        sb.AppendLine("END:VCALENDAR");

        return Task.FromResult(new GenerateIcsResponse { IcsPayload = sb.ToString() });
    }
}
