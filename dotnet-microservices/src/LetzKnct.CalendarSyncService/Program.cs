using LetzKnct.CalendarSyncService.Consumers;
using LetzKnct.CalendarSyncService.Grpc;
using MassTransit;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddMassTransit(x =>
{
    x.AddConsumer<AppointmentScheduledCalendarConsumer>();
    x.UsingRabbitMq((context, cfg) =>
    {
        cfg.Host(builder.Configuration["RabbitMq:Host"] ?? "rabbitmq", "/", h =>
        {
            h.Username(builder.Configuration["RabbitMq:Username"] ?? "guest");
            h.Password(builder.Configuration["RabbitMq:Password"] ?? "guest");
        });
        cfg.ConfigureEndpoints(context);
    });
});

builder.Services.AddGrpc();

var app = builder.Build();
app.MapGrpcService<CalendarSyncGrpcService>();
app.MapGet("/health", () => Results.Ok(new { service = "LetzKnct.CalendarSyncService", status = "healthy" }));

app.Run();
