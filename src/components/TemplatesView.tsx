import React, { useState } from 'react';
import { Check, Copy, Plus, Trash2 } from 'lucide-react';
import type { MeetingMode, MeetingTemplate, VideoProvider, WorkspaceState } from '../types';
import { buildShareableBookingLink } from '../utils/calendarLinks';
import {
  createTemplateInFirestore,
  deleteTemplateInFirestore,
  updateTemplateInFirestore,
} from '../services/firestoreWorkspace';

interface TemplatesViewProps {
  workspace: WorkspaceState;
  firestoreHostId: string | null;
  onRefresh: () => Promise<void>;
  onOpenBookingTemplate: (slug: string) => void;
}

export const TemplatesView: React.FC<TemplatesViewProps> = ({
  workspace,
  firestoreHostId,
  onRefresh,
  onOpenBookingTemplate,
}) => {
  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [durationMinutes, setDurationMinutes] = useState<number>(30);
  const [mode, setMode] = useState<MeetingMode>('online');
  const [videoProvider, setVideoProvider] = useState<VideoProvider>('google_meet');
  const [locationAddress, setLocationAddress] = useState<string>(
    workspace.host.defaultLocationAddress
  );
  const [defaultPurpose, setDefaultPurpose] = useState<string>('');
  const [bufferBefore, setBufferBefore] = useState<string>('');
  const [bufferAfter, setBufferAfter] = useState<string>('');
  const [creating, setCreating] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!title.trim()) {
      setErrorMsg('Template title is required.');
      return;
    }
    setCreating(true);
    try {
      if (firestoreHostId) {
        const rawSlug = title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        const uniqueSlug = workspace.templates.some((t) => t.slug === rawSlug)
          ? `${rawSlug}-${Date.now().toString().slice(-4)}`
          : rawSlug || `meeting-${Date.now().toString().slice(-4)}`;

        await createTemplateInFirestore(firestoreHostId, {
          slug: uniqueSlug,
          title: title.trim(),
          description: description.trim(),
          durationMinutes,
          mode,
          videoProvider,
          locationAddress: mode === 'in_person' ? locationAddress.trim() : '',
          defaultPurpose: defaultPurpose.trim() || title.trim(),
          bufferBeforeMinutes: bufferBefore === '' ? null : Number(bufferBefore),
          bufferAfterMinutes: bufferAfter === '' ? null : Number(bufferAfter),
          isActive: true,
          colorHex: '#2563EB',
        });
      } else {
        const res = await fetch('/api/templates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: title.trim(),
            description: description.trim(),
            durationMinutes,
            mode,
            videoProvider,
            locationAddress: mode === 'in_person' ? locationAddress.trim() : '',
            defaultPurpose: defaultPurpose.trim() || title.trim(),
            bufferBeforeMinutes: bufferBefore === '' ? null : Number(bufferBefore),
            bufferAfterMinutes: bufferAfter === '' ? null : Number(bufferAfter),
            isActive: true,
          }),
        });
        if (!res.ok) {
          const data = await res.json();
          setErrorMsg(data.error || 'Could not create template.');
          return;
        }
      }

      setTitle('');
      setDescription('');
      setDefaultPurpose('');
      setBufferBefore('');
      setBufferAfter('');
      await onRefresh();
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (tpl: MeetingTemplate) => {
    if (firestoreHostId) {
      await updateTemplateInFirestore(firestoreHostId, {
        ...tpl,
        isActive: !tpl.isActive,
      });
    } else {
      await fetch(`/api/templates/${tpl.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !tpl.isActive }),
      });
    }
    await onRefresh();
  };

  const handleDelete = async (id: string) => {
    if (workspace.templates.length <= 1) {
      setErrorMsg('At least one meeting template must remain active.');
      return;
    }
    if (firestoreHostId) {
      await deleteTemplateInFirestore(firestoreHostId, id);
    } else {
      const res = await fetch(`/api/templates/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json();
        setErrorMsg(data.error || 'Cannot delete template.');
        return;
      }
    }
    await onRefresh();
  };

  const handleCopyLink = async (tpl: MeetingTemplate) => {
    try {
      await navigator.clipboard.writeText(buildShareableBookingLink(tpl.slug, firestoreHostId));
      setCopiedId(tpl.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Existing Reusable Templates */}
      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Reusable Meeting Templates</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Create preset durations, locations, and shareable LetzKnct links for one-click scheduling.
          </p>
        </div>

        <div className="divide-y divide-slate-200 border-t border-slate-200">
          {workspace.templates.map((tpl) => {
            const url = buildShareableBookingLink(tpl.slug, firestoreHostId);
            return (
              <div key={tpl.id} className="py-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono tabular-nums font-medium text-slate-700">
                        {tpl.durationMinutes} min
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {tpl.mode === 'online'
                          ? tpl.videoProvider === 'microsoft_teams'
                            ? 'Microsoft Teams'
                            : tpl.videoProvider === 'zoom'
                              ? 'Zoom'
                              : 'Google Meet'
                          : tpl.mode === 'in_person'
                            ? 'In-Person Address'
                            : 'Phone Call'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className={tpl.isActive ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                        {tpl.isActive ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <h2 className="text-base font-semibold text-slate-900 mt-0.5">{tpl.title}</h2>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenBookingTemplate(tpl.slug)}
                      className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      Open Link
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyLink(tpl)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {copiedId === tpl.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === tpl.id ? 'Copied' : 'Copy Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(tpl)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {tpl.isActive ? 'Pause' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${tpl.title}`}
                      onClick={() => handleDelete(tpl.id)}
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {tpl.description && <p className="text-xs text-slate-600">{tpl.description}</p>}

                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono truncate max-w-md">{url}</span>
                  {tpl.mode === 'in_person' && tpl.locationAddress && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Address: {tpl.locationAddress}</span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Create New Template */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
        <form onSubmit={handleCreateTemplate} className="space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Create Meeting Template</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Generates a dedicated shareable LetzKnct URL immediately.
            </p>
          </div>

          <div>
            <label htmlFor="tpl-title" className="block text-xs font-medium text-slate-700 mb-1">
              Template Name
            </label>
            <input
              id="tpl-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Client Onboarding Session"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="tpl-desc" className="block text-xs font-medium text-slate-700 mb-1">
              Description
            </label>
            <textarea
              id="tpl-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What attendees can expect from this session..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tpl-duration" className="block text-xs font-medium text-slate-700 mb-1">
                Duration
              </label>
              <select
                id="tpl-duration"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {[15, 20, 30, 45, 60, 90].map((m) => (
                  <option key={m} value={m}>
                    {m} minutes
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="tpl-mode" className="block text-xs font-medium text-slate-700 mb-1">
                Meeting Format
              </label>
              <select
                id="tpl-mode"
                value={mode}
                onChange={(e) => setMode(e.target.value as MeetingMode)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="online">Online Video</option>
                <option value="in_person">In-Person Address</option>
                <option value="phone">Phone Call</option>
              </select>
            </div>
          </div>

          {mode === 'online' && (
            <div>
              <label htmlFor="tpl-provider" className="block text-xs font-medium text-slate-700 mb-1">
                Video Provider
              </label>
              <select
                id="tpl-provider"
                value={videoProvider}
                onChange={(e) => setVideoProvider(e.target.value as VideoProvider)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="google_meet">Google Meet</option>
                <option value="microsoft_teams">Microsoft Teams (Outlook)</option>
                <option value="zoom">Zoom</option>
              </select>
            </div>
          )}

          {mode === 'in_person' && (
            <div>
              <label htmlFor="tpl-address" className="block text-xs font-medium text-slate-700 mb-1">
                Default Meeting Address
              </label>
              <input
                id="tpl-address"
                type="text"
                value={locationAddress}
                onChange={(e) => setLocationAddress(e.target.value)}
                placeholder="Street address, suite, city"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          )}

          <div>
            <label htmlFor="tpl-purpose" className="block text-xs font-medium text-slate-700 mb-1">
              Default Meeting Purpose
            </label>
            <input
              id="tpl-purpose"
              type="text"
              value={defaultPurpose}
              onChange={(e) => setDefaultPurpose(e.target.value)}
              placeholder="Pre-filled purpose shown to attendees"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tpl-buf-before" className="block text-xs font-medium text-slate-700 mb-1">
                Buffer Before (opt.)
              </label>
              <input
                id="tpl-buf-before"
                type="number"
                min={0}
                step={5}
                value={bufferBefore}
                onChange={(e) => setBufferBefore(e.target.value)}
                placeholder="Inherit global"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label htmlFor="tpl-buf-after" className="block text-xs font-medium text-slate-700 mb-1">
                Buffer After (opt.)
              </label>
              <input
                id="tpl-buf-after"
                type="number"
                min={0}
                step={5}
                value={bufferAfter}
                onChange={(e) => setBufferAfter(e.target.value)}
                placeholder="Inherit global"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={creating}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{creating ? 'Creating...' : 'Create Template'}</span>
          </button>
        </form>
      </section>
    </div>
  );
};
