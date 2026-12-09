import type { Appointment } from '../types';

export const INTERNATIONAL_TIMEZONES: Array<{ id: string; label: string }> = [
  { id: 'America/Los_Angeles', label: 'Pacific Time — Los Angeles' },
  { id: 'America/Denver', label: 'Mountain Time — Denver' },
  { id: 'America/Chicago', label: 'Central Time — Chicago' },
  { id: 'America/New_York', label: 'Eastern Time — New York' },
  { id: 'America/Toronto', label: 'Eastern Time — Toronto' },
  { id: 'America/Sao_Paulo', label: 'Brasilia Time — Sao Paulo' },
  { id: 'Europe/London', label: 'GMT / BST — London' },
  { id: 'Europe/Berlin', label: 'Central European — Berlin' },
  { id: 'Europe/Paris', label: 'Central European — Paris' },
  { id: 'Asia/Dubai', label: 'Gulf Standard — Dubai' },
  { id: 'Asia/Kolkata', label: 'India Standard — Mumbai / Bengaluru' },
  { id: 'Asia/Singapore', label: 'Singapore Standard — Singapore' },
  { id: 'Asia/Tokyo', label: 'Japan Standard — Tokyo' },
  { id: 'Australia/Sydney', label: 'Australian Eastern — Sydney' },
  { id: 'UTC', label: 'Coordinated Universal Time — UTC' },
];

export function detectBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Los_Angeles';
  } catch {
    return 'America/Los_Angeles';
  }
}

export function getTimezoneOffsetLabel(timeZone: string, date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset',
    }).formatToParts(date);
    return parts.find((p) => p.type === 'timeZoneName')?.value || timeZone;
  } catch {
    return timeZone;
  }
}

export function formatFriendlyDate(isoOrDate: string | Date, timeZone: string): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export function formatFriendlyTime(isoOrDate: string | Date, timeZone: string): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

function toCompactUtc(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export function buildGoogleCalendarUrl(appt: Appointment): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${appt.templateTitle} — ${appt.purpose}`,
    dates: `${toCompactUtc(appt.startUtc)}/${toCompactUtc(appt.endUtc)}`,
    details: [
      `Purpose: ${appt.purpose}`,
      appt.notes ? `Notes: ${appt.notes}` : '',
      `Host: ${appt.hostName}`,
      `Attendee: ${appt.attendeeName}`,
      appt.attendeeEmail ? `Email: ${appt.attendeeEmail}` : '',
      appt.attendeePhone ? `Phone: ${appt.attendeePhone}` : '',
      'Scheduled via LetzKnct',
    ]
      .filter(Boolean)
      .join('\n'),
    location: appt.locationOrLink,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildOutlookCalendarUrl(appt: Appointment): string {
  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: `${appt.templateTitle} — ${appt.purpose}`,
    startdt: new Date(appt.startUtc).toISOString(),
    enddt: new Date(appt.endUtc).toISOString(),
    body: [
      `Purpose: ${appt.purpose}`,
      appt.notes ? `Notes: ${appt.notes}` : '',
      `Location / Link: ${appt.locationOrLink}`,
    ]
      .filter(Boolean)
      .join('\n'),
    location: appt.locationOrLink,
  });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}

export function buildShareableBookingLink(templateSlug: string, hostId?: string | null): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://letzknct.app';
  const params = new URLSearchParams();
  if (hostId) {
    params.set('host', hostId);
  }
  params.set('book', templateSlug);
  return `${origin}/?${params.toString()}`;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function downloadSingleAppointmentIcs(appt: Appointment, hostEmail: string): void {
  const nowStamp = toCompactUtc(new Date().toISOString());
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
    `DTSTART:${toCompactUtc(appt.startUtc)}`,
    `DTEND:${toCompactUtc(appt.endUtc)}`,
    `SUMMARY:${escapeIcsText(`${appt.templateTitle} — ${appt.purpose}`)}`,
    `DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`,
    `LOCATION:${escapeIcsText(appt.locationOrLink)}`,
    `ORGANIZER;CN=${escapeIcsText(appt.hostName)}:mailto:${hostEmail || 'noreply@letzknct.app'}`,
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

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `letzknct-${appt.id}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadCalendarFeedIcs(
  appointments: Appointment[],
  hostName: string,
  hostEmail: string
): void {
  const nowStamp = toCompactUtc(new Date().toISOString());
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
        `DTSTART:${toCompactUtc(appt.startUtc)}`,
        `DTEND:${toCompactUtc(appt.endUtc)}`,
        `SUMMARY:${escapeIcsText(`${appt.templateTitle} — ${appt.attendeeName}`)}`,
        `DESCRIPTION:${escapeIcsText(desc)}`,
        `LOCATION:${escapeIcsText(appt.locationOrLink)}`,
        `ORGANIZER;CN=${escapeIcsText(hostName)}:mailto:${hostEmail || 'noreply@letzknct.app'}`,
        'STATUS:CONFIRMED',
        'END:VEVENT',
      ].join('\r\n');
    });

  const payload = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LetzKnct//Calendar Feed//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeIcsText(`${hostName} · LetzKnct`)}`,
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([payload], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'letzknct-calendar.ics';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

