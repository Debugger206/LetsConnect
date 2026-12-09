import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  Phone,
  Video,
} from 'lucide-react';
import type {
  Appointment,
  MeetingMode,
  MeetingTemplate,
  SlotItem,
  WorkspaceState,
} from '../types';
import {
  buildGoogleCalendarUrl,
  buildOutlookCalendarUrl,
  buildShareableBookingLink,
  detectBrowserTimezone,
  downloadCalendarFeedIcs,
  downloadSingleAppointmentIcs,
  formatFriendlyDate,
  formatFriendlyTime,
  getTimezoneOffsetLabel,
  INTERNATIONAL_TIMEZONES,
} from '../utils/calendarLinks';
import { computeSlotsFromState, type BusyWindow } from '../utils/slotEngine';
import { bookAppointmentInFirestore } from '../services/firestoreWorkspace';

interface BookingViewProps {
  workspace: WorkspaceState;
  initialTemplateSlug?: string | null;
  firestoreHostId: string | null;
  busyWindows: BusyWindow[];
  onAppointmentCreated: () => Promise<void>;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(year: number, monthZeroBased: number, day: number): string {
  return `${year}-${pad2(monthZeroBased + 1)}-${pad2(day)}`;
}

export const BookingView: React.FC<BookingViewProps> = ({
  workspace,
  initialTemplateSlug,
  firestoreHostId,
  busyWindows,
  onAppointmentCreated,
}) => {
  const activeTemplates = useMemo(
    () => workspace.templates.filter((t) => t.isActive),
    [workspace.templates]
  );

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(() => {
    if (initialTemplateSlug) {
      const match = workspace.templates.find(
        (t) => t.slug === initialTemplateSlug || t.id === initialTemplateSlug
      );
      if (match) return match.id;
    }
    return activeTemplates[0]?.id || workspace.templates[0]?.id || '';
  });

  useEffect(() => {
    if (initialTemplateSlug) {
      const match = workspace.templates.find(
        (t) => t.slug === initialTemplateSlug || t.id === initialTemplateSlug
      );
      if (match) {
        setSelectedTemplateId(match.id);
      }
    }
  }, [initialTemplateSlug, workspace.templates]);

  const selectedTemplate: MeetingTemplate | undefined = useMemo(
    () =>
      workspace.templates.find((t) => t.id === selectedTemplateId) ||
      activeTemplates[0] ||
      workspace.templates[0],
    [workspace.templates, selectedTemplateId, activeTemplates]
  );

  const detectedTz = useMemo(() => detectBrowserTimezone(), []);
  const [visitorTimezone, setVisitorTimezone] = useState<string>(() =>
    workspace.host.autoDetectTimezone ? detectedTz : workspace.host.hostTimezone
  );

  const timezoneOptions = useMemo(() => {
    const exists = INTERNATIONAL_TIMEZONES.some((t) => t.id === visitorTimezone);
    if (exists) return INTERNATIONAL_TIMEZONES;
    return [
      { id: visitorTimezone, label: `${visitorTimezone} (Detected)` },
      ...INTERNATIONAL_TIMEZONES,
    ];
  }, [visitorTimezone]);

  const now = new Date();
  const [viewYear, setViewYear] = useState<number>(now.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(now.getMonth());
  const [selectedDateStr, setSelectedDateStr] = useState<string>(() => {
    const tomorrow = new Date(Date.now() + 86_400_000);
    return toIsoDate(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate());
  });

  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);
  const [selectedSlot, setSelectedSlot] = useState<SlotItem | null>(null);

  // Form fields
  const [attendeeName, setAttendeeName] = useState<string>('');
  const [attendeeEmail, setAttendeeEmail] = useState<string>('');
  const [attendeePhone, setAttendeePhone] = useState<string>('');
  const [modeOverride, setModeOverride] = useState<MeetingMode>('online');
  const [customAddress, setCustomAddress] = useState<string>('');
  const [purpose, setPurpose] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmedAppointment, setConfirmedAppointment] = useState<Appointment | null>(null);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [avatarFailed, setAvatarFailed] = useState<boolean>(false);
  const [studioFailed, setStudioFailed] = useState<boolean>(false);

  useEffect(() => {
    if (selectedTemplate) {
      setModeOverride(selectedTemplate.mode);
      setCustomAddress(
        selectedTemplate.locationAddress || workspace.host.defaultLocationAddress
      );
      setPurpose(selectedTemplate.defaultPurpose || selectedTemplate.title);
      setSelectedSlot(null);
      setConfirmedAppointment(null);
    }
  }, [selectedTemplate?.id]);

  useEffect(() => {
    if (!selectedTemplate || !selectedDateStr) return;

    if (firestoreHostId) {
      setLoadingSlots(true);
      setSelectedSlot(null);
      const computed = computeSlotsFromState(
        workspace.host,
        workspace.availability,
        busyWindows,
        selectedDateStr,
        selectedTemplate,
        visitorTimezone
      );
      setSlots(computed);
      setLoadingSlots(false);
      return;
    }

    let cancelled = false;
    setLoadingSlots(true);
    setSelectedSlot(null);

    const params = new URLSearchParams({
      date: selectedDateStr,
      template: selectedTemplate.id,
      tz: visitorTimezone,
    });

    fetch(`/api/slots?${params.toString()}`)
      .then((res) => res.json())
      .then((data: { slots?: SlotItem[] }) => {
        if (!cancelled) {
          setSlots(data.slots || []);
        }
      })
      .catch(() => {
        if (!cancelled) setSlots([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    selectedDateStr,
    selectedTemplate?.id,
    visitorTimezone,
    firestoreHostId,
    busyWindows,
    workspace.appointments.length,
    workspace.availability,
  ]);

  const calendarDays = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const totalDays = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null; dateStr: string | null; isAvailableDay: boolean; isPast: boolean }> = [];

    for (let i = 0; i < firstDay; i++) {
      cells.push({ day: null, dateStr: null, isAvailableDay: false, isPast: true });
    }

    const todayStr = toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());

    for (let d = 1; d <= totalDays; d++) {
      const dateStr = toIsoDate(viewYear, viewMonth, d);
      const dow = new Date(viewYear, viewMonth, d).getDay();
      const rule = workspace.availability.weeklyHours.find((w) => w.dayOfWeek === dow);
      const isBlocked = workspace.availability.blockedDates.includes(dateStr);
      const isPast = dateStr < todayStr;
      cells.push({
        day: d,
        dateStr,
        isAvailableDay: Boolean(rule?.enabled) && !isBlocked && !isPast,
        isPast,
      });
    }
    return cells;
  }, [viewYear, viewMonth, workspace.availability]);

  const monthTitle = useMemo(
    () =>
      new Intl.DateTimeFormat('en-US', {
        month: 'long',
        year: 'numeric',
      }).format(new Date(viewYear, viewMonth, 1)),
    [viewYear, viewMonth]
  );

  const shareUrl = selectedTemplate
    ? buildShareableBookingLink(selectedTemplate.slug, firestoreHostId)
    : buildShareableBookingLink(workspace.host.handle, firestoreHostId);

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(false);
    }
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedTemplate || !selectedSlot) {
      setFormError('Select an available date and time slot first.');
      return;
    }
    if (!attendeeName.trim()) {
      setFormError('Please enter your full name.');
      return;
    }
    if (!attendeeEmail.trim() && !attendeePhone.trim()) {
      setFormError('Enter an email address or phone number so we can send confirmations and reminders.');
      return;
    }
    if (modeOverride === 'in_person' && !customAddress.trim()) {
      setFormError('Please enter a meeting address for this in-person session.');
      return;
    }
    if (!purpose.trim()) {
      setFormError('Please enter the purpose of the meeting.');
      return;
    }

    setSubmitting(true);
    try {
      if (firestoreHostId) {
        const created = await bookAppointmentInFirestore(
          firestoreHostId,
          workspace.host,
          selectedTemplate,
          workspace.availability,
          workspace.reminderSettings,
          {
            startUtc: selectedSlot.startUtc,
            endUtc: selectedSlot.endUtc,
            attendeeName: attendeeName.trim(),
            attendeeEmail: attendeeEmail.trim(),
            attendeePhone: attendeePhone.trim(),
            purpose: purpose.trim(),
            notes: notes.trim(),
            attendeeTimezone: visitorTimezone,
            modeOverride,
            customLocationAddress: customAddress.trim(),
          }
        );
        setConfirmedAppointment(created);
        setAttendeeName('');
        setAttendeeEmail('');
        setAttendeePhone('');
        setNotes('');
        await onAppointmentCreated();
        return;
      }

      const res = await fetch('/api/appointments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          templateId: selectedTemplate.id,
          startUtc: selectedSlot.startUtc,
          attendeeName: attendeeName.trim(),
          attendeeEmail: attendeeEmail.trim(),
          attendeePhone: attendeePhone.trim(),
          purpose: purpose.trim(),
          notes: notes.trim(),
          attendeeTimezone: visitorTimezone,
          modeOverride,
          customLocationAddress: customAddress.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Could not schedule appointment.');
        return;
      }
      setConfirmedAppointment(data.appointment);
      setAttendeeName('');
      setAttendeeEmail('');
      setAttendeePhone('');
      setNotes('');
      await onAppointmentCreated();
    } catch {
      setFormError('Error while scheduling appointment. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const effectiveBufferBefore =
    selectedTemplate?.bufferBeforeMinutes ?? workspace.availability.bufferBeforeMinutes;
  const effectiveBufferAfter =
    selectedTemplate?.bufferAfterMinutes ?? workspace.availability.bufferAfterMinutes;

  return (
    <div className="space-y-6">
      {/* Shareable Booking Link Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">Shareable LetzKnct Booking Link</p>
          <p className="text-sm font-mono text-slate-900 truncate mt-0.5">{shareUrl}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyShareLink}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
          </button>
          {firestoreHostId ? (
            <button
              type="button"
              onClick={() =>
                downloadCalendarFeedIcs(
                  workspace.appointments,
                  workspace.host.name,
                  workspace.host.email
                )
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Export ICS Feed</span>
            </button>
          ) : (
            <a
              href="/api/calendar/feed.ics"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Subscribe ICS Feed</span>
            </a>
          )}
        </div>
      </div>

      {/* Main 3-Column Scheduling Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Host & Template Selector */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex items-center gap-4">
            {!avatarFailed ? (
              <img
                src={workspace.host.avatarUrl}
                alt={`${workspace.host.name} portrait`}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-14 h-14 rounded-full object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-base font-semibold text-slate-700 shrink-0">
                {workspace.host.name
                  .split(' ')
                  .map((p) => p[0])
                  .join('')}
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-lg font-semibold text-slate-900 truncate">
                {workspace.host.name}
              </h1>
              <p className="text-sm text-slate-600 truncate">{workspace.host.role}</p>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Select Meeting Type</h2>
              <span className="text-xs text-slate-500 tabular-nums">
                {activeTemplates.length} templates
              </span>
            </div>

            <div className="space-y-2">
              {activeTemplates.map((tpl) => {
                const isSelected = tpl.id === selectedTemplate?.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedTemplateId(tpl.id)}
                    className={`w-full text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/50'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {tpl.title}
                      </span>
                      <span className="text-xs font-mono font-medium text-slate-700 tabular-nums shrink-0">
                        {tpl.durationMinutes} min
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 line-clamp-2">{tpl.description}</p>
                    <div className="flex items-center gap-2 text-xs text-slate-500 mt-2">
                      <span>
                        {tpl.mode === 'online'
                          ? tpl.videoProvider === 'microsoft_teams'
                            ? 'Microsoft Teams'
                            : tpl.videoProvider === 'zoom'
                              ? 'Zoom Video'
                              : 'Google Meet'
                          : tpl.mode === 'in_person'
                            ? 'In-Person Address'
                            : 'Phone Call'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {tpl.bufferBeforeMinutes ?? workspace.availability.bufferBeforeMinutes}m /{' '}
                        {tpl.bufferAfterMinutes ?? workspace.availability.bufferAfterMinutes}m buffer
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedTemplate && (
            <div className="border-t border-slate-200 pt-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Session Details</h3>
              <div className="space-y-2 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="tabular-nums">
                    {selectedTemplate.durationMinutes} minutes · Buffer {effectiveBufferBefore}m before /{' '}
                    {effectiveBufferAfter}m after
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  {modeOverride === 'in_person' ? (
                    <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  ) : modeOverride === 'phone' ? (
                    <Phone className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  ) : (
                    <Video className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <span>
                    {modeOverride === 'in_person'
                      ? customAddress || workspace.host.defaultLocationAddress
                      : modeOverride === 'phone'
                        ? 'Direct Phone Call'
                        : 'Video link generated automatically on confirmation'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-slate-400 shrink-0" />
                  <span>
                    Host timezone: {workspace.host.hostTimezone} (
                    {getTimezoneOffsetLabel(workspace.host.hostTimezone)})
                  </span>
                </div>
              </div>

              {modeOverride === 'in_person' && (
                <div className="pt-2">
                  {!studioFailed ? (
                    <img
                      src={workspace.host.officePhotoUrl}
                      alt="In-person meeting room"
                      referrerPolicy="no-referrer"
                      onError={() => setStudioFailed(true)}
                      className="w-full h-36 object-cover rounded-lg border border-slate-200"
                    />
                  ) : (
                    <div className="w-full h-36 rounded-lg border border-slate-200 bg-slate-100 flex items-center justify-center text-xs text-slate-500">
                      San Francisco Meeting Studio
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Middle Column: Interactive Calendar & Timezone */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">{monthTitle}</h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Previous month"
                className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Next month"
                className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((day) => (
              <div key={day} className="py-1.5 text-xs font-medium text-slate-500">
                {day}
              </div>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1.5">
            {calendarDays.map((cell, idx) => {
              if (!cell.day || !cell.dateStr) {
                return <div key={`empty-${idx}`} className="h-10" />;
              }
              const isSelected = cell.dateStr === selectedDateStr;
              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  disabled={!cell.isAvailableDay}
                  onClick={() => {
                    setSelectedDateStr(cell.dateStr!);
                    setConfirmedAppointment(null);
                  }}
                  className={`h-10 rounded-lg text-sm font-medium tabular-nums transition-colors ${
                    isSelected
                      ? 'bg-blue-600 text-white cursor-pointer'
                      : cell.isAvailableDay
                        ? 'bg-slate-50 text-slate-900 hover:bg-blue-50 hover:text-blue-700 border border-slate-200/80 cursor-pointer'
                        : 'text-slate-300 cursor-not-allowed'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* International Timezone Detection */}
          <div className="border-t border-slate-200 pt-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="visitor-timezone" className="text-xs font-medium text-slate-700">
                Attendee Timezone
              </label>
              <button
                type="button"
                onClick={() => setVisitorTimezone(detectedTz)}
                className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                Auto-detect ({getTimezoneOffsetLabel(detectedTz)})
              </button>
            </div>
            <select
              id="visitor-timezone"
              value={visitorTimezone}
              onChange={(e) => setVisitorTimezone(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {timezoneOptions.map((tz) => (
                <option key={tz.id} value={tz.id}>
                  {tz.label} ({getTimezoneOffsetLabel(tz.id)})
                </option>
              ))}
            </select>
          </div>

          {/* Available Time Slots */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Available Slots · {selectedDateStr}
              </h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {slots.length} open
              </span>
            </div>

            {loadingSlots ? (
              <div className="grid grid-cols-2 gap-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-10 rounded-lg bg-slate-100 animate-pulse border border-slate-200"
                  />
                ))}
              </div>
            ) : slots.length === 0 ? (
              <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-600">
                No open time slots on this date. Pick another highlighted day or adjust your
                availability hours.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                {slots.map((slot) => {
                  const active = selectedSlot?.startUtc === slot.startUtc;
                  return (
                    <button
                      key={slot.startUtc}
                      type="button"
                      onClick={() => {
                        setSelectedSlot(slot);
                        setConfirmedAppointment(null);
                        setFormError(null);
                      }}
                      className={`px-3 py-2.5 rounded-lg border text-sm font-mono font-medium tabular-nums transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-900 border-slate-200 hover:border-blue-600 hover:text-blue-700'
                      }`}
                    >
                      {slot.visitorTimeLabel}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Booking Details / Confirmation */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6">
          {confirmedAppointment ? (
            <div className="space-y-5">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-emerald-700">Appointment Confirmed</p>
                <h2 className="text-lg font-semibold text-slate-900">
                  {confirmedAppointment.purpose}
                </h2>
                <p className="text-sm text-slate-600">
                  {formatFriendlyDate(confirmedAppointment.startUtc, confirmedAppointment.attendeeTimezone)}{' '}
                  at{' '}
                  <span className="font-mono tabular-nums font-medium text-slate-900">
                    {formatFriendlyTime(confirmedAppointment.startUtc, confirmedAppointment.attendeeTimezone)}
                  </span>{' '}
                  ({confirmedAppointment.attendeeTimezone})
                </p>
              </div>

              <div className="border-t border-b border-slate-200 py-4 space-y-2 text-sm text-slate-700">
                <p>
                  <span className="text-slate-500">Attendee:</span>{' '}
                  {confirmedAppointment.attendeeName}
                </p>
                {confirmedAppointment.attendeeEmail && (
                  <p>
                    <span className="text-slate-500">Email:</span>{' '}
                    {confirmedAppointment.attendeeEmail}
                  </p>
                )}
                {confirmedAppointment.attendeePhone && (
                  <p>
                    <span className="text-slate-500">Phone:</span>{' '}
                    <span className="font-mono tabular-nums">
                      {confirmedAppointment.attendeePhone}
                    </span>
                  </p>
                )}
                <p>
                  <span className="text-slate-500">Location / Link:</span>{' '}
                  <span className="break-all">{confirmedAppointment.locationOrLink}</span>
                </p>
                {confirmedAppointment.notes && (
                  <p>
                    <span className="text-slate-500">Notes:</span> {confirmedAppointment.notes}
                  </p>
                )}
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-slate-700">
                  Sync This Meeting to Your Calendar
                </p>
                <div className="grid grid-cols-1 gap-2">
                  <a
                    href={buildGoogleCalendarUrl(confirmedAppointment)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Add to Google Calendar</span>
                  </a>
                  <a
                    href={buildOutlookCalendarUrl(confirmedAppointment)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Add to Microsoft Outlook</span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      downloadSingleAppointmentIcs(confirmedAppointment, workspace.host.email)
                    }
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Calendar className="w-4 h-4" />
                    <span>Download .ics Calendar File</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setConfirmedAppointment(null)}
                className="w-full py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Schedule Another Meeting
              </button>
            </div>
          ) : (
            <form onSubmit={handleBookAppointment} className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Complete Your Booking</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedSlot
                    ? `${formatFriendlyDate(selectedSlot.startUtc, visitorTimezone)} · ${selectedSlot.visitorTimeLabel} (${getTimezoneOffsetLabel(visitorTimezone)})`
                    : 'Choose an available time slot to confirm'}
                </p>
              </div>

              <div>
                <label htmlFor="attendee-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  id="attendee-name"
                  type="text"
                  value={attendeeName}
                  onChange={(e) => setAttendeeName(e.target.value)}
                  placeholder="Jordan Taylor"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="attendee-email" className="block text-xs font-medium text-slate-700 mb-1">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      id="attendee-email"
                      type="email"
                      value={attendeeEmail}
                      onChange={(e) => setAttendeeEmail(e.target.value)}
                      placeholder="jordan@company.com"
                      className="w-full pl-8 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="attendee-phone" className="block text-xs font-medium text-slate-700 mb-1">
                    Phone Number (SMS)
                  </label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      id="attendee-phone"
                      type="tel"
                      value={attendeePhone}
                      onChange={(e) => setAttendeePhone(e.target.value)}
                      placeholder="+1 (415) 555-0192"
                      className="w-full pl-8 pr-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-500">
                Enter email, phone number, or both to receive automated confirmations and reminders.
              </p>

              {/* Meeting Mode & In-Person Location Address */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-700">Meeting Format</span>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
                  {(['online', 'in_person', 'phone'] as MeetingMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setModeOverride(mode)}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        modeOverride === mode
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {mode === 'online' ? 'Online' : mode === 'in_person' ? 'In Person' : 'Phone'}
                    </button>
                  ))}
                </div>
              </div>

              {modeOverride === 'in_person' && (
                <div>
                  <label htmlFor="meeting-address" className="block text-xs font-medium text-slate-700 mb-1">
                    In-Person Location Address
                  </label>
                  <input
                    id="meeting-address"
                    type="text"
                    value={customAddress}
                    onChange={(e) => setCustomAddress(e.target.value)}
                    placeholder="Street address, suite, city"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              <div>
                <label htmlFor="meeting-purpose" className="block text-xs font-medium text-slate-700 mb-1">
                  Purpose of the Meeting
                </label>
                <input
                  id="meeting-purpose"
                  type="text"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="Architecture review, roadmap alignment, etc."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="meeting-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Notes &amp; Context
                </label>
                <textarea
                  id="meeting-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Share agenda topics, questions, or access instructions..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
                />
              </div>

              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {formError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !selectedSlot}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
              >
                {submitting ? 'Scheduling...' : 'Confirm Appointment'}
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
};
