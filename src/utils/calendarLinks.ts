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

export function buildShareableBookingLink(templateSlug: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://letzknct.app';
  return `${origin}/?book=${encodeURIComponent(templateSlug)}`;
}
