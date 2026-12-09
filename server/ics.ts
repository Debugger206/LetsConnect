import type { Appointment } from '../src/types.ts';

function toIcsTimestamp(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function buildSingleAppointmentIcs(appt: Appointment, hostEmail: string): string {
  const nowStamp = toIcsTimestamp(new Date().toISOString());
  const descriptionParts = [
    `Purpose: ${appt.purpose}`,
    appt.notes ? `Notes: ${appt.notes}` : '',
    `Attendee: ${appt.attendeeName}`,
    appt.attendeeEmail ? `Email: ${appt.attendeeEmail}` : '',
    appt.attendeePhone ? `Phone: ${appt.attendeePhone}` : '',
    `Location / Link: ${appt.locationOrLink}`,
  ].filter(Boolean);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LetzKnct//Smart Calendar Scheduler//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${appt.id}@letzknct.app`,
    `DTSTAMP:${nowStamp}`,
    `DTSTART:${toIcsTimestamp(appt.startUtc)}`,
    `DTEND:${toIcsTimestamp(appt.endUtc)}`,
    `SUMMARY:${escapeIcsText(`${appt.templateTitle} — ${appt.purpose}`)}`,
    `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`,
    `LOCATION:${escapeIcsText(appt.locationOrLink)}`,
    `ORGANIZER;CN=${escapeIcsText(appt.hostName)}:mailto:${hostEmail}`,
    appt.attendeeEmail
      ? `ATTENDEE;CN=${escapeIcsText(appt.attendeeName)}:mailto:${appt.attendeeEmail}`
      : '',
    `STATUS:${appt.status === 'cancelled' ? 'CANCELLED' : 'CONFIRMED'}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT15M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Upcoming LetzKnct Meeting Reminder',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  return lines.join('\r\n');
}

export function buildCalendarFeedIcs(appointments: Appointment[], hostName: string, hostEmail: string): string {
  const nowStamp = toIcsTimestamp(new Date().toISOString());
  const events = appointments
    .filter((a) => a.status !== 'cancelled')
    .map((appt) => {
      const desc = [
        `Purpose: ${appt.purpose}`,
        appt.notes ? `Notes: ${appt.notes}` : '',
        `Attendee: ${appt.attendeeName} (${appt.attendeeEmail || appt.attendeePhone})`,
      ]
        .filter(Boolean)
        .join('\n');
      return [
        'BEGIN:VEVENT',
        `UID:${appt.id}@letzknct.app`,
        `DTSTAMP:${nowStamp}`,
        `DTSTART:${toIcsTimestamp(appt.startUtc)}`,
        `DTEND:${toIcsTimestamp(appt.endUtc)}`,
        `SUMMARY:${escapeIcsText(`${appt.templateTitle} — ${appt.attendeeName}`)}`,
        `DESCRIPTION:${escapeIcsText(desc)}`,
        `LOCATION:${escapeIcsText(appt.locationOrLink)}`,
        `ORGANIZER;CN=${escapeIcsText(hostName)}:mailto:${hostEmail}`,
        'STATUS:CONFIRMED',
        'END:VEVENT',
      ].join('\r\n');
    });

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LetzKnct//Calendar Feed//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeIcsText(`${hostName} · LetzKnct`)}`,
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');
}
