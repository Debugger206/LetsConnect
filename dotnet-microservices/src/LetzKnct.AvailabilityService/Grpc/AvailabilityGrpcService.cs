using Grpc.Core;
using LetzKnct.AvailabilityService.Infrastructure;
using LetzKnct.Contracts.Grpc;
using Microsoft.EntityFrameworkCore;

namespace LetzKnct.AvailabilityService.Grpc;

public sealed class AvailabilityGrpcService : AvailabilityGrpc.AvailabilityGrpcBase
{
    private readonly AvailabilityDbContext _db;

    public AvailabilityGrpcService(AvailabilityDbContext db)
    {
        _db = db;
    }

    public override async Task<GetAvailableSlotsResponse> GetAvailableSlots(
        GetAvailableSlotsRequest request,
        ServerCallContext context)
    {
        if (!Guid.TryParse(request.HostId, out var hostId) ||
            !DateOnly.TryParse(request.DateIso, out var targetDate))
        {
            throw new RpcException(new Status(StatusCode.InvalidArgument, "Invalid HostId or DateIso."));
        }

        var policy = await _db.Policies
            .Include(p => p.WeeklyWindows)
            .Include(p => p.BlockedDates)
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.HostId == hostId, context.CancellationToken);

        var hostTz = TimeZoneInfo.FindSystemTimeZoneById(policy?.HostTimezone ?? "America/Los_Angeles");
        var visitorTzId = string.IsNullOrWhiteSpace(request.VisitorTimezone)
            ? hostTz.Id
            : request.VisitorTimezone;
        var visitorTz = TimeZoneInfo.FindSystemTimeZoneById(visitorTzId);

        var response = new GetAvailableSlotsResponse
        {
            HostTimezone = hostTz.Id,
            VisitorTimezone = visitorTz.Id
        };

        if (policy is not null && policy.BlockedDates.Any(b => b.BlockedDate == targetDate))
        {
            return response;
        }

        var dayRule = policy?.WeeklyWindows.FirstOrDefault(w => w.DayOfWeek == (int)targetDate.DayOfWeek);
        if (dayRule is not null && !dayRule.Enabled)
        {
            return response;
        }

        var startTime = TimeOnly.Parse(dayRule?.StartTime ?? "09:00");
        var endTime = TimeOnly.Parse(dayRule?.EndTime ?? "17:00");
        var increment = TimeSpan.FromMinutes(policy?.SlotIncrementMinutes ?? 30);
        var duration = TimeSpan.FromMinutes(request.DurationMinutes > 0 ? request.DurationMinutes : 30);
        var minNoticeUtc = DateTimeOffset.UtcNow.AddMinutes(policy?.MinimumNoticeMinutes ?? 60);

        var localStart = targetDate.ToDateTime(startTime);
        var localEnd = targetDate.ToDateTime(endTime);
        var cursorUtc = new DateTimeOffset(localStart, hostTz.GetUtcOffset(localStart)).ToUniversalTime();
        var windowEndUtc = new DateTimeOffset(localEnd, hostTz.GetUtcOffset(localEnd)).ToUniversalTime();

        while (cursorUtc + duration <= windowEndUtc)
        {
            if (cursorUtc >= minNoticeUtc)
            {
                var slotEnd = cursorUtc + duration;
                var hostLocal = TimeZoneInfo.ConvertTime(cursorUtc, hostTz);
                var visitorLocal = TimeZoneInfo.ConvertTime(cursorUtc, visitorTz);

                response.Slots.Add(new SlotDto
                {
                    StartUtc = cursorUtc.ToString("O"),
                    EndUtc = slotEnd.ToString("O"),
                    HostTimeLabel = hostLocal.ToString("h:mm tt"),
                    VisitorTimeLabel = visitorLocal.ToString("h:mm tt")
                });
            }

            cursorUtc += increment;
        }

        return response;
    }

    public override async Task<ValidateSlotResponse> ValidateSlot(
        ValidateSlotRequest request,
        ServerCallContext context)
    {
        if (!Guid.TryParse(request.HostId, out var hostId) ||
            !DateTimeOffset.TryParse(request.StartUtc, out var startUtc))
        {
            return new ValidateSlotResponse { IsAvailable = false, ConflictReason = "Invalid slot input." };
        }

        var policy = await _db.Policies
            .Include(p => p.WeeklyWindows)
            .Include(p => p.BlockedDates)
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.HostId == hostId, context.CancellationToken);

        var hostTzId = policy?.HostTimezone ?? "America/Los_Angeles";
        var hostTz = TimeZoneInfo.FindSystemTimeZoneById(hostTzId);
        var localStart = TimeZoneInfo.ConvertTime(startUtc, hostTz);
        var localDate = DateOnly.FromDateTime(localStart.DateTime);

        if (policy is not null && policy.BlockedDates.Any(b => b.BlockedDate == localDate))
        {
            return new ValidateSlotResponse
            {
                IsAvailable = false,
                ConflictReason = "Selected date is blocked by host availability policy.",
                HostTimezone = hostTzId
            };
        }

        return new ValidateSlotResponse
        {
            IsAvailable = true,
            ConflictReason = string.Empty,
            HostTimezone = hostTzId
        };
    }

    public override async Task<AvailabilityRuleResponse> UpsertAvailabilityRule(
        UpsertAvailabilityRequest request,
        ServerCallContext context)
    {
        if (!Guid.TryParse(request.HostId, out var hostId))
        {
            throw new RpcException(new Status(StatusCode.InvalidArgument, "Invalid HostId."));
        }

        var policy = await _db.Policies
            .Include(p => p.WeeklyWindows)
            .FirstOrDefaultAsync(p => p.HostId == hostId, context.CancellationToken);

        if (policy is null)
        {
            policy = new HostAvailabilityPolicy { HostId = hostId };
            _db.Policies.Add(policy);
        }

        policy.HostTimezone = request.HostTimezone;
        policy.BufferBeforeMinutes = request.BufferBeforeMinutes;
        policy.BufferAfterMinutes = request.BufferAfterMinutes;
        policy.MinimumNoticeMinutes = request.MinimumNoticeMinutes;
        policy.SlotIncrementMinutes = request.SlotIncrementMinutes;
        policy.MaxBookingsPerDay = request.MaxBookingsPerDay;

        _db.WeeklyWindows.RemoveRange(policy.WeeklyWindows);
        foreach (var rule in request.WeeklyRules)
        {
            policy.WeeklyWindows.Add(new WeeklyAvailabilityWindow
            {
                Id = Guid.NewGuid(),
                HostId = hostId,
                DayOfWeek = rule.DayOfWeek,
                Enabled = rule.Enabled,
                StartTime = rule.StartTime,
                EndTime = rule.EndTime
            });
        }

        await _db.SaveChangesAsync(context.CancellationToken);
        return new AvailabilityRuleResponse { Saved = true };
    }
}
