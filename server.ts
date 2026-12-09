import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import type {
  Appointment,
  AvailabilitySettings,
  CalendarProvider,
  CalendarSyncSettings,
  HostProfile,
  MeetingTemplate,
  ReminderSettings,
} from './src/types.ts';
import { buildCalendarFeedIcs, buildSingleAppointmentIcs } from './server/ics.ts';
import {
  buildRemindersForAppointment,
  computeAvailableSlots,
  loadWorkspace,
  saveWorkspace,
} from './server/store.ts';
import { getDateStrInZone } from './server/timezones.ts';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '2mb' }));

  // Full workspace bootstrap
  app.get('/api/workspace', (_req, res) => {
    const state = loadWorkspace();
    res.json(state);
  });

  // Update host profile & timezone config
  app.put('/api/host', (req, res) => {
    const state = loadWorkspace();
    const updates = req.body as Partial<HostProfile>;
    state.host = {
      ...state.host,
      ...updates,
      id: state.host.id,
    };
    saveWorkspace(state);
    res.json(state.host);
  });

  // Update availability hours & buffer settings
  app.put('/api/availability', (req, res) => {
    const state = loadWorkspace();
    const updates = req.body as Partial<AvailabilitySettings>;
    state.availability = {
      ...state.availability,
      ...updates,
    };
    saveWorkspace(state);
    res.json(state.availability);
  });

  // Compute available time slots for a given date, template, and visitor timezone
  app.get('/api/slots', (req, res) => {
    const state = loadWorkspace();
    const dateStr = String(req.query.date || '');
    const templateSlugOrId = String(req.query.template || '');
    const visitorTimezone = String(req.query.tz || state.host.hostTimezone);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      res.status(400).json({ error: 'Invalid date format. Expected YYYY-MM-DD.' });
      return;
    }

    const template =
      state.templates.find(
        (t) => t.slug === templateSlugOrId || t.id === templateSlugOrId
      ) || state.templates.find((t) => t.isActive);

    if (!template) {
      res.status(404).json({ error: 'Meeting template not found.' });
      return;
    }

    const slots = computeAvailableSlots(state, dateStr, template, visitorTimezone);
    res.json({
      date: dateStr,
      templateId: template.id,
      hostTimezone: state.host.hostTimezone,
      visitorTimezone,
      slots,
    });
  });

  // Templates CRUD
  app.post('/api/templates', (req, res) => {
    const state = loadWorkspace();
    const body = req.body as Partial<MeetingTemplate>;
    if (!body.title || !body.durationMinutes) {
      res.status(400).json({ error: 'Title and duration are required.' });
      return;
    }

    const rawSlug = (body.slug || body.title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const uniqueSlug = state.templates.some((t) => t.slug === rawSlug)
      ? `${rawSlug}-${Date.now().toString().slice(-4)}`
      : rawSlug || `meeting-${Date.now().toString().slice(-4)}`;

    const created: MeetingTemplate = {
      id: `tpl-${Date.now()}`,
      slug: uniqueSlug,
      title: body.title.trim(),
      description: (body.description || '').trim(),
      durationMinutes: Number(body.durationMinutes),
      mode: body.mode || 'online',
      videoProvider: body.videoProvider || 'google_meet',
      locationAddress: (body.locationAddress || '').trim(),
      defaultPurpose: (body.defaultPurpose || body.title).trim(),
      bufferBeforeMinutes:
        body.bufferBeforeMinutes !== undefined ? body.bufferBeforeMinutes : null,
      bufferAfterMinutes:
        body.bufferAfterMinutes !== undefined ? body.bufferAfterMinutes : null,
      isActive: body.isActive !== undefined ? body.isActive : true,
      colorHex: body.colorHex || '#2563EB',
    };

    state.templates.push(created);
    saveWorkspace(state);
    res.status(201).json(created);
  });

  app.put('/api/templates/:id', (req, res) => {
    const state = loadWorkspace();
    const idx = state.templates.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }
    state.templates[idx] = {
      ...state.templates[idx],
      ...(req.body as Partial<MeetingTemplate>),
      id: state.templates[idx].id,
    };
    saveWorkspace(state);
    res.json(state.templates[idx]);
  });

  app.delete('/api/templates/:id', (req, res) => {
    const state = loadWorkspace();
    if (state.templates.length <= 1) {
      res.status(400).json({ error: 'At least one meeting template must remain active.' });
      return;
    }
    state.templates = state.templates.filter((t) => t.id !== req.params.id);
    saveWorkspace(state);
    res.json({ deleted: true });
  });

  // Schedule a new appointment
  app.post('/api/appointments', (req, res) => {
    const state = loadWorkspace();
    const body = req.body as {
      templateId?: string;
      startUtc?: string;
      attendeeName?: string;
      attendeeEmail?: string;
      attendeePhone?: string;
      purpose?: string;
      notes?: string;
      attendeeTimezone?: string;
      customLocationAddress?: string;
      modeOverride?: 'online' | 'in_person' | 'phone';
    };

    const template = state.templates.find(
      (t) => t.id === body.templateId || t.slug === body.templateId
    );
    if (!template) {
      res.status(404).json({ error: 'Selected meeting template not found.' });
      return;
    }

    const email = (body.attendeeEmail || '').trim();
    const phone = (body.attendeePhone || '').trim();
    if (!email && !phone) {
      res.status(400).json({ error: 'Please provide an email address or phone number.' });
      return;
    }

    if (!body.attendeeName?.trim()) {
      res.status(400).json({ error: 'Attendee name is required.' });
      return;
    }

    if (!body.startUtc) {
      res.status(400).json({ error: 'Please select an available time slot.' });
      return;
    }

    const startDate = new Date(body.startUtc);
    if (Number.isNaN(startDate.getTime())) {
      res.status(400).json({ error: 'Invalid time slot timestamp.' });
      return;
    }

    const visitorTz = body.attendeeTimezone || state.host.hostTimezone;
    const hostDateStr = getDateStrInZone(startDate, state.host.hostTimezone);
    const validSlots = computeAvailableSlots(state, hostDateStr, template, visitorTz);
    const matchingSlot = validSlots.find(
      (s) => Math.abs(new Date(s.startUtc).getTime() - startDate.getTime()) < 1000
    );

    if (!matchingSlot) {
      res.status(409).json({
        error: 'This time slot is no longer available due to a booking conflict or buffer rule.',
      });
      return;
    }

    const mode = body.modeOverride || template.mode;
    const bufferBefore =
      template.bufferBeforeMinutes ?? state.availability.bufferBeforeMinutes;
    const bufferAfter =
      template.bufferAfterMinutes ?? state.availability.bufferAfterMinutes;

    let locationOrLink = '';
    if (mode === 'in_person') {
      locationOrLink =
        body.customLocationAddress?.trim() ||
        template.locationAddress ||
        state.host.defaultLocationAddress;
    } else if (mode === 'phone') {
      locationOrLink = phone || state.host.phone;
    } else {
      const code = Math.random().toString(36).slice(2, 5) + '-' + Math.random().toString(36).slice(2, 6);
      if (template.videoProvider === 'microsoft_teams') {
        locationOrLink = `https://teams.microsoft.com/l/meetup-join/letzknct-${code}`;
      } else if (template.videoProvider === 'zoom') {
        locationOrLink = `https://zoom.us/j/${Math.floor(100000000 + Math.random() * 899999999)}`;
      } else {
        locationOrLink = `https://meet.google.com/lkc-${code}`;
      }
    }

    const syncedCalendars: CalendarProvider[] = [];
    if (state.calendarSync.googleCalendarConnected && state.calendarSync.twoWaySyncEnabled) {
      syncedCalendars.push('google');
    }
    if (state.calendarSync.outlookConnected && state.calendarSync.twoWaySyncEnabled) {
      syncedCalendars.push('outlook');
    }

    const appointment: Appointment = {
      id: `appt-${Date.now()}`,
      templateId: template.id,
      templateTitle: template.title,
      hostName: state.host.name,
      attendeeName: body.attendeeName.trim(),
      attendeeEmail: email,
      attendeePhone: phone,
      purpose: (body.purpose || template.defaultPurpose || template.title).trim(),
      notes: (body.notes || '').trim(),
      mode,
      locationOrLink,
      startUtc: matchingSlot.startUtc,
      endUtc: matchingSlot.endUtc,
      attendeeTimezone: visitorTz,
      hostTimezone: state.host.hostTimezone,
      bufferBeforeMinutes: bufferBefore,
      bufferAfterMinutes: bufferAfter,
      status: 'confirmed',
      syncedCalendars,
      createdAtUtc: new Date().toISOString(),
    };

    state.appointments.unshift(appointment);
    const newReminders = buildRemindersForAppointment(state, appointment);
    state.reminders = [...newReminders, ...state.reminders];
    state.calendarSync.lastSyncedAt = new Date().toISOString();
    saveWorkspace(state);

    res.status(201).json({
      appointment,
      reminders: newReminders,
    });
  });

  // Cancel or update appointment status
  app.patch('/api/appointments/:id', (req, res) => {
    const state = loadWorkspace();
    const appt = state.appointments.find((a) => a.id === req.params.id);
    if (!appt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const { status, purpose, notes } = req.body as Partial<Appointment>;
    if (status) appt.status = status;
    if (purpose !== undefined) appt.purpose = purpose;
    if (notes !== undefined) appt.notes = notes;
    saveWorkspace(state);
    res.json(appt);
  });

  // Calendar sync settings
  app.put('/api/calendar-sync', (req, res) => {
    const state = loadWorkspace();
    state.calendarSync = {
      ...state.calendarSync,
      ...(req.body as Partial<CalendarSyncSettings>),
      lastSyncedAt: new Date().toISOString(),
    };
    saveWorkspace(state);
    res.json(state.calendarSync);
  });

  // Sync a specific appointment to Google or Outlook
  app.post('/api/appointments/:id/sync', (req, res) => {
    const state = loadWorkspace();
    const appt = state.appointments.find((a) => a.id === req.params.id);
    if (!appt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    const provider = (req.body as { provider?: CalendarProvider }).provider;
    if (provider && !appt.syncedCalendars.includes(provider)) {
      appt.syncedCalendars.push(provider);
    }
    state.calendarSync.lastSyncedAt = new Date().toISOString();
    saveWorkspace(state);
    res.json(appt);
  });

  // Reminder settings & manual dispatch
  app.put('/api/reminders/settings', (req, res) => {
    const state = loadWorkspace();
    state.reminderSettings = {
      ...state.reminderSettings,
      ...(req.body as Partial<ReminderSettings>),
    };
    saveWorkspace(state);
    res.json(state.reminderSettings);
  });

  app.post('/api/reminders/:id/dispatch', (req, res) => {
    const state = loadWorkspace();
    const log = state.reminders.find((r) => r.id === req.params.id);
    if (!log) {
      res.status(404).json({ error: 'Reminder record not found.' });
      return;
    }
    log.status = 'sent';
    log.sentAtUtc = new Date().toISOString();
    saveWorkspace(state);
    res.json(log);
  });

  // ICS Downloads & Live Feed
  app.get('/api/appointments/:id/ics', (req, res) => {
    const state = loadWorkspace();
    const appt = state.appointments.find((a) => a.id === req.params.id);
    if (!appt) {
      res.status(404).send('Appointment not found');
      return;
    }
    const ics = buildSingleAppointmentIcs(appt, state.host.email);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="letzknct-${appt.id}.ics"`);
    res.send(ics);
  });

  app.get('/api/calendar/feed.ics', (_req, res) => {
    const state = loadWorkspace();
    const ics = buildCalendarFeedIcs(state.appointments, state.host.name, state.host.email);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline; filename="letzknct-feed.ics"');
    res.send(ics);
  });

  // Expose .NET 8 Microservice Repository manifest for inspection inside Architecture view
  app.get('/api/architecture/files', (_req, res) => {
    const dotnetRoot = path.resolve(process.cwd(), 'dotnet-microservices');
    const files: Array<{ path: string; language: string; content: string }> = [];

    function walk(dir: string) {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else {
          const rel = path.relative(dotnetRoot, full).replace(/\\/g, '/');
          const ext = path.extname(entry.name).toLowerCase();
          const language =
            ext === '.cs'
              ? 'csharp'
              : ext === '.proto'
                ? 'protobuf'
                : ext === '.yml' || ext === '.yaml'
                  ? 'yaml'
                  : ext === '.json'
                    ? 'json'
                    : 'text';
          files.push({
            path: rel,
            language,
            content: fs.readFileSync(full, 'utf8'),
          });
        }
      }
    }

    walk(dotnetRoot);
    res.json({ files });
  });

  // Vite dev middleware vs static production build
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LetzKnct server running on http://localhost:${PORT}`);
  });
}

startServer();
