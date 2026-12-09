import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  Appointment,
  AvailabilitySettings,
  CalendarProvider,
  CalendarSyncSettings,
  HostProfile,
  MeetingMode,
  MeetingTemplate,
  ReminderLog,
  ReminderSettings,
  WorkspaceState,
} from '../types';
import {
  buildClientRemindersForAppointment,
  type BusyWindow,
} from '../utils/slotEngine';

export interface FirestoreWorkspaceResult {
  workspace: WorkspaceState;
  busyWindows: BusyWindow[];
  isHostOwner: boolean;
}

function defaultWeeklyHours() {
  return [
    { dayOfWeek: 0, label: 'Sunday', enabled: false, startTime: '09:00', endTime: '17:00' },
    { dayOfWeek: 1, label: 'Monday', enabled: true, startTime: '09:00', endTime: '17:30' },
    { dayOfWeek: 2, label: 'Tuesday', enabled: true, startTime: '09:00', endTime: '17:30' },
    { dayOfWeek: 3, label: 'Wednesday', enabled: true, startTime: '09:00', endTime: '17:30' },
    { dayOfWeek: 4, label: 'Thursday', enabled: true, startTime: '09:00', endTime: '17:30' },
    { dayOfWeek: 5, label: 'Friday', enabled: true, startTime: '09:00', endTime: '15:30' },
    { dayOfWeek: 6, label: 'Saturday', enabled: false, startTime: '10:00', endTime: '14:00' },
  ];
}

export async function ensureHostInitialized(user: User): Promise<void> {
  const hostId = user.uid;
  const hostRef = doc(db, 'publicHosts', hostId);
  let snap;
  try {
    snap = await getDoc(hostRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `publicHosts/${hostId}`);
  }
  if (snap.exists()) return;

  const displayName = user.displayName || user.email?.split('@')[0] || 'Host';
  const handle = displayName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || `host-${hostId.slice(0, 6)}`;
  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Los_Angeles';

  const batch = writeBatch(db);

  batch.set(hostRef, {
    hostUid: hostId,
    name: displayName.slice(0, 120),
    handle: handle.slice(0, 80),
    role: 'Calendar Host',
    avatarUrl: user.photoURL || '/src/assets/images/host_avatar_portrait_1796837482534.jpg',
    officePhotoUrl: '/src/assets/images/meeting_studio_room_1796837481350.jpg',
    defaultLocationAddress: '450 Mission St, Suite 400, San Francisco, CA 94105',
    hostTimezone: detectedTz,
    autoDetectTimezone: true,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'publicHosts', hostId, 'availability', 'rules'), {
    hostUid: hostId,
    weeklyHours: defaultWeeklyHours(),
    bufferBeforeMinutes: 10,
    bufferAfterMinutes: 10,
    minimumNoticeMinutes: 60,
    slotIncrementMinutes: 30,
    maxBookingsPerDay: 8,
    blockedDates: [],
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'publicHosts', hostId, 'private', 'settings'), {
    hostUid: hostId,
    email: user.email || '',
    phone: '',
    googleCalendarConnected: true,
    googleCalendarEmail: user.email || '',
    googleConflictCheck: true,
    googleAutoCreateMeet: true,
    outlookConnected: false,
    outlookEmail: '',
    outlookConflictCheck: false,
    outlookAutoCreateTeams: false,
    twoWaySyncEnabled: true,
    emailRemindersEnabled: true,
    smsRemindersEnabled: true,
    reminderOffsetsMinutes: [1440, 60, 15],
    emailSubjectTemplate: 'Reminder: {{purpose}} with {{hostName}} at {{startTime}}',
    smsTemplate:
      'LetzKnct: Reminder for "{{purpose}}" with {{hostName}} on {{date}} at {{startTime}} ({{timezone}}).',
    updatedAt: serverTimestamp(),
  });

  const starterTemplates = [
    {
      id: 'tpl_discovery_30',
      slug: 'discovery-30',
      title: 'Discovery & Alignment',
      description: 'Quick 30-minute video conversation to scope project goals and fit.',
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
      id: 'tpl_arch_45',
      slug: 'architecture-review-45',
      title: 'Technical Architecture Review',
      description: 'Deep-dive systems walkthrough with Teams or Meet conferencing.',
      durationMinutes: 45,
      mode: 'online',
      videoProvider: 'microsoft_teams',
      locationAddress: '',
      defaultPurpose: 'Systems Architecture Review',
      bufferBeforeMinutes: 15,
      bufferAfterMinutes: 15,
      isActive: true,
      colorHex: '#0F766E',
    },
    {
      id: 'tpl_studio_60',
      slug: 'studio-workshop-60',
      title: 'In-Person Strategy Session',
      description: 'On-site working session at our meeting studio.',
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
  ];

  for (const tpl of starterTemplates) {
    const { id, ...fields } = tpl;
    batch.set(doc(db, 'publicHosts', hostId, 'templates', id), {
      hostUid: hostId,
      ...fields,
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `publicHosts/${hostId}`);
  }
}

export async function loadWorkspaceFromFirestore(
  targetHostId: string
): Promise<FirestoreWorkspaceResult> {
  const currentUid = auth.currentUser?.uid || null;
  const isHostOwner = currentUid === targetHostId;

  let hostSnap;
  try {
    hostSnap = await getDoc(doc(db, 'publicHosts', targetHostId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `publicHosts/${targetHostId}`);
  }

  if (!hostSnap.exists()) {
    throw new Error('Host booking page not found in Firestore.');
  }
  const hData = hostSnap.data();

  let availSnap;
  try {
    availSnap = await getDoc(doc(db, 'publicHosts', targetHostId, 'availability', 'rules'));
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.GET,
      `publicHosts/${targetHostId}/availability/rules`
    );
  }
  const aData = availSnap.exists() ? availSnap.data() : null;

  let tplSnaps;
  try {
    tplSnaps = await getDocs(
      query(
        collection(db, 'publicHosts', targetHostId, 'templates'),
        where('hostUid', '==', targetHostId),
        limit(30)
      )
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `publicHosts/${targetHostId}/templates`);
  }

  const templates: MeetingTemplate[] = tplSnaps.docs.map((d) => {
    const t = d.data();
    return {
      id: d.id,
      slug: String(t.slug),
      title: String(t.title),
      description: String(t.description || ''),
      durationMinutes: Number(t.durationMinutes),
      mode: t.mode as MeetingMode,
      videoProvider: t.videoProvider,
      locationAddress: String(t.locationAddress || ''),
      defaultPurpose: String(t.defaultPurpose || ''),
      bufferBeforeMinutes:
        t.bufferBeforeMinutes !== undefined && t.bufferBeforeMinutes !== null
          ? Number(t.bufferBeforeMinutes)
          : null,
      bufferAfterMinutes:
        t.bufferAfterMinutes !== undefined && t.bufferAfterMinutes !== null
          ? Number(t.bufferAfterMinutes)
          : null,
      isActive: Boolean(t.isActive),
      colorHex: String(t.colorHex || '#2563EB'),
    };
  });

  let busySnaps;
  try {
    busySnaps = await getDocs(
      query(
        collection(db, 'publicHosts', targetHostId, 'busySlots'),
        where('hostUid', '==', targetHostId),
        limit(100)
      )
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `publicHosts/${targetHostId}/busySlots`);
  }

  const busyWindows: BusyWindow[] = busySnaps.docs.map((d) => {
    const b = d.data();
    return {
      startUtc: String(b.startUtc),
      endUtc: String(b.endUtc),
      bufferBeforeMinutes: Number(b.bufferBeforeMinutes),
      bufferAfterMinutes: Number(b.bufferAfterMinutes),
      status: String(b.status),
    };
  });

  let privateData: Record<string, unknown> | null = null;
  let appointments: Appointment[] = [];
  let reminders: ReminderLog[] = [];

  if (isHostOwner) {
    try {
      const privSnap = await getDoc(
        doc(db, 'publicHosts', targetHostId, 'private', 'settings')
      );
      if (privSnap.exists()) {
        privateData = privSnap.data();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `publicHosts/${targetHostId}/private/settings`);
    }

    try {
      const apptSnaps = await getDocs(
        query(
          collection(db, 'publicHosts', targetHostId, 'appointments'),
          where('hostUid', '==', targetHostId),
          limit(50)
        )
      );
      appointments = apptSnaps.docs.map((d) => {
        const a = d.data();
        const createdIso =
          a.createdAt && typeof a.createdAt.toDate === 'function'
            ? a.createdAt.toDate().toISOString()
            : new Date().toISOString();
        return {
          id: d.id,
          templateId: String(a.templateId),
          templateTitle: String(a.templateTitle),
          hostName: String(a.hostName),
          attendeeName: String(a.attendeeName),
          attendeeEmail: String(a.attendeeEmail || ''),
          attendeePhone: String(a.attendeePhone || ''),
          purpose: String(a.purpose),
          notes: String(a.notes || ''),
          mode: a.mode as MeetingMode,
          locationOrLink: String(a.locationOrLink),
          startUtc: String(a.startUtc),
          endUtc: String(a.endUtc),
          attendeeTimezone: String(a.attendeeTimezone),
          hostTimezone: String(a.hostTimezone),
          bufferBeforeMinutes: Number(a.bufferBeforeMinutes),
          bufferAfterMinutes: Number(a.bufferAfterMinutes),
          status: a.status,
          syncedCalendars: (a.syncedCalendars || []) as CalendarProvider[],
          createdAtUtc: createdIso,
        };
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.LIST,
        `publicHosts/${targetHostId}/appointments`
      );
    }

    try {
      const remSnaps = await getDocs(
        query(
          collection(db, 'publicHosts', targetHostId, 'reminders'),
          where('hostUid', '==', targetHostId),
          limit(50)
        )
      );
      reminders = remSnaps.docs.map((d) => {
        const r = d.data();
        return {
          id: d.id,
          appointmentId: String(r.appointmentId),
          attendeeName: String(r.attendeeName),
          channel: r.channel,
          recipient: String(r.recipient),
          offsetMinutes: Number(r.offsetMinutes),
          scheduledForUtc: String(r.scheduledForUtc),
          sentAtUtc: r.sentAtUtc ? String(r.sentAtUtc) : null,
          status: r.status,
          messagePreview: String(r.messagePreview),
        };
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, `publicHosts/${targetHostId}/reminders`);
    }
  }

  const host: HostProfile = {
    id: targetHostId,
    name: String(hData.name),
    handle: String(hData.handle),
    role: String(hData.role || 'Host'),
    email: String(privateData?.email || ''),
    phone: String(privateData?.phone || ''),
    avatarUrl: String(
      hData.avatarUrl || '/src/assets/images/host_avatar_portrait_1796837482534.jpg'
    ),
    officePhotoUrl: String(
      hData.officePhotoUrl || '/src/assets/images/meeting_studio_room_1796837481350.jpg'
    ),
    defaultLocationAddress: String(hData.defaultLocationAddress || ''),
    hostTimezone: String(hData.hostTimezone || 'America/Los_Angeles'),
    autoDetectTimezone: Boolean(hData.autoDetectTimezone),
  };

  const availability: AvailabilitySettings = aData
    ? {
        weeklyHours: aData.weeklyHours,
        bufferBeforeMinutes: Number(aData.bufferBeforeMinutes),
        bufferAfterMinutes: Number(aData.bufferAfterMinutes),
        minimumNoticeMinutes: Number(aData.minimumNoticeMinutes),
        slotIncrementMinutes: Number(aData.slotIncrementMinutes),
        maxBookingsPerDay: Number(aData.maxBookingsPerDay),
        blockedDates: aData.blockedDates || [],
      }
    : {
        weeklyHours: defaultWeeklyHours(),
        bufferBeforeMinutes: 10,
        bufferAfterMinutes: 10,
        minimumNoticeMinutes: 60,
        slotIncrementMinutes: 30,
        maxBookingsPerDay: 8,
        blockedDates: [],
      };

  const calendarSync: CalendarSyncSettings = {
    googleCalendarConnected: Boolean(privateData?.googleCalendarConnected),
    googleCalendarEmail: String(privateData?.googleCalendarEmail || ''),
    googleConflictCheck: Boolean(privateData?.googleConflictCheck),
    googleAutoCreateMeet: Boolean(privateData?.googleAutoCreateMeet),
    outlookConnected: Boolean(privateData?.outlookConnected),
    outlookEmail: String(privateData?.outlookEmail || ''),
    outlookConflictCheck: Boolean(privateData?.outlookConflictCheck),
    outlookAutoCreateTeams: Boolean(privateData?.outlookAutoCreateTeams),
    twoWaySyncEnabled: Boolean(privateData?.twoWaySyncEnabled ?? true),
    lastSyncedAt: new Date().toISOString(),
  };

  const reminderSettings: ReminderSettings = {
    emailEnabled: Boolean(privateData?.emailRemindersEnabled ?? true),
    smsEnabled: Boolean(privateData?.smsRemindersEnabled ?? true),
    offsetsMinutes: (privateData?.reminderOffsetsMinutes as number[]) || [1440, 60, 15],
    emailSubjectTemplate: String(
      privateData?.emailSubjectTemplate ||
        'Reminder: {{purpose}} with {{hostName}} at {{startTime}}'
    ),
    smsTemplate: String(
      privateData?.smsTemplate ||
        'LetzKnct: Reminder for "{{purpose}}" with {{hostName}} on {{date}} at {{startTime}} ({{timezone}}).'
    ),
  };

  return {
    workspace: {
      host,
      availability,
      templates,
      calendarSync,
      reminderSettings,
      appointments,
      reminders,
    },
    busyWindows,
    isHostOwner,
  };
}

export async function bookAppointmentInFirestore(
  hostId: string,
  host: HostProfile,
  template: MeetingTemplate,
  availability: AvailabilitySettings,
  reminderSettings: ReminderSettings,
  input: {
    startUtc: string;
    endUtc: string;
    attendeeName: string;
    attendeeEmail: string;
    attendeePhone: string;
    purpose: string;
    notes: string;
    attendeeTimezone: string;
    modeOverride: MeetingMode;
    customLocationAddress: string;
  }
): Promise<Appointment> {
  const apptId = `appt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const bufferBefore = template.bufferBeforeMinutes ?? availability.bufferBeforeMinutes;
  const bufferAfter = template.bufferAfterMinutes ?? availability.bufferAfterMinutes;

  let locationOrLink = '';
  if (input.modeOverride === 'in_person') {
    locationOrLink =
      input.customLocationAddress.trim() ||
      template.locationAddress ||
      host.defaultLocationAddress ||
      'In-Person Location';
  } else if (input.modeOverride === 'phone') {
    locationOrLink = input.attendeePhone.trim() || host.phone || 'Phone Call';
  } else {
    const code =
      Math.random().toString(36).slice(2, 5) + '-' + Math.random().toString(36).slice(2, 6);
    if (template.videoProvider === 'microsoft_teams') {
      locationOrLink = `https://teams.microsoft.com/l/meetup-join/letzknct-${code}`;
    } else if (template.videoProvider === 'zoom') {
      locationOrLink = `https://zoom.us/j/${Math.floor(100000000 + Math.random() * 899999999)}`;
    } else {
      locationOrLink = `https://meet.google.com/lkc-${code}`;
    }
  }

  const appt: Appointment = {
    id: apptId,
    templateId: template.id,
    templateTitle: template.title,
    hostName: host.name,
    attendeeName: input.attendeeName.trim(),
    attendeeEmail: input.attendeeEmail.trim(),
    attendeePhone: input.attendeePhone.trim(),
    purpose: input.purpose.trim(),
    notes: input.notes.trim(),
    mode: input.modeOverride,
    locationOrLink,
    startUtc: input.startUtc,
    endUtc: input.endUtc,
    attendeeTimezone: input.attendeeTimezone,
    hostTimezone: host.hostTimezone,
    bufferBeforeMinutes: bufferBefore,
    bufferAfterMinutes: bufferAfter,
    status: 'confirmed',
    syncedCalendars: [],
    createdAtUtc: new Date().toISOString(),
  };

  const batch = writeBatch(db);
  const apptDocData: Record<string, unknown> = {
    hostUid: hostId,
    templateId: appt.templateId,
    templateTitle: appt.templateTitle.slice(0, 160),
    hostName: appt.hostName.slice(0, 120),
    attendeeName: appt.attendeeName.slice(0, 120),
    attendeeEmail: appt.attendeeEmail.slice(0, 200),
    attendeePhone: appt.attendeePhone.slice(0, 40),
    purpose: appt.purpose.slice(0, 240),
    notes: appt.notes.slice(0, 2000),
    mode: appt.mode,
    locationOrLink: appt.locationOrLink.slice(0, 360),
    startUtc: appt.startUtc,
    endUtc: appt.endUtc,
    attendeeTimezone: appt.attendeeTimezone,
    hostTimezone: appt.hostTimezone,
    bufferBeforeMinutes: appt.bufferBeforeMinutes,
    bufferAfterMinutes: appt.bufferAfterMinutes,
    status: 'confirmed',
    syncedCalendars: [],
    createdAt: serverTimestamp(),
  };

  if (auth.currentUser?.uid) {
    apptDocData.bookerUid = auth.currentUser.uid;
  }

  batch.set(doc(db, 'publicHosts', hostId, 'appointments', apptId), apptDocData);
  batch.set(doc(db, 'publicHosts', hostId, 'busySlots', apptId), {
    hostUid: hostId,
    appointmentId: apptId,
    startUtc: appt.startUtc,
    endUtc: appt.endUtc,
    bufferBeforeMinutes: appt.bufferBeforeMinutes,
    bufferAfterMinutes: appt.bufferAfterMinutes,
    status: 'confirmed',
  });

  const reminders = buildClientRemindersForAppointment(reminderSettings, appt);
  for (const rem of reminders) {
    batch.set(doc(db, 'publicHosts', hostId, 'reminders', rem.id), {
      hostUid: hostId,
      appointmentId: apptId,
      attendeeName: rem.attendeeName.slice(0, 120),
      channel: rem.channel,
      recipient: rem.recipient.slice(0, 200),
      offsetMinutes: rem.offsetMinutes,
      scheduledForUtc: rem.scheduledForUtc,
      sentAtUtc: null,
      status: 'scheduled',
      messagePreview: rem.messagePreview.slice(0, 500),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `publicHosts/${hostId}/appointments/${apptId}`
    );
  }

  return appt;
}

export async function saveAvailabilityInFirestore(
  hostId: string,
  availability: AvailabilitySettings,
  hostUpdates: {
    name: string;
    handle: string;
    role: string;
    avatarUrl: string;
    officePhotoUrl: string;
    hostTimezone: string;
    autoDetectTimezone: boolean;
    defaultLocationAddress: string;
  }
): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, 'publicHosts', hostId, 'availability', 'rules'), {
    hostUid: hostId,
    weeklyHours: availability.weeklyHours,
    bufferBeforeMinutes: availability.bufferBeforeMinutes,
    bufferAfterMinutes: availability.bufferAfterMinutes,
    minimumNoticeMinutes: availability.minimumNoticeMinutes,
    slotIncrementMinutes: availability.slotIncrementMinutes,
    maxBookingsPerDay: availability.maxBookingsPerDay,
    blockedDates: availability.blockedDates.slice(0, 60),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'publicHosts', hostId), {
    hostUid: hostId,
    name: hostUpdates.name.slice(0, 120),
    handle: hostUpdates.handle.slice(0, 80),
    role: hostUpdates.role.slice(0, 120),
    avatarUrl: hostUpdates.avatarUrl.slice(0, 500),
    officePhotoUrl: hostUpdates.officePhotoUrl.slice(0, 500),
    defaultLocationAddress: hostUpdates.defaultLocationAddress.slice(0, 240),
    hostTimezone: hostUpdates.hostTimezone,
    autoDetectTimezone: hostUpdates.autoDetectTimezone,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `publicHosts/${hostId}/availability/rules`);
  }
}

export async function createTemplateInFirestore(
  hostId: string,
  tpl: Omit<MeetingTemplate, 'id'>
): Promise<void> {
  const tplId = `tpl_${Date.now()}`;
  try {
    await setDoc(doc(db, 'publicHosts', hostId, 'templates', tplId), {
      hostUid: hostId,
      slug: tpl.slug.slice(0, 100),
      title: tpl.title.slice(0, 140),
      description: tpl.description.slice(0, 500),
      durationMinutes: tpl.durationMinutes,
      mode: tpl.mode,
      videoProvider: tpl.videoProvider,
      locationAddress: tpl.locationAddress.slice(0, 240),
      defaultPurpose: tpl.defaultPurpose.slice(0, 200),
      bufferBeforeMinutes: tpl.bufferBeforeMinutes,
      bufferAfterMinutes: tpl.bufferAfterMinutes,
      isActive: tpl.isActive,
      colorHex: tpl.colorHex.slice(0, 16),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `publicHosts/${hostId}/templates/${tplId}`
    );
  }
}

export async function updateTemplateInFirestore(
  hostId: string,
  tpl: MeetingTemplate
): Promise<void> {
  try {
    await setDoc(doc(db, 'publicHosts', hostId, 'templates', tpl.id), {
      hostUid: hostId,
      slug: tpl.slug.slice(0, 100),
      title: tpl.title.slice(0, 140),
      description: tpl.description.slice(0, 500),
      durationMinutes: tpl.durationMinutes,
      mode: tpl.mode,
      videoProvider: tpl.videoProvider,
      locationAddress: tpl.locationAddress.slice(0, 240),
      defaultPurpose: tpl.defaultPurpose.slice(0, 200),
      bufferBeforeMinutes: tpl.bufferBeforeMinutes,
      bufferAfterMinutes: tpl.bufferAfterMinutes,
      isActive: tpl.isActive,
      colorHex: tpl.colorHex.slice(0, 16),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `publicHosts/${hostId}/templates/${tpl.id}`
    );
  }
}

export async function deleteTemplateInFirestore(
  hostId: string,
  templateId: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'publicHosts', hostId, 'templates', templateId));
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `publicHosts/${hostId}/templates/${templateId}`
    );
  }
}

export async function cancelAppointmentInFirestore(
  hostId: string,
  appointmentId: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'publicHosts', hostId, 'appointments', appointmentId), {
    status: 'cancelled',
  });
  batch.update(doc(db, 'publicHosts', hostId, 'busySlots', appointmentId), {
    status: 'cancelled',
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `publicHosts/${hostId}/appointments/${appointmentId}`
    );
  }
}

export async function recordAppointmentSyncInFirestore(
  hostId: string,
  appointment: Appointment,
  provider: CalendarProvider
): Promise<void> {
  if (appointment.syncedCalendars.includes(provider)) return;
  const next = [...appointment.syncedCalendars, provider];
  try {
    await updateDoc(doc(db, 'publicHosts', hostId, 'appointments', appointment.id), {
      syncedCalendars: next,
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `publicHosts/${hostId}/appointments/${appointment.id}`
    );
  }
}

export async function savePrivateSettingsInFirestore(
  hostId: string,
  host: HostProfile,
  calendarSync: CalendarSyncSettings,
  reminderSettings: ReminderSettings
): Promise<void> {
  try {
    await setDoc(doc(db, 'publicHosts', hostId, 'private', 'settings'), {
      hostUid: hostId,
      email: host.email.slice(0, 200),
      phone: host.phone.slice(0, 40),
      googleCalendarConnected: calendarSync.googleCalendarConnected,
      googleCalendarEmail: calendarSync.googleCalendarEmail.slice(0, 200),
      googleConflictCheck: calendarSync.googleConflictCheck,
      googleAutoCreateMeet: calendarSync.googleAutoCreateMeet,
      outlookConnected: calendarSync.outlookConnected,
      outlookEmail: calendarSync.outlookEmail.slice(0, 200),
      outlookConflictCheck: calendarSync.outlookConflictCheck,
      outlookAutoCreateTeams: calendarSync.outlookAutoCreateTeams,
      twoWaySyncEnabled: calendarSync.twoWaySyncEnabled,
      emailRemindersEnabled: reminderSettings.emailEnabled,
      smsRemindersEnabled: reminderSettings.smsEnabled,
      reminderOffsetsMinutes: reminderSettings.offsetsMinutes.slice(0, 6),
      emailSubjectTemplate: reminderSettings.emailSubjectTemplate.slice(0, 240),
      smsTemplate: reminderSettings.smsTemplate.slice(0, 320),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `publicHosts/${hostId}/private/settings`
    );
  }
}

export async function dispatchReminderInFirestore(
  hostId: string,
  reminderId: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'publicHosts', hostId, 'reminders', reminderId), {
      status: 'sent',
      sentAtUtc: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `publicHosts/${hostId}/reminders/${reminderId}`
    );
  }
}
