import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { WorkspaceState } from './types';
import { BookingView } from './components/BookingView';
import { AppointmentsView } from './components/AppointmentsView';
import { AvailabilityView } from './components/AvailabilityView';
import { TemplatesView } from './components/TemplatesView';
import { IntegrationsView } from './components/IntegrationsView';
import { buildShareableBookingLink } from './utils/calendarLinks';

type ActiveTab = 'book' | 'appointments' | 'availability' | 'templates' | 'integrations';

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('book');
  const [initialSlug, setInitialSlug] = useState<string | null>(null);
  const [copiedHeaderLink, setCopiedHeaderLink] = useState<boolean>(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const bookSlug = params.get('book');
    if (bookSlug) {
      setInitialSlug(bookSlug);
      setActiveTab('book');
    }
  }, []);

  const fetchWorkspace = useCallback(async () => {
    try {
      const res = await fetch('/api/workspace');
      if (!res.ok) {
        throw new Error('Failed to load workspace data.');
      }
      const data = (await res.json()) as WorkspaceState;
      setWorkspace(data);
      setError(null);
    } catch {
      setError('Unable to reach the LetzKnct scheduling service.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWorkspace();
  }, [fetchWorkspace]);

  const handleCopyPrimaryLink = async () => {
    const defaultSlug =
      workspace?.templates.find((t) => t.isActive)?.slug ||
      workspace?.host.handle ||
      'discovery-30';
    try {
      await navigator.clipboard.writeText(buildShareableBookingLink(defaultSlug));
      setCopiedHeaderLink(true);
      setTimeout(() => setCopiedHeaderLink(false), 1800);
    } catch {
      setCopiedHeaderLink(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('book');
            }}
            className="text-xl font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0"
          >
            LetzKnct
          </a>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-6 overflow-x-auto text-sm font-medium text-slate-600"
          >
            {(
              [
                { id: 'book', label: 'Book' },
                { id: 'appointments', label: 'Appointments' },
                { id: 'availability', label: 'Availability' },
                { id: 'templates', label: 'Templates' },
                { id: 'integrations', label: 'Integrations' },
              ] as Array<{ id: ActiveTab; label: string }>
            ).map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-blue-600 text-slate-900 font-semibold'
                      : 'border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0 hidden sm:block">
            <button
              type="button"
              onClick={handleCopyPrimaryLink}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedHeaderLink ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedHeaderLink ? 'Copied Link' : 'Share Booking Link'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-6 py-8">
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className="h-96 bg-white border border-slate-200 rounded-xl animate-pulse"
              />
            ))}
          </div>
        ) : error || !workspace ? (
          <div className="bg-white border border-red-200 rounded-xl p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-red-700">
              {error || 'Workspace unavailable'}
            </p>
            <button
              type="button"
              onClick={fetchWorkspace}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'book' && (
              <BookingView
                workspace={workspace}
                initialTemplateSlug={initialSlug}
                onAppointmentCreated={fetchWorkspace}
              />
            )}
            {activeTab === 'appointments' && (
              <AppointmentsView workspace={workspace} onRefresh={fetchWorkspace} />
            )}
            {activeTab === 'availability' && (
              <AvailabilityView workspace={workspace} onRefresh={fetchWorkspace} />
            )}
            {activeTab === 'templates' && (
              <TemplatesView
                workspace={workspace}
                onRefresh={fetchWorkspace}
                onOpenBookingTemplate={(slug) => {
                  setInitialSlug(slug);
                  setActiveTab('book');
                }}
              />
            )}
            {activeTab === 'integrations' && (
              <IntegrationsView workspace={workspace} onRefresh={fetchWorkspace} />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1280px] mx-auto px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>LetzKnct · Smart Calendar &amp; Meeting Scheduler</span>
          <span>Google Calendar · Outlook · Automated Email &amp; SMS Reminders</span>
        </div>
      </footer>
    </div>
  );
}
