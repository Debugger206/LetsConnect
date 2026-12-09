import type {
  Appointment,
  AvailabilitySettings,
  HostProfile,
  MeetingTemplate,
  ReminderLog,
  ReminderSettings,
  SlotItem,
} from '../types';

export interface BusyWindow {
  startUtc: string;
  endUtc: string;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  status: string;
}

function getZonedParts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  });
  const map: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour === '24' ? '0' : map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
    weekday: weekdayMap[map.weekday] ?? 0,
  };
}

export function zonedWallTimeToUtc(dateStr: string, timeStr: string, timeZone: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute] = timeStr.split(':').map(Number);
  const targetUtcAsWall = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  let guessMs = targetUtcAsWall;
  for (let i = 0; i < 2; i++) {
    const parts = getZonedParts(new Date(guessMs), timeZone);
    const actualAsWall = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
      0
    );
    guessMs += targetUtcAsWall - actualAsWall;
  }
  return new Date(guessMs);
}

export function getDateStrInZone(date: Date, timeZone: string): string {
  const p = getZonedParts(date, timeZone);
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function getDayOfWeekForDateStr(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
}

export function formatTimeInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatDateInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

export function computeSlotsFromState(
  host: HostProfile,
  availability: AvailabilitySettings,
  busyWindows: BusyWindow[],
  dateStr: string,
  template: MeetingTemplate,
  visitorTimezone: string
): SlotItem[] {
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

  const activeBusy = busyWindows.filter((b) => b.status !== 'cancelled');
  const bookingsOnHostDay = activeBusy.filter(
    (b) => getDateStrInZone(new Date(b.startUtc), host.hostTimezone) === dateStr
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
    if (cursorMs < minNoticeUtc) continue;

    const candidateStartWithBuffer = cursorMs - bufferBeforeMs;
    const candidateEndWithBuffer = cursorMs + durationMs + bufferAfterMs;

    const hasConflict = activeBusy.some((existing) => {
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

export function buildClientRemindersForAppointment(
  reminderSettings: ReminderSettings,
  appt: Appointment
): ReminderLog[] {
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
        id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        appointmentId: appt.id,
        attendeeName: appt.attendeeName,
        channel: 'email',
        recipient: appt.attendeeEmail,
        offsetMinutes: offset,
        scheduledForUtc: scheduledFor.toISOString(),
        sentAtUtc: null,
        status: 'scheduled',
        messagePreview: `${preview} · Location: ${appt.locationOrLink}`.slice(0, 490),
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
        id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        appointmentId: appt.id,
        attendeeName: appt.attendeeName,
        channel: 'sms',
        recipient: appt.attendeePhone,
        offsetMinutes: offset,
        scheduledForUtc: scheduledFor.toISOString(),
        sentAtUtc: null,
        status: 'scheduled',
        messagePreview: preview.slice(0, 490),
      });
    }
  }

  return logs;
}
