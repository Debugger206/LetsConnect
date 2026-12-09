export type MeetingMode = 'online' | 'in_person' | 'phone';
export type VideoProvider = 'google_meet' | 'microsoft_teams' | 'zoom' | 'custom';
export type AppointmentStatus = 'confirmed' | 'cancelled' | 'rescheduled';
export type CalendarProvider = 'google' | 'outlook';
export type ReminderChannel = 'email' | 'sms';

export interface HostProfile {
  id: string;
  name: string;
  handle: string;
  role: string;
  email: string;
  phone: string;
  avatarUrl: string;
  officePhotoUrl: string;
  defaultLocationAddress: string;
  hostTimezone: string;
  autoDetectTimezone: boolean;
}

export interface DayAvailability {
  dayOfWeek: number;
  label: string;
  enabled: boolean;
  startTime: string;
  endTime: string;
}

export interface AvailabilitySettings {
  weeklyHours: DayAvailability[];
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  minimumNoticeMinutes: number;
  slotIncrementMinutes: number;
  maxBookingsPerDay: number;
  blockedDates: string[];
}

export interface MeetingTemplate {
  id: string;
  slug: string;
  title: string;
  description: string;
  durationMinutes: number;
  mode: MeetingMode;
  videoProvider: VideoProvider;
  locationAddress: string;
  defaultPurpose: string;
  bufferBeforeMinutes: number | null;
  bufferAfterMinutes: number | null;
  isActive: boolean;
  colorHex: string;
}

export interface CalendarSyncSettings {
  googleCalendarConnected: boolean;
  googleCalendarEmail: string;
  googleConflictCheck: boolean;
  googleAutoCreateMeet: boolean;
  outlookConnected: boolean;
  outlookEmail: string;
  outlookConflictCheck: boolean;
  outlookAutoCreateTeams: boolean;
  twoWaySyncEnabled: boolean;
  lastSyncedAt: string;
}

export interface ReminderSettings {
  emailEnabled: boolean;
  smsEnabled: boolean;
  offsetsMinutes: number[];
  emailSubjectTemplate: string;
  smsTemplate: string;
}

export interface ReminderLog {
  id: string;
  appointmentId: string;
  attendeeName: string;
  channel: ReminderChannel;
  recipient: string;
  offsetMinutes: number;
  scheduledForUtc: string;
  sentAtUtc: string | null;
  status: 'scheduled' | 'sent' | 'failed';
  messagePreview: string;
}

export interface Appointment {
  id: string;
  templateId: string;
  templateTitle: string;
  hostName: string;
  attendeeName: string;
  attendeeEmail: string;
  attendeePhone: string;
  purpose: string;
  notes: string;
  mode: MeetingMode;
  locationOrLink: string;
  startUtc: string;
  endUtc: string;
  attendeeTimezone: string;
  hostTimezone: string;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  status: AppointmentStatus;
  syncedCalendars: CalendarProvider[];
  createdAtUtc: string;
}

export interface SlotItem {
  startUtc: string;
  endUtc: string;
  hostTimeLabel: string;
  visitorTimeLabel: string;
}

export interface WorkspaceState {
  host: HostProfile;
  availability: AvailabilitySettings;
  templates: MeetingTemplate[];
  calendarSync: CalendarSyncSettings;
  reminderSettings: ReminderSettings;
  appointments: Appointment[];
  reminders: ReminderLog[];
}
