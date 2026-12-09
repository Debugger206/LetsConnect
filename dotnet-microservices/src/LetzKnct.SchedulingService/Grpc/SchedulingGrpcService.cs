using Grpc.Core;
using LetzKnct.Contracts.Events;
using LetzKnct.Contracts.Grpc;
using LetzKnct.SchedulingService.Domain;
using LetzKnct.SchedulingService.Infrastructure;
using MassTransit;
using Microsoft.EntityFrameworkCore;

namespace LetzKnct.SchedulingService.Grpc;

public sealed class SchedulingGrpcService : SchedulingGrpc.SchedulingGrpcBase
{
    private readonly SchedulingDbContext _db;
    private readonly AvailabilityGrpc.AvailabilityGrpcClient _availabilityClient;
    private readonly IPublishEndpoint _publishEndpoint;

    public SchedulingGrpcService(
        SchedulingDbContext db,
        AvailabilityGrpc.AvailabilityGrpcClient availabilityClient,
        IPublishEndpoint publishEndpoint)
    {
        _db = db;
        _availabilityClient = availabilityClient;
        _publishEndpoint = publishEndpoint;
    }

    public override async Task<AppointmentResponse> ScheduleAppointment(
        ScheduleAppointmentRequest request,
        ServerCallContext context)
    {
        if (string.IsNullOrWhiteSpace(request.AttendeeEmail) &&
            string.IsNullOrWhiteSpace(request.AttendeePhone))
        {
            throw new RpcException(new Status(StatusCode.InvalidArgument,
                "Attendee email or phone number is required."));
        }

        if (!Guid.TryParse(request.HostId, out var hostId) ||
            !Guid.TryParse(request.TemplateId, out var templateId))
        {
            throw new RpcException(new Status(StatusCode.InvalidArgument, "Invalid HostId or TemplateId."));
        }

        var host = await _db.HostProfiles.FirstOrDefaultAsync(h => h.Id == hostId, context.CancellationToken)
            ?? throw new RpcException(new Status(StatusCode.NotFound, "Host not found."));

        var template = await _db.MeetingTemplates.FirstOrDefaultAsync(
                t => t.Id == templateId && t.HostId == hostId,
                context.CancellationToken)
            ?? throw new RpcException(new Status(StatusCode.NotFound, "Meeting template not found."));

        if (!DateTimeOffset.TryParse(request.StartUtc, out var startUtc))
        {
            throw new RpcException(new Status(StatusCode.InvalidArgument, "Invalid start_utc timestamp."));
        }

        var bufferBefore = template.BufferBeforeMinutes ?? 10;
        var bufferAfter = template.BufferAfterMinutes ?? 10;

        // Inter-service gRPC verification against AvailabilityService
        var slotCheck = await _availabilityClient.ValidateSlotAsync(new ValidateSlotRequest
        {
            HostId = hostId.ToString(),
            StartUtc = startUtc.ToString("O"),
            DurationMinutes = template.DurationMinutes,
            BufferBeforeMinutes = bufferBefore,
            BufferAfterMinutes = bufferAfter
        }, cancellationToken: context.CancellationToken);

        if (!slotCheck.IsAvailable)
        {
            throw new RpcException(new Status(StatusCode.FailedPrecondition, slotCheck.ConflictReason));
        }

        var endUtc = startUtc.AddMinutes(template.DurationMinutes);
        var mode = string.IsNullOrWhiteSpace(request.Mode) ? template.Mode : request.Mode;

        var locationOrLink = mode switch
        {
            "in_person" => string.IsNullOrWhiteSpace(request.LocationAddress)
                ? (string.IsNullOrWhiteSpace(template.LocationAddress)
                    ? host.DefaultLocationAddress
                    : template.LocationAddress)
                : request.LocationAddress,
            "phone" => !string.IsNullOrWhiteSpace(request.AttendeePhone)
                ? request.AttendeePhone
                : host.Phone,
            _ => $"https://meet.letzknct.app/{Guid.NewGuid().ToString("N")[..10]}"
        };

        var appointment = new Appointment
        {
            Id = Guid.NewGuid(),
            HostId = host.Id,
            TemplateId = template.Id,
            TemplateTitle = template.Title,
            AttendeeName = request.AttendeeName.Trim(),
            AttendeeEmail = request.AttendeeEmail.Trim(),
            AttendeePhone = request.AttendeePhone.Trim(),
            Purpose = string.IsNullOrWhiteSpace(request.Purpose) ? template.DefaultPurpose : request.Purpose.Trim(),
            Notes = request.Notes.Trim(),
            Mode = mode,
            LocationOrLink = locationOrLink,
            StartUtc = startUtc,
            EndUtc = endUtc,
            AttendeeTimezone = string.IsNullOrWhiteSpace(request.AttendeeTimezone)
                ? host.HostTimezone
                : request.AttendeeTimezone,
            HostTimezone = host.HostTimezone,
            BufferBeforeMinutes = bufferBefore,
            BufferAfterMinutes = bufferAfter,
            Status = "confirmed"
        };

        _db.Appointments.Add(appointment);
        await _db.SaveChangesAsync(context.CancellationToken);

        // Publish RabbitMQ domain event for CalendarSyncService & NotificationService
        await _publishEndpoint.Publish(new AppointmentScheduledEvent
        {
            AppointmentId = appointment.Id,
            HostId = host.Id,
            HostName = host.FullName,
            HostEmail = host.Email,
            TemplateTitle = appointment.TemplateTitle,
            AttendeeName = appointment.AttendeeName,
            AttendeeEmail = appointment.AttendeeEmail,
            AttendeePhone = appointment.AttendeePhone,
            Purpose = appointment.Purpose,
            Notes = appointment.Notes,
            Mode = appointment.Mode,
            LocationOrLink = appointment.LocationOrLink,
            StartUtc = appointment.StartUtc,
            EndUtc = appointment.EndUtc,
            AttendeeTimezone = appointment.AttendeeTimezone,
            HostTimezone = appointment.HostTimezone
        }, context.CancellationToken);

        return MapToProto(appointment);
    }

    public override async Task<AppointmentResponse> CancelAppointment(
        CancelAppointmentRequest request,
        ServerCallContext context)
    {
        if (!Guid.TryParse(request.AppointmentId, out var id))
        {
            throw new RpcException(new Status(StatusCode.InvalidArgument, "Invalid appointment ID."));
        }

        var appointment = await _db.Appointments.FirstOrDefaultAsync(a => a.Id == id, context.CancellationToken)
            ?? throw new RpcException(new Status(StatusCode.NotFound, "Appointment not found."));

        appointment.Status = "cancelled";
        await _db.SaveChangesAsync(context.CancellationToken);

        await _publishEndpoint.Publish(new AppointmentCancelledEvent
        {
            AppointmentId = appointment.Id,
            HostId = appointment.HostId,
            AttendeeEmail = appointment.AttendeeEmail,
            AttendeePhone = appointment.AttendeePhone,
            Reason = request.Reason
        }, context.CancellationToken);

        return MapToProto(appointment);
    }

    public override async Task<AppointmentResponse> GetAppointment(
        GetAppointmentRequest request,
        ServerCallContext context)
    {
        if (!Guid.TryParse(request.AppointmentId, out var id))
        {
            throw new RpcException(new Status(StatusCode.InvalidArgument, "Invalid appointment ID."));
        }

        var appt = await _db.Appointments.AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == id, context.CancellationToken)
            ?? throw new RpcException(new Status(StatusCode.NotFound, "Appointment not found."));

        return MapToProto(appt);
    }

    public override async Task<ListAppointmentsResponse> ListAppointments(
        ListAppointmentsRequest request,
        ServerCallContext context)
    {
        if (!Guid.TryParse(request.HostId, out var hostId))
        {
            throw new RpcException(new Status(StatusCode.InvalidArgument, "Invalid host ID."));
        }

        var query = _db.Appointments.AsNoTracking().Where(a => a.HostId == hostId);
        if (!string.IsNullOrWhiteSpace(request.StatusFilter))
        {
            query = query.Where(a => a.Status == request.StatusFilter);
        }

        var items = await query.OrderBy(a => a.StartUtc).ToListAsync(context.CancellationToken);
        var response = new ListAppointmentsResponse();
        response.Items.AddRange(items.Select(MapToProto));
        return response;
    }

    private static AppointmentResponse MapToProto(Appointment a) => new()
    {
        Id = a.Id.ToString(),
        HostId = a.HostId.ToString(),
        TemplateId = a.TemplateId.ToString(),
        TemplateTitle = a.TemplateTitle,
        AttendeeName = a.AttendeeName,
        AttendeeEmail = a.AttendeeEmail,
        AttendeePhone = a.AttendeePhone,
        Purpose = a.Purpose,
        Notes = a.Notes,
        Mode = a.Mode,
        LocationOrLink = a.LocationOrLink,
        StartUtc = a.StartUtc.ToString("O"),
        EndUtc = a.EndUtc.ToString("O"),
        AttendeeTimezone = a.AttendeeTimezone,
        HostTimezone = a.HostTimezone,
        BufferBeforeMinutes = a.BufferBeforeMinutes,
        BufferAfterMinutes = a.BufferAfterMinutes,
        Status = a.Status
    };
}
