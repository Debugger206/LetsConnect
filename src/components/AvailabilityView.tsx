import React, { useEffect, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import type { AvailabilitySettings, HostProfile, WorkspaceState } from '../types';
import { getTimezoneOffsetLabel, INTERNATIONAL_TIMEZONES } from '../utils/calendarLinks';
import { saveAvailabilityInFirestore } from '../services/firestoreWorkspace';

interface AvailabilityViewProps {
  workspace: WorkspaceState;
  firestoreHostId: string | null;
  onRefresh: () => Promise<void>;
}

const BUFFER_OPTIONS = [0, 5, 10, 15, 20, 30];
const INCREMENT_OPTIONS = [15, 30, 45, 60];

export const AvailabilityView: React.FC<AvailabilityViewProps> = ({
  workspace,
  firestoreHostId,
  onRefresh,
}) => {
  const [availability, setAvailability] = useState<AvailabilitySettings>(workspace.availability);
  const [host, setHost] = useState<HostProfile>(workspace.host);
  const [blockedDateInput, setBlockedDateInput] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);

  useEffect(() => {
    setAvailability(workspace.availability);
    setHost(workspace.host);
  }, [workspace.availability, workspace.host]);

  const handleToggleDay = (dayOfWeek: number) => {
    setAvailability((prev) => ({
      ...prev,
      weeklyHours: prev.weeklyHours.map((d) =>
        d.dayOfWeek === dayOfWeek ? { ...d, enabled: !d.enabled } : d
      ),
    }));
  };

  const handleTimeChange = (
    dayOfWeek: number,
    field: 'startTime' | 'endTime',
    value: string
  ) => {
    setAvailability((prev) => ({
      ...prev,
      weeklyHours: prev.weeklyHours.map((d) =>
        d.dayOfWeek === dayOfWeek ? { ...d, [field]: value } : d
      ),
    }));
  };

  const handleAddBlockedDate = () => {
    if (!blockedDateInput) return;
    if (!availability.blockedDates.includes(blockedDateInput)) {
      setAvailability((prev) => ({
        ...prev,
        blockedDates: [...prev.blockedDates, blockedDateInput].sort(),
      }));
    }
    setBlockedDateInput('');
  };

  const handleRemoveBlockedDate = (dateStr: string) => {
    setAvailability((prev) => ({
      ...prev,
      blockedDates: prev.blockedDates.filter((d) => d !== dateStr),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (firestoreHostId) {
        await saveAvailabilityInFirestore(firestoreHostId, availability, {
          name: host.name,
          handle: host.handle,
          role: host.role,
          avatarUrl: host.avatarUrl,
          officePhotoUrl: host.officePhotoUrl,
          hostTimezone: host.hostTimezone,
          autoDetectTimezone: host.autoDetectTimezone,
          defaultLocationAddress: host.defaultLocationAddress,
        });
      } else {
        await Promise.all([
          fetch('/api/availability', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(availability),
          }),
          fetch('/api/host', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              hostTimezone: host.hostTimezone,
              autoDetectTimezone: host.autoDetectTimezone,
              defaultLocationAddress: host.defaultLocationAddress,
            }),
          }),
        ]);
      }
      await onRefresh();
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              Availability Hours &amp; Buffer Times
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Define weekly open hours, automatic meeting buffers, minimum notice, and timezone rules.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {savedNotice && <Check className="w-4 h-4" />}
            <span>{saving ? 'Saving...' : savedNotice ? 'Rules Saved' : 'Save Availability'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Weekly Schedule */}
          <div className="lg:col-span-7 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Weekly Working Hours</h2>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
              {availability.weeklyHours.map((day) => (
                <div
                  key={day.dayOfWeek}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <label className="flex items-center gap-3 min-w-36 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={day.enabled}
                      onChange={() => handleToggleDay(day.dayOfWeek)}
                      className="w-4 h-4 accent-blue-600 rounded"
                    />
                    <span
                      className={`text-sm font-medium ${
                        day.enabled ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      {day.label}
                    </span>
                  </label>

                  {day.enabled ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        value={day.startTime}
                        onChange={(e) =>
                          handleTimeChange(day.dayOfWeek, 'startTime', e.target.value)
                        }
                        className="px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                      <span className="text-xs text-slate-500">to</span>
                      <input
                        type="time"
                        value={day.endTime}
                        onChange={(e) =>
                          handleTimeChange(day.dayOfWeek, 'endTime', e.target.value)
                        }
                        className="px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">Unavailable</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Buffers, Timezones & Overrides */}
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-slate-900">
                Buffers &amp; Scheduling Guardrails
              </h2>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="buffer-before" className="block text-xs font-medium text-slate-700 mb-1">
                    Buffer Before Meeting
                  </label>
                  <select
                    id="buffer-before"
                    value={availability.bufferBeforeMinutes}
                    onChange={(e) =>
                      setAvailability((p) => ({
                        ...p,
                        bufferBeforeMinutes: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {BUFFER_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {m} minutes
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="buffer-after" className="block text-xs font-medium text-slate-700 mb-1">
                    Buffer After Meeting
                  </label>
                  <select
                    id="buffer-after"
                    value={availability.bufferAfterMinutes}
                    onChange={(e) =>
                      setAvailability((p) => ({
                        ...p,
                        bufferAfterMinutes: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {BUFFER_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {m} minutes
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="slot-increment" className="block text-xs font-medium text-slate-700 mb-1">
                    Slot Interval
                  </label>
                  <select
                    id="slot-increment"
                    value={availability.slotIncrementMinutes}
                    onChange={(e) =>
                      setAvailability((p) => ({
                        ...p,
                        slotIncrementMinutes: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {INCREMENT_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        Every {m} min
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="max-bookings" className="block text-xs font-medium text-slate-700 mb-1">
                    Max Bookings / Day
                  </label>
                  <input
                    id="max-bookings"
                    type="number"
                    min={1}
                    max={24}
                    value={availability.maxBookingsPerDay}
                    onChange={(e) =>
                      setAvailability((p) => ({
                        ...p,
                        maxBookingsPerDay: Math.max(1, Number(e.target.value)),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="min-notice" className="block text-xs font-medium text-slate-700 mb-1">
                  Minimum Scheduling Notice (minutes)
                </label>
                <input
                  id="min-notice"
                  type="number"
                  min={0}
                  step={15}
                  value={availability.minimumNoticeMinutes}
                  onChange={(e) =>
                    setAvailability((p) => ({
                      ...p,
                      minimumNoticeMinutes: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="border-t border-slate-200 pt-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">
                International Timezone &amp; Default Address
              </h2>

              <div>
                <label htmlFor="host-tz" className="block text-xs font-medium text-slate-700 mb-1">
                  Host Primary Timezone
                </label>
                <select
                  id="host-tz"
                  value={host.hostTimezone}
                  onChange={(e) => setHost((p) => ({ ...p, hostTimezone: e.target.value }))}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {INTERNATIONAL_TIMEZONES.map((tz) => (
                    <option key={tz.id} value={tz.id}>
                      {tz.label} ({getTimezoneOffsetLabel(tz.id)})
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={host.autoDetectTimezone}
                  onChange={(e) =>
                    setHost((p) => ({ ...p, autoDetectTimezone: e.target.checked }))
                  }
                  className="w-4 h-4 mt-0.5 accent-blue-600 rounded"
                />
                <span className="text-xs text-slate-700 leading-relaxed">
                  Automatically detect each international attendee&apos;s local timezone and convert
                  available slots on the booking calendar.
                </span>
              </label>

              <div>
                <label htmlFor="default-address" className="block text-xs font-medium text-slate-700 mb-1">
                  Default In-Person Address
                </label>
                <input
                  id="default-address"
                  type="text"
                  value={host.defaultLocationAddress}
                  onChange={(e) =>
                    setHost((p) => ({ ...p, defaultLocationAddress: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="border-t border-slate-200 pt-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900">Blocked Dates / Holidays</h2>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={blockedDateInput}
                  onChange={(e) => setBlockedDateInput(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={handleAddBlockedDate}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Block</span>
                </button>
              </div>
              {availability.blockedDates.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {availability.blockedDates.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => handleRemoveBlockedDate(d)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono tabular-nums text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                    >
                      <span>{d}</span>
                      <X className="w-3 h-3" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </form>
  );
};
