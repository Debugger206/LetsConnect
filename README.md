# LetzKnct — Interactive Calendar Scheduling & Distributed .NET 8 Booking Engine

**LetzKnct** is a full-stack, interactive calendar scheduling web application designed to eliminate back-and-forth booking friction while demonstrating an enterprise-grade, event-driven **.NET 8 microservice architecture**. 

Whether booking a quick virtual call or coordinating an in-person meeting across international timezones, LetzKnct provides customizable booking workflows, two-way calendar synchronization, and automated multi-channel reminder queues—backed by a modular C# backend built with **gRPC**, **Entity Framework Core (SQL Server & Oracle)**, and **MassTransit over RabbitMQ**.

---

## ✨ Core Scheduling Features

### 🔗 Flexible Booking & Shareable Links
* **Instant Shareable Booking Links:** Generate clean, customizable URLs for one-on-one meetings, consultations, or recurring sessions.
* **Dual Contact Channels:** Guests can book seamlessly using either an **email address** or **phone number**, ensuring accessibility across mobile-first and desktop workflows.
* **Rich Meeting Context:** Built-in **Purpose** and **Notes** fields capture agendas, preparation details, and custom intake questions prior to the call.

### 📍 Virtual & In-Person Location Support
* **Online Video Meetings:** Supports dynamic video conferencing links for remote sessions.
* **Custom Street Addresses:** Configure physical meeting locations with full street address details for on-site appointments, client visits, or local meetups.

### ⏱️ Granular Availability & International Timezones
* **Custom Weekly Availability:** Define recurring weekly schedules, working hours, and date-specific overrides.
* **Smart Buffer Times:** Enforce pre-meeting and post-meeting padding to prevent back-to-back fatigue and allow travel or prep time.
* **Automatic Timezone Detection:** Automatically detects invitee browser timezones and converts availability slots in real time, preventing international scheduling errors.
* **Reusable Meeting Templates:** Save frequently used event configurations (duration, buffers, location type, reminder cadence) as one-click templates.

### 📅 Calendar Synchronization & Feeds
* **Google Calendar & Outlook Integration:** Keeps availability accurate by syncing events across major calendar providers.
* **Universal `.ics` Invites:** Generates standards-compliant downloadable `.ics` calendar files for instant import into any desktop or mobile calendar client.
* **Live Calendar Subscription Feed:** Exposes an auto-updating iCalendar (`webcal://` / `.ics`) subscription URL so schedules stay current without manual re-imports.

### 🔔 Automated Notification & Reminder Queues
* **Multi-Channel Reminders:** Dispatches scheduled **Email** and **SMS** reminders prior to booked appointments to minimize no-shows.
* **Asynchronous Queue Processing:** Decouples booking confirmation from notification delivery for resilient retries, rate limiting, and dead-letter handling.

---

## 🏗️ Enterprise .NET 8 Microservice Architecture

Alongside the live interactive web application, this repository includes the complete, production-structured **.NET 8 C# backend** (also browsable directly in the app under **Integrations**).

### Architectural Highlights

| Layer / Component | Technology | Responsibility |
| :--- | :--- | :--- |
| **Runtime & Language** | `.NET 8` / `C# 12` | High-performance, cross-platform backend services with minimal APIs and background workers. |
| **Inter-Service Communication** | `gRPC` (Protobuf) | Low-latency, strongly-typed synchronous RPC contracts between booking, availability, and integration services. |
| **Event Bus & Messaging** | `MassTransit` + `RabbitMQ` | Asynchronous pub/sub event orchestration for booking lifecycle events (`BookingCreated`, `BookingRescheduled`, `ReminderScheduled`). |
| **Data Access & Persistence** | `Entity Framework Core 8` | Dual-provider persistence layer pre-configured for both **Microsoft SQL Server** and **Oracle Database**. |
| **Notification Workers** | Background Hosted Services | Consumes RabbitMQ queues to process delayed Email and SMS reminder dispatches with retry policies. |

### Service Breakdown

```text
LetzKnct/
├── src/
│   ├── Services/
│   │   ├── LetzKnct.Booking.API/          # Public REST endpoints & booking orchestration
│   │   ├── LetzKnct.Availability.gRPC/    # High-speed slot calculation, buffer logic & timezone engine
│   │   ├── LetzKnct.CalendarSync.Worker/  # Google Calendar, Outlook & .ics feed synchronization
│   │   └── LetzKnct.Notifications.Worker/ # MassTransit consumers for Email & SMS reminder queues
│   ├── BuildingBlocks/
│   │   ├── LetzKnct.Contracts/            # Shared Protobuf (.proto) definitions & MassTransit event contracts
│   │   └── LetzKnct.Persistence/          # EF Core DbContexts, migrations & SQL Server / Oracle providers
└── integrations/                          # Reference architecture & interactive code explorer assets
