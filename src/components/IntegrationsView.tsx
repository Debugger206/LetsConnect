import React, { useEffect, useState } from 'react';
import { Check, Copy, Send } from 'lucide-react';
import type { CalendarSyncSettings, ReminderSettings, WorkspaceState } from '../types';
import {
  downloadCalendarFeedIcs,
  formatFriendlyDate,
  formatFriendlyTime,
} from '../utils/calendarLinks';
import {
  dispatchReminderInFirestore,
  savePrivateSettingsInFirestore,
} from '../services/firestoreWorkspace';

interface IntegrationsViewProps {
  workspace: WorkspaceState;
  firestoreHostId: string | null;
  onRefresh: () => Promise<void>;
}

interface ArchFile {
  path: string;
  language: string;
  content: string;
}

const OFFSET_OPTIONS = [
  { minutes: 1440, label: '24 hours before' },
  { minutes: 120, label: '2 hours before' },
  { minutes: 60, label: '1 hour before' },
  { minutes: 15, label: '15 minutes before' },
];

export const IntegrationsView: React.FC<IntegrationsViewProps> = ({
  workspace,
  firestoreHostId,
  onRefresh,
}) => {
  const [subTab, setSubTab] = useState<'sync' | 'reminders' | 'dotnet'>('sync');
  const [syncSettings, setSyncSettings] = useState<CalendarSyncSettings>(workspace.calendarSync);
  const [reminderSettings, setReminderSettings] = useState<ReminderSettings>(
    workspace.reminderSettings
  );
  const [savingSync, setSavingSync] = useState<boolean>(false);
  const [savingReminders, setSavingReminders] = useState<boolean>(false);
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [copiedFeed, setCopiedFeed] = useState<boolean>(false);

  const [archFiles, setArchFiles] = useState<ArchFile[]>([]);
  const [selectedArchPath, setSelectedArchPath] = useState<string>('');

  useEffect(() => {
    setSyncSettings(workspace.calendarSync);
    setReminderSettings(workspace.reminderSettings);
  }, [workspace.calendarSync, workspace.reminderSettings]);

  const feedUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/calendar/feed.ics`
      : '/api/calendar/feed.ics';

  useEffect(() => {
    if (subTab === 'dotnet' && archFiles.length === 0) {
      fetch('/api/architecture/files')
        .then((r) => r.json())
        .then((data: { files?: ArchFile[] }) => {
          const list = data.files || [];
          setArchFiles(list);
          if (list.length > 0) {
            setSelectedArchPath(list[0].path);
          }
        })
        .catch(() => {});
    }
  }, [subTab, archFiles.length]);

  const handleSaveSync = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSync(true);
    try {
      if (firestoreHostId) {
        await savePrivateSettingsInFirestore(
          firestoreHostId,
          workspace.host,
          syncSettings,
          reminderSettings
        );
      } else {
        await fetch('/api/calendar-sync', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(syncSettings),
        });
      }
      await onRefresh();
    } finally {
      setSavingSync(false);
    }
  };

  const handleSaveReminders = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingReminders(true);
    try {
      if (firestoreHostId) {
        await savePrivateSettingsInFirestore(
          firestoreHostId,
          workspace.host,
          syncSettings,
          reminderSettings
        );
      } else {
        await fetch('/api/reminders/settings', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(reminderSettings),
        });
      }
      await onRefresh();
    } finally {
      setSavingReminders(false);
    }
  };

  const toggleOffset = (minutes: number) => {
    setReminderSettings((prev) => {
      const exists = prev.offsetsMinutes.includes(minutes);
      const next = exists
        ? prev.offsetsMinutes.filter((m) => m !== minutes)
        : [...prev.offsetsMinutes, minutes].sort((a, b) => b - a);
      return { ...prev, offsetsMinutes: next };
    });
  };

  const handleDispatchNow = async (reminderId: string) => {
    setDispatchingId(reminderId);
    try {
      if (firestoreHostId) {
        await dispatchReminderInFirestore(firestoreHostId, reminderId);
      } else {
        await fetch(`/api/reminders/${reminderId}/dispatch`, { method: 'POST' });
      }
      await onRefresh();
    } finally {
      setDispatchingId(null);
    }
  };

  const handleCopyFeed = async () => {
    try {
      await navigator.clipboard.writeText(feedUrl);
      setCopiedFeed(true);
      setTimeout(() => setCopiedFeed(false), 1800);
    } catch {
      setCopiedFeed(false);
    }
  };

  const activeFile = archFiles.find((f) => f.path === selectedArchPath);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              Calendar Sync, Reminders &amp; Architecture
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Connect Google Calendar and Outlook, automate SMS/email reminders, and inspect the .NET 8 microservice codebase.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setSubTab('sync')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'sync'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Google &amp; Outlook Sync
            </button>
            <button
              type="button"
              onClick={() => setSubTab('reminders')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'reminders'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              SMS &amp; Email Reminders
            </button>
            <button
              type="button"
              onClick={() => setSubTab('dotnet')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                subTab === 'dotnet'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              .NET 8 GitHub Repo
            </button>
          </div>
        </div>

        {subTab === 'sync' && (
          <form onSubmit={handleSaveSync} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Google Calendar */}
              <div className="border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">Google Calendar</h2>
                    <p className="text-xs text-slate-500">
                      Sync events, detect busy blocks, and auto-create Google Meet links.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setSyncSettings((s) => ({
                        ...s,
                        googleCalendarConnected: !s.googleCalendarConnected,
                      }))
                    }
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      syncSettings.googleCalendarConnected
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {syncSettings.googleCalendarConnected ? 'Connected' : 'Connect'}
                  </button>
                </div>

                <div>
                  <label htmlFor="google-email" className="block text-xs font-medium text-slate-700 mb-1">
                    Google Account Email
                  </label>
                  <input
                    id="google-email"
                    type="email"
                    value={syncSettings.googleCalendarEmail}
                    onChange={(e) =>
                      setSyncSettings((s) => ({ ...s, googleCalendarEmail: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncSettings.googleConflictCheck}
                    onChange={(e) =>
                      setSyncSettings((s) => ({ ...s, googleConflictCheck: e.target.checked }))
                    }
                    className="w-4 h-4 accent-blue-600 rounded"
                  />
                  <span>Check Google Calendar busy events before offering slots</span>
                </label>

                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncSettings.googleAutoCreateMeet}
                    onChange={(e) =>
                      setSyncSettings((s) => ({ ...s, googleAutoCreateMeet: e.target.checked }))
                    }
                    className="w-4 h-4 accent-blue-600 rounded"
                  />
                  <span>Auto-attach Google Meet conference link on online bookings</span>
                </label>
              </div>

              {/* Microsoft Outlook */}
              <div className="border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Microsoft Outlook / 365
                    </h2>
                    <p className="text-xs text-slate-500">
                      Two-way Exchange / Outlook sync with Microsoft Teams link provisioning.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setSyncSettings((s) => ({
                        ...s,
                        outlookConnected: !s.outlookConnected,
                      }))
                    }
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      syncSettings.outlookConnected
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {syncSettings.outlookConnected ? 'Connected' : 'Connect'}
                  </button>
                </div>

                <div>
                  <label htmlFor="outlook-email" className="block text-xs font-medium text-slate-700 mb-1">
                    Outlook / Microsoft 365 Email
                  </label>
                  <input
                    id="outlook-email"
                    type="email"
                    value={syncSettings.outlookEmail}
                    onChange={(e) =>
                      setSyncSettings((s) => ({ ...s, outlookEmail: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncSettings.outlookConflictCheck}
                    onChange={(e) =>
                      setSyncSettings((s) => ({ ...s, outlookConflictCheck: e.target.checked }))
                    }
                    className="w-4 h-4 accent-blue-600 rounded"
                  />
                  <span>Check Outlook Calendar availability before offering slots</span>
                </label>

                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncSettings.outlookAutoCreateTeams}
                    onChange={(e) =>
                      setSyncSettings((s) => ({ ...s, outlookAutoCreateTeams: e.target.checked }))
                    }
                    className="w-4 h-4 accent-blue-600 rounded"
                  />
                  <span>Auto-attach Microsoft Teams link for Outlook-preferred templates</span>
                </label>
              </div>
            </div>

            {/* Live ICS Subscription Feed / Export */}
            <div className="border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-50">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800">
                  iCalendar (.ics) Export &amp; Subscription (Google Calendar &amp; Outlook)
                </p>
                <p className="text-xs font-mono text-slate-600 truncate mt-1">{feedUrl}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    downloadCalendarFeedIcs(
                      workspace.appointments,
                      workspace.host.name,
                      workspace.host.email
                    )
                  }
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Download .ics
                </button>
                <button
                  type="button"
                  onClick={handleCopyFeed}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  {copiedFeed ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedFeed ? 'Copied Feed URL' : 'Copy Feed URL'}</span>
                </button>
                <button
                  type="submit"
                  disabled={savingSync}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                >
                  {savingSync ? 'Saving...' : 'Save Sync Rules'}
                </button>
              </div>
            </div>
          </form>
        )}

        {subTab === 'reminders' && (
          <div className="space-y-6">
            <form onSubmit={handleSaveReminders} className="border border-slate-200 rounded-xl p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Automated Email &amp; SMS Reminder Rules
                  </h2>
                  <p className="text-xs text-slate-500">
                    Dispatched automatically before scheduled appointments to attendee email and phone.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={savingReminders}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer shrink-0"
                >
                  {savingReminders ? 'Saving...' : 'Save Reminder Settings'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer border border-slate-200 rounded-lg p-3.5">
                  <input
                    type="checkbox"
                    checked={reminderSettings.emailEnabled}
                    onChange={(e) =>
                      setReminderSettings((p) => ({ ...p, emailEnabled: e.target.checked }))
                    }
                    className="w-4 h-4 accent-blue-600 rounded"
                  />
                  <span>Send Automated Email Reminders</span>
                </label>

                <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer border border-slate-200 rounded-lg p-3.5">
                  <input
                    type="checkbox"
                    checked={reminderSettings.smsEnabled}
                    onChange={(e) =>
                      setReminderSettings((p) => ({ ...p, smsEnabled: e.target.checked }))
                    }
                    className="w-4 h-4 accent-blue-600 rounded"
                  />
                  <span>Send Automated SMS Text Reminders</span>
                </label>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-700">Reminder Cadence</span>
                <div className="flex flex-wrap gap-2">
                  {OFFSET_OPTIONS.map((opt) => {
                    const active = reminderSettings.offsetsMinutes.includes(opt.minutes);
                    return (
                      <button
                        key={opt.minutes}
                        type="button"
                        onClick={() => toggleOffset(opt.minutes)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="email-tpl" className="block text-xs font-medium text-slate-700 mb-1">
                    Email Subject Template
                  </label>
                  <input
                    id="email-tpl"
                    type="text"
                    value={reminderSettings.emailSubjectTemplate}
                    onChange={(e) =>
                      setReminderSettings((p) => ({ ...p, emailSubjectTemplate: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label htmlFor="sms-tpl" className="block text-xs font-medium text-slate-700 mb-1">
                    SMS Message Template
                  </label>
                  <input
                    id="sms-tpl"
                    type="text"
                    value={reminderSettings.smsTemplate}
                    onChange={(e) =>
                      setReminderSettings((p) => ({ ...p, smsTemplate: e.target.value }))
                    }
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            </form>

            {/* Reminder Queue */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  Scheduled &amp; Dispatched Reminder Queue
                </h3>
                <span className="text-xs text-slate-500 tabular-nums">
                  {workspace.reminders.length} queued
                </span>
              </div>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl">
                {workspace.reminders.slice(0, 12).map((rem) => (
                  <div
                    key={rem.id}
                    className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-800 uppercase">
                          {rem.channel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{rem.recipient}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {rem.offsetMinutes >= 60
                            ? `${rem.offsetMinutes / 60}h before`
                            : `${rem.offsetMinutes}m before`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            rem.status === 'sent'
                              ? 'text-emerald-700 font-medium'
                              : 'text-amber-700 font-medium'
                          }
                        >
                          {rem.status === 'sent' ? 'Sent' : 'Scheduled'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 truncate">{rem.messagePreview}</p>
                      <p className="text-xs text-slate-500 font-mono tabular-nums">
                        Target:{' '}
                        {formatFriendlyDate(rem.scheduledForUtc, workspace.host.hostTimezone)} at{' '}
                        {formatFriendlyTime(rem.scheduledForUtc, workspace.host.hostTimezone)}
                      </p>
                    </div>

                    {rem.status !== 'sent' && (
                      <button
                        type="button"
                        disabled={dispatchingId === rem.id}
                        onClick={() => handleDispatchNow(rem.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg shrink-0 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{dispatchingId === rem.id ? 'Sending...' : 'Send Now'}</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {subTab === 'dotnet' && (
          <div className="space-y-4">
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 text-xs text-slate-700 space-y-1">
              <p className="font-semibold text-slate-900">
                GitHub-Ready .NET 8 Microservice Solution (`/dotnet-microservices`)
              </p>
              <p>
                Structured with .NET 8, gRPC Protobuf contracts, Entity Framework Core 8 (SQL Server
                &amp; Oracle provider switching), MassTransit over RabbitMQ event-driven consumers,
                Docker Compose, and GitHub Actions CI.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-4 border border-slate-200 rounded-xl divide-y divide-slate-200 max-h-[520px] overflow-y-auto">
                {archFiles.map((file) => (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setSelectedArchPath(file.path)}
                    className={`w-full text-left px-3.5 py-2.5 text-xs font-mono truncate transition-colors cursor-pointer ${
                      selectedArchPath === file.path
                        ? 'bg-blue-50 text-blue-700 font-medium'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {file.path}
                  </button>
                ))}
              </div>

              <div className="lg:col-span-8 border border-slate-200 rounded-xl bg-slate-950 text-slate-100 p-4 max-h-[520px] overflow-auto">
                {activeFile ? (
                  <pre className="text-xs font-mono leading-relaxed whitespace-pre">
                    <code>{activeFile.content}</code>
                  </pre>
                ) : (
                  <p className="text-xs text-slate-400">Select a source file to inspect.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
