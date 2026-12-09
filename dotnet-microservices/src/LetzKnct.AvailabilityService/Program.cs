using LetzKnct.AvailabilityService.Grpc;
using LetzKnct.AvailabilityService.Infrastructure;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

var provider = builder.Configuration["DatabaseProvider"] ?? "SqlServer";
var connectionString = builder.Configuration.GetConnectionString(provider)
    ?? builder.Configuration.GetConnectionString("DefaultConnection");

builder.Services.AddDbContext<AvailabilityDbContext>(options =>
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

builder.Services.AddGrpc();

var app = builder.Build();
app.MapGrpcService<AvailabilityGrpcService>();
app.MapGet("/health", () => Results.Ok(new { service = "LetzKnct.AvailabilityService", status = "healthy" }));

app.Run();
