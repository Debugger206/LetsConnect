import fs from 'fs';
import path from 'path';
import type {
  Appointment,
  AvailabilitySettings,
  MeetingTemplate,
  ReminderLog,
  SlotItem,
  WorkspaceState,
} from '../src/types.ts';
import {
  formatDateInZone,
  formatTimeInZone,
  getDateStrInZone,
  getDayOfWeekForDateStr,
  zonedWallTimeToUtc,
} from './timezones.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'letzknct-db.json');

function addDaysIsoDate(baseDate: Date, offsetDays: number, timeZone: string): string {
  const shifted = new Date(baseDate.getTime() + offsetDays * 86_400_000);
  return getDateStrInZone(shifted, timeZone);
}

function createInitialState(): WorkspaceState {
  const hostTimezone = 'America/Los_Angeles';
  const now = new Date();
  const tomorrow = addDaysIsoDate(now, 1, hostTimezone);
  const inTwoDays = addDaysIsoDate(now, 2, hostTimezone);

  const appt1Start = zonedWallTimeToUtc(tomorrow, '10:00', hostTimezone);
  const appt1End = new Date(appt1Start.getTime() + 30 * 60_000);
  const appt2Start = zonedWallTimeToUtc(inTwoDays, '14:00', hostTimezone);
  const appt2End = new Date(appt2Start.getTime() + 60 * 60_000);

  return {
    host: {
      id: 'host-alex-rivera',
      name: 'Alex Rivera',
      handle: 'alex-rivera',
      role: 'Principal Solutions Architect',
      email: 'alex.rivera@letzknct.app',
      phone: '+1 (415) 890-4421',
      avatarUrl: '/src/assets/images/host_avatar_portrait_1796837482534.jpg',
      officePhotoUrl: '/src/assets/images/meeting_studio_room_1796837481350.jpg',
      defaultLocationAddress: '450 Mission St, Suite 400, San Francisco, CA 94105',
      hostTimezone,
      autoDetectTimezone: true,
    },
    availability: {
      weeklyHours: [
        { dayOfWeek: 0, label: 'Sunday', enabled: false, startTime: '09:00', endTime: '17:00' },
        { dayOfWeek: 1, label: 'Monday', enabled: true, startTime: '09:00', endTime: '17:30' },
        { dayOfWeek: 2, label: 'Tuesday', enabled: true, startTime: '09:00', endTime: '17:30' },
        { dayOfWeek: 3, label: 'Wednesday', enabled: true, startTime: '09:00', endTime: '17:30' },
        { dayOfWeek: 4, label: 'Thursday', enabled: true, startTime: '09:00', endTime: '17:30' },
        { dayOfWeek: 5, label: 'Friday', enabled: true, startTime: '09:00', endTime: '15:30' },
        { dayOfWeek: 6, label: 'Saturday', enabled: false, startTime: '10:00', endTime: '14:00' },
      ],
      bufferBeforeMinutes: 10,
      bufferAfterMinutes: 10,
      minimumNoticeMinutes: 60,
      slotIncrementMinutes: 30,
      maxBookingsPerDay: 8,
      blockedDates: [],
    },
    templates: [
      {
        id: 'tpl-discovery-30',
        slug: 'discovery-30',
        title: 'Discovery & Alignment',
        description: 'Quick 30-minute video conversation to scope project goals, timelines, and fit.',
        durationMinutes: 30,
        mode: 'online',
        videoProvider: 'google_meet',
        locationAddress: '',
        defaultPurpose: 'Product & Architecture Alignment',
        bufferBeforeMinutes: null,
        bufferAfterMinutes: null,
        isActive: true,
        colorHex: '#2563EB',
      },
      {
        id: 'tpl-arch-45',
        slug: 'architecture-review-45',
        title: 'Technical Architecture Review',
        description: 'Deep-dive systems walkthrough with Outlook / Teams conferencing and buffer protection.',
        durationMinutes: 45,
        mode: 'online',
        videoProvider: 'microsoft_teams',
        locationAddress: '',
        defaultPurpose: 'Microservice & Cloud Readiness Review',
        bufferBeforeMinutes: 15,
        bufferAfterMinutes: 15,
        isActive: true,
        colorHex: '#0F766E',
      },
      {
        id: 'tpl-studio-60',
        slug: 'studio-workshop-60',
        title: 'In-Person Strategy Session',
        description: 'On-site working session at our San Francisco studio with whiteboard facilities.',
        durationMinutes: 60,
        mode: 'in_person',
        videoProvider: 'custom',
        locationAddress: '450 Mission St, Suite 400, San Francisco, CA 94105',
        defaultPurpose: 'Quarterly Planning Workshop',
        bufferBeforeMinutes: 15,
        bufferAfterMinutes: 20,
        isActive: true,
        colorHex: '#B45309',
      },
      {
        id: 'tpl-phone-15',
        slug: 'quick-sync-15',
        title: 'Executive Check-In Call',
        description: 'Focused 15-minute phone touchpoint for urgent updates and decisions.',
        durationMinutes: 15,
        mode: 'phone',
        videoProvider: 'custom',
        locationAddress: '+1 (415) 890-4421',
        defaultPurpose: 'Quick Status Check-In',
        bufferBeforeMinutes: 5,
        bufferAfterMinutes: 5,
        isActive: true,
        colorHex: '#4338CA',
      },
    ],
    calendarSync: {
      googleCalendarConnected: true,
      googleCalendarEmail: 'alex.rivera@gmail.com',
      googleConflictCheck: true,
      googleAutoCreateMeet: true,
      outlookConnected: true,
      outlookEmail: 'alex.rivera@outlook.com',
      outlookConflictCheck: true,
      outlookAutoCreateTeams: true,
      twoWaySyncEnabled: true,
      lastSyncedAt: now.toISOString(),
    },
    reminderSettings: {
      emailEnabled: true,
      smsEnabled: true,
      offsetsMinutes: [1440, 60, 15],
      emailSubjectTemplate: 'Reminder: {{purpose}} with {{hostName}} at {{startTime}}',
      smsTemplate: 'LetzKnct: Reminder for "{{purpose}}" with {{hostName}} on {{date}} at {{startTime}} ({{timezone}}).',
    },
    appointments: [
      {
        id: 'appt-seed-1',
        templateId: 'tpl-discovery-30',
        templateTitle: 'Discovery & Alignment',
        hostName: 'Alex Rivera',
        attendeeName: 'Priya Nair',
        attendeeEmail: 'priya.nair@northstar.io',
        attendeePhone: '+1 (206) 555-0184',
        purpose: 'Q1 Platform Migration Scope',
        notes: 'Looking to review API gateway options and multi-region latency budgets.',
        mode: 'online',
        locationOrLink: 'https://meet.google.com/lkc-q1m-scope',
        startUtc: appt1Start.toISOString(),
        endUtc: appt1End.toISOString(),
        attendeeTimezone: 'America/New_York',
        hostTimezone,
        bufferBeforeMinutes: 10,
        bufferAfterMinutes: 10,
        status: 'confirmed',
        syncedCalendars: ['google', 'outlook'],
        createdAtUtc: now.toISOString(),
      },
      {
        id: 'appt-seed-2',
        templateId: 'tpl-studio-60',
        templateTitle: 'In-Person Strategy Session',
        hostName: 'Alex Rivera',
        attendeeName: 'Marcus Chen',
        attendeeEmail: 'm.chen@pacificventures.com',
        attendeePhone: '+1 (415) 555-0149',
        purpose: 'Enterprise Security & Roadmap Workshop',
        notes: 'Bringing 2 engineering leads. Please share building badge instructions.',
        mode: 'in_person',
        locationOrLink: '450 Mission St, Suite 400, San Francisco, CA 94105',
        startUtc: appt2Start.toISOString(),
        endUtc: appt2End.toISOString(),
        attendeeTimezone: 'America/Los_Angeles',
        hostTimezone,
        bufferBeforeMinutes: 15,
        bufferAfterMinutes: 20,
        status: 'confirmed',
        syncedCalendars: ['google'],
        createdAtUtc: now.toISOString(),
      },
    ],
    reminders: [
      {
        id: 'rem-seed-1',
        appointmentId: 'appt-seed-1',
        attendeeName: 'Priya Nair',
        channel: 'email',
        recipient: 'priya.nair@northstar.io',
        offsetMinutes: 1440,
        scheduledForUtc: new Date(appt1Start.getTime() - 1440 * 60_000).toISOString(),
        sentAtUtc: null,
        status: 'scheduled',
        messagePreview: `Reminder: Q1 Platform Migration Scope with Alex Rivera on ${formatDateInZone(appt1Start, 'America/New_York')} at ${formatTimeInZone(appt1Start, 'America/New_York')} (America/New_York).`,
      },
      {
        id: 'rem-seed-2',
        appointmentId: 'appt-seed-1',
        attendeeName: 'Priya Nair',
        channel: 'sms',
        recipient: '+1 (206) 555-0184',
        offsetMinutes: 60,
        scheduledForUtc: new Date(appt1Start.getTime() - 60 * 60_000).toISOString(),
        sentAtUtc: null,
        status: 'scheduled',
        messagePreview: `LetzKnct: "Q1 Platform Migration Scope" starts in 1 hour at ${formatTimeInZone(appt1Start, 'America/New_York')}. Link: https://meet.google.com/lkc-q1m-scope`,
      },
    ],
  };
}

export function loadWorkspace(): WorkspaceState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    const initial = createInitialState();
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(raw) as WorkspaceState;
  } catch {
    const initial = createInitialState();
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
}

export function saveWorkspace(state: WorkspaceState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2), 'utf8');
}

export function computeAvailableSlots(
  state: WorkspaceState,
  dateStr: string,
  template: MeetingTemplate,
  visitorTimezone: string
): SlotItem[] {
  const { availability, host, appointments } = state;

  if (availability.blockedDates.includes(dateStr)) {
    return [];
  }

  const dayOfWeek = getDayOfWeekForDateStr(dateStr);
  const dayRule = availability.weeklyHours.find((d) => d.dayOfWeek === dayOfWeek);
  if (!dayRule || !dayRule.enabled) {
    return [];
  }

  const windowStartUtc = zonedWallTimeToUtc(dateStr, dayRule.startTime, host.hostTimezone);
  const windowEndUtc = zonedWallTimeToUtc(dateStr, dayRule.endTime, host.hostTimezone);

  const durationMs = template.durationMinutes * 60_000;
  const incrementMs = Math.max(15, availability.slotIncrementMinutes) * 60_000;
  const bufferBeforeMs =
    (template.bufferBeforeMinutes ?? availability.bufferBeforeMinutes) * 60_000;
  const bufferAfterMs =
    (template.bufferAfterMinutes ?? availability.bufferAfterMinutes) * 60_000;
  const minNoticeUtc = Date.now() + availability.minimumNoticeMinutes * 60_000;

  const activeAppointments = appointments.filter((a) => a.status !== 'cancelled');
  const bookingsOnHostDay = activeAppointments.filter(
    (a) => getDateStrInZone(new Date(a.startUtc), host.hostTimezone) === dateStr
  );
  if (bookingsOnHostDay.length >= availability.maxBookingsPerDay) {
    return [];
  }

  const slots: SlotItem[] = [];
  for (
    let cursorMs = windowStartUtc.getTime();
    cursorMs + durationMs <= windowEndUtc.getTime();
    cursorMs += incrementMs
  ) {
    if (cursorMs < minNoticeUtc) {
      continue;
    }

    const candidateStartWithBuffer = cursorMs - bufferBeforeMs;
    const candidateEndWithBuffer = cursorMs + durationMs + bufferAfterMs;

    const hasConflict = activeAppointments.some((existing) => {
      const existingStartWithBuffer =
        new Date(existing.startUtc).getTime() - existing.bufferBeforeMinutes * 60_000;
      const existingEndWithBuffer =
        new Date(existing.endUtc).getTime() + existing.bufferAfterMinutes * 60_000;
      return (
        candidateStartWithBuffer < existingEndWithBuffer &&
        candidateEndWithBuffer > existingStartWithBuffer
      );
    });

    if (!hasConflict) {
      const startDate = new Date(cursorMs);
      const endDate = new Date(cursorMs + durationMs);
      slots.push({
        startUtc: startDate.toISOString(),
        endUtc: endDate.toISOString(),
        hostTimeLabel: formatTimeInZone(startDate, host.hostTimezone),
        visitorTimeLabel: formatTimeInZone(startDate, visitorTimezone),
      });
    }
  }

  return slots;
}

export function buildRemindersForAppointment(
  state: WorkspaceState,
  appt: Appointment
): ReminderLog[] {
  const { reminderSettings } = state;
  const startDate = new Date(appt.startUtc);
  const displayDate = formatDateInZone(startDate, appt.attendeeTimezone);
  const displayTime = formatTimeInZone(startDate, appt.attendeeTimezone);
  const logs: ReminderLog[] = [];

  for (const offset of reminderSettings.offsetsMinutes) {
    const scheduledFor = new Date(startDate.getTime() - offset * 60_000);
    if (reminderSettings.emailEnabled && appt.attendeeEmail) {
      const preview = reminderSettings.emailSubjectTemplate
        .replace('{{purpose}}', appt.purpose)
        .replace('{{hostName}}', appt.hostName)
        .replace('{{startTime}}', `${displayTime} (${appt.attendeeTimezone})`);
      logs.push({
        id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        appointmentId: appt.id,
        attendeeName: appt.attendeeName,
        channel: 'email',
        recipient: appt.attendeeEmail,
        offsetMinutes: offset,
        scheduledForUtc: scheduledFor.toISOString(),
        sentAtUtc: null,
        status: 'scheduled',
        messagePreview: `${preview} · Location: ${appt.locationOrLink}`,
      });
    }
    if (reminderSettings.smsEnabled && appt.attendeePhone) {
      const preview = reminderSettings.smsTemplate
        .replace('{{purpose}}', appt.purpose)
        .replace('{{hostName}}', appt.hostName)
        .replace('{{date}}', displayDate)
        .replace('{{startTime}}', displayTime)
        .replace('{{timezone}}', appt.attendeeTimezone);
      logs.push({
        id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        appointmentId: appt.id,
        attendeeName: appt.attendeeName,
        channel: 'sms',
        recipient: appt.attendeePhone,
        offsetMinutes: offset,
        scheduledForUtc: scheduledFor.toISOString(),
        sentAtUtc: null,
        status: 'scheduled',
        messagePreview: preview,
      });
    }
  }

  return logs;
}
