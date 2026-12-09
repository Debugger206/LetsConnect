using LetzKnct.Contracts.Grpc;
using LetzKnct.SchedulingService.Grpc;
using LetzKnct.SchedulingService.Infrastructure;
using MassTransit;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

// EF Core 8 configured for either SQL Server or Oracle Database
var provider = builder.Configuration["DatabaseProvider"] ?? "SqlServer";
var connectionString = builder.Configuration.GetConnectionString(provider)
    ?? builder.Configuration.GetConnectionString("DefaultConnection");

builder.Services.AddDbContext<SchedulingDbContext>(options =>
{
    if (provider.Equals("Oracle", StringComparison.OrdinalIgnoreCase))
    {
        options.UseOracle(connectionString);
    }
    else
    {
        options.UseSqlServer(connectionString);
    }
});

// Inter-service gRPC client to AvailabilityService
builder.Services.AddGrpcClient<AvailabilityGrpc.AvailabilityGrpcClient>(o =>
{
    o.Address = new Uri(builder.Configuration["Services:AvailabilityGrpcUrl"] ?? "http://availability-service:5002");
});

// RabbitMQ Event Bus via MassTransit
builder.Services.AddMassTransit(x =>
{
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
app.MapGrpcService<SchedulingGrpcService>();
app.MapGet("/health", () => Results.Ok(new { service = "LetzKnct.SchedulingService", status = "healthy" }));

app.Run();
