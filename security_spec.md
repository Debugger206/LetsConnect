# LetzKnct Firestore Security Specification

## 1. Data Invariants
1. **PII Isolation**: Attendee emails, phone numbers, meeting notes, and host private settings (`private/settings`, `appointments`, `reminders`) are readable ONLY by the authenticated host (`request.auth.uid == hostId` with `email_verified == true`), never by unauthenticated visitors or other users.
2. **Public Slot Safety**: Unauthenticated visitors on a shared booking link only read non-PII `publicHosts/{hostId}`, `availability/rules`, `templates`, and `busySlots` (start/end timestamps and buffers only).
3. **Host Identity Integrity**: Every host-owned document enforces `hostUid == hostId` and `hostId == request.auth.uid` on host writes.
4. **Atomic Booking + BusySlot Sync**: When creating an appointment, the matching `busySlots/{appointmentId}` document must exist atomically in the same batch (`existsAfter`).
5. **Immutable Audit Fields**: `hostUid` and `createdAt` cannot be modified after creation.
6. **Terminal Status Lock**: Cancelled appointments (`existing().status == 'cancelled'`) cannot be reopened or mutated.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated `get` on `/publicHosts/host1/appointments/appt1` -> `PERMISSION_DENIED`
2. Authenticated non-owner `list` on `/publicHosts/host1/appointments` -> `PERMISSION_DENIED`
3. Authenticated non-owner `get` on `/publicHosts/host1/private/settings` -> `PERMISSION_DENIED`
4. Shadow field injection (`{ isAdmin: true }`) when creating a `MeetingTemplate` -> `PERMISSION_DENIED`
5. Spoofed `hostUid` (`hostUid != hostId`) when creating a `MeetingTemplate` -> `PERMISSION_DENIED`
6. Oversized `notes` (> 2000 chars) on `Appointment` create -> `PERMISSION_DENIED`
7. Oversized `templateId` (> 128 chars) or invalid ID characters (`../hack`) -> `PERMISSION_DENIED`
8. Appointment create without matching `busySlots` batch write -> `PERMISSION_DENIED`
9. Mutating `createdAt` or `hostUid` during `Appointment` update -> `PERMISSION_DENIED`
10. Reopening a `cancelled` appointment (`status: 'confirmed'`) -> `PERMISSION_DENIED`
11. Unverified email user (`email_verified: false`) writing to `availability/rules` -> `PERMISSION_DENIED`
12. Array flooding (> 10 items) in `syncedCalendars` or `blockedDates` -> `PERMISSION_DENIED`
