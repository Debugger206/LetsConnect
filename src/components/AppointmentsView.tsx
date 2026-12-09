import React, { useMemo, useState } from 'react';
import { Calendar, ExternalLink, Search } from 'lucide-react';
import type { Appointment, CalendarProvider, WorkspaceState } from '../types';
import {
  buildGoogleCalendarUrl,
  buildOutlookCalendarUrl,
  downloadSingleAppointmentIcs,
  formatFriendlyDate,
  formatFriendlyTime,
} from '../utils/calendarLinks';
import {
  cancelAppointmentInFirestore,
  recordAppointmentSyncInFirestore,
} from '../services/firestoreWorkspace';

interface AppointmentsViewProps {
  workspace: WorkspaceState;
  firestoreHostId: string | null;
  onRefresh: () => Promise<void>;
}

export const AppointmentsView: React.FC<AppointmentsViewProps> = ({
  workspace,
  firestoreHostId,
  onRefresh,
}) => {
  const [statusFilter, setStatusFilter] = useState<'upcoming' | 'all' | 'cancelled'>('upcoming');
  const [query, setQuery] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const nowMs = Date.now();
    return workspace.appointments
      .filter((a) => {
        if (statusFilter === 'upcoming') {
          return a.status === 'confirmed' && new Date(a.endUtc).getTime() >= nowMs - 3_600_000;
        }
        if (statusFilter === 'cancelled') {
          return a.status === 'cancelled';
        }
        return true;
      })
      .filter((a) => {
        if (!query.trim()) return true;
        const q = query.toLowerCase();
        return (
          a.attendeeName.toLowerCase().includes(q) ||
          a.purpose.toLowerCase().includes(q) ||
          a.attendeeEmail.toLowerCase().includes(q) ||
          a.attendeePhone.toLowerCase().includes(q) ||
          a.locationOrLink.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => new Date(a.startUtc).getTime() - new Date(b.startUtc).getTime());
  }, [workspace.appointments, statusFilter, query]);

  const handleCancel = async (appt: Appointment) => {
    setBusyId(appt.id);
    try {
      if (firestoreHostId) {
        await cancelAppointmentInFirestore(firestoreHostId, appt.id);
      } else {
        await fetch(`/api/appointments/${appt.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'cancelled' }),
        });
      }
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleRecordSync = async (appt: Appointment, provider: CalendarProvider) => {
    if (firestoreHostId) {
      await recordAppointmentSyncInFirestore(firestoreHostId, appt, provider);
    } else {
      await fetch(`/api/appointments/${appt.id}/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider }),
      });
    }
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">Scheduled Appointments</h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Manage confirmed meetings, notes, buffer windows, and calendar sync across Google and Outlook.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search attendee, purpose..."
                className="pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 w-60"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['upcoming', 'all', 'cancelled'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === tab
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'upcoming' ? 'Upcoming' : tab === 'all' ? 'All Meetings' : 'Cancelled'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="border border-slate-200 rounded-lg p-10 text-center space-y-2 bg-slate-50">
            <p className="text-sm font-medium text-slate-900">No appointments match this view</p>
            <p className="text-xs text-slate-600">
              Share your LetzKnct booking link or switch tabs to view past and cancelled meetings.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 border-t border-slate-200">
            {filtered.map((appt) => (
              <div
                key={appt.id}
                className="py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono tabular-nums font-medium text-slate-900">
                      {formatFriendlyDate(appt.startUtc, workspace.host.hostTimezone)} ·{' '}
                      {formatFriendlyTime(appt.startUtc, workspace.host.hostTimezone)} –{' '}
                      {formatFriendlyTime(appt.endUtc, workspace.host.hostTimezone)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{appt.templateTitle}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        appt.status === 'cancelled'
                          ? 'text-red-600 font-medium'
                          : 'text-emerald-700 font-medium'
                      }
                    >
                      {appt.status === 'cancelled' ? 'Cancelled' : 'Confirmed'}
                    </span>
                  </div>

                  <h2 className="text-base font-semibold text-slate-900">
                    {appt.purpose} — {appt.attendeeName}
                  </h2>

                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    {appt.attendeeEmail && <span>{appt.attendeeEmail}</span>}
                    {appt.attendeeEmail && appt.attendeePhone && <span aria-hidden="true">·</span>}
                    {appt.attendeePhone && (
                      <span className="font-mono tabular-nums">{appt.attendeePhone}</span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>
                      {appt.mode === 'in_person' ? 'Address: ' : ''}
                      {appt.locationOrLink}
                    </span>
                  </div>

                  {appt.notes && (
                    <p className="text-xs text-slate-600 max-w-3xl">Notes: {appt.notes}</p>
                  )}

                  <div className="text-xs text-slate-500 tabular-nums">
                    Attendee TZ: {appt.attendeeTimezone} · Buffer: {appt.bufferBeforeMinutes}m before /{' '}
                    {appt.bufferAfterMinutes}m after · Synced:{' '}
                    {appt.syncedCalendars.length > 0
                      ? appt.syncedCalendars
                          .map((c) => (c === 'google' ? 'Google Calendar' : 'Outlook'))
                          .join(', ')
                      : 'Not synced yet'}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={buildGoogleCalendarUrl(appt)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => handleRecordSync(appt, 'google')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Google Calendar</span>
                  </a>
                  <a
                    href={buildOutlookCalendarUrl(appt)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => handleRecordSync(appt, 'outlook')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Outlook</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => downloadSingleAppointmentIcs(appt, workspace.host.email)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>.ics</span>
                  </button>
                  {appt.status !== 'cancelled' && (
                    <button
                      type="button"
                      disabled={busyId === appt.id}
                      onClick={() => handleCancel(appt)}
                      className="px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {busyId === appt.id ? 'Cancelling...' : 'Cancel'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
