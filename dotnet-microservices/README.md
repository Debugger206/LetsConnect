# LetzKnct — .NET 8 Microservices Architecture

This directory contains the GitHub-ready **.NET 8** distributed backend architecture for **LetzKnct**.

## Services & Communication Topology

- **LetzKnct.ApiGateway**: ASP.NET Core 8 Minimal API gateway translating external REST requests into internal **gRPC** calls.
- **LetzKnct.Contracts**: Shared **Protobuf** service definitions (`scheduling.proto`, `availability.proto`, `calendar_sync.proto`) and **RabbitMQ** integration event contracts (`AppointmentScheduledEvent`, `AppointmentCancelledEvent`, `CalendarSyncCompletedEvent`, `ReminderDispatchedEvent`).
- **LetzKnct.SchedulingService**: Owns hosts, reusable meeting templates, and appointments. Persists data with **Entity Framework Core 8** (configurable between **SQL Server** and **Oracle Database** via `DatabaseProvider`) and publishes domain events over **RabbitMQ** (MassTransit).
- **LetzKnct.AvailabilityService**: Computes conflict-free slots with configurable buffer times (`bufferBeforeMinutes`, `bufferAfterMinutes`), weekly working hours, blocked dates, and automatic **IANA Timezone** conversion.
- **LetzKnct.CalendarSyncService**: Consumes `AppointmentScheduledEvent` from RabbitMQ and pushes events to **Google Calendar** and **Microsoft Outlook / Graph**, plus RFC 5545 `.ics` export.
- **LetzKnct.NotificationService**: Background worker + RabbitMQ consumer scheduling and dispatching automated **Email** and **SMS** attendee reminders (`24h`, `1h`, `15m` before meeting start).

## Running with Docker Compose

```bash
cd dotnet-microservices
# SQL Server + RabbitMQ + all .NET 8 microservices
docker compose up --build

# Or start with Oracle Database XE profile
DatabaseProvider=Oracle docker compose --profile oracle up --build
```
