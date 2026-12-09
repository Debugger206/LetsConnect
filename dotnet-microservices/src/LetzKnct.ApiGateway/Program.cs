using LetzKnct.Contracts.Grpc;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

builder.Services.AddGrpcClient<SchedulingGrpc.SchedulingGrpcClient>(o =>
{
    o.Address = new Uri(builder.Configuration["Services:SchedulingGrpcUrl"] ?? "http://scheduling-service:5001");
});
builder.Services.AddGrpcClient<AvailabilityGrpc.AvailabilityGrpcClient>(o =>
{
    o.Address = new Uri(builder.Configuration["Services:AvailabilityGrpcUrl"] ?? "http://availability-service:5002");
});
builder.Services.AddGrpcClient<CalendarSyncGrpc.CalendarSyncGrpcClient>(o =>
{
    o.Address = new Uri(builder.Configuration["Services:CalendarSyncGrpcUrl"] ?? "http://calendarsync-service:5003");
});

var app = builder.Build();
app.UseSwagger();
app.UseSwaggerUI();

app.MapGet("/api/slots", async (
    string hostId,
    string date,
    int durationMinutes,
    string visitorTimezone,
    AvailabilityGrpc.AvailabilityGrpcClient client,
    CancellationToken ct) =>
{
    var res = await client.GetAvailableSlotsAsync(new GetAvailableSlotsRequest
    {
        HostId = hostId,
        DateIso = date,
        DurationMinutes = durationMinutes,
        VisitorTimezone = visitorTimezone
    }, cancellationToken: ct);
    return Results.Ok(res);
});

app.MapPost("/api/appointments", async (
    ScheduleAppointmentRequest request,
    SchedulingGrpc.SchedulingGrpcClient client,
    CancellationToken ct) =>
{
    var res = await client.ScheduleAppointmentAsync(request, cancellationToken: ct);
    return Results.Created($"/api/appointments/{res.Id}", res);
});

app.MapGet("/api/appointments/{id}/ics", async (
    string id,
    CalendarSyncGrpc.CalendarSyncGrpcClient client,
    CancellationToken ct) =>
{
    var res = await client.GenerateIcsAsync(new GenerateIcsRequest { AppointmentId = id }, cancellationToken: ct);
    return Results.Text(res.IcsPayload, "text/calendar");
});

app.Run();
