import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Check, Copy, LogOut } from 'lucide-react';
import type { WorkspaceState } from './types';
import { auth, signInWithGoogle, signOutUser } from './firebase';
import {
  ensureHostInitialized,
  loadWorkspaceFromFirestore,
} from './services/firestoreWorkspace';
import type { BusyWindow } from './utils/slotEngine';
import { BookingView } from './components/BookingView';
import { AppointmentsView } from './components/AppointmentsView';
import { AvailabilityView } from './components/AvailabilityView';
import { TemplatesView } from './components/TemplatesView';
import { IntegrationsView } from './components/IntegrationsView';
import { buildShareableBookingLink } from './utils/calendarLinks';

type ActiveTab = 'book' | 'appointments' | 'availability' | 'templates' | 'integrations';

export default function App() {
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null);
  const [busyWindows, setBusyWindows] = useState<BusyWindow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('book');
  const [initialSlug, setInitialSlug] = useState<string | null>(null);
  const [sharedHostId, setSharedHostId] = useState<string | null>(null);
  const [copiedHeaderLink, setCopiedHeaderLink] = useState<boolean>(false);

  const [authReady, setAuthReady] = useState<boolean>(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [isHostOwner, setIsHostOwner] = useState<boolean>(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const bookSlug = params.get('book');
    const hostParam = params.get('host');
    if (hostParam) {
      setSharedHostId(hostParam);
    }
    if (bookSlug) {
      setInitialSlug(bookSlug);
      setActiveTab('book');
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const activeFirestoreHostId = sharedHostId || currentUser?.uid || null;

  const fetchWorkspace = useCallback(async () => {
    if (!authReady) return;
    setLoading(true);
    try {
      if (activeFirestoreHostId) {
        if (currentUser && activeFirestoreHostId === currentUser.uid) {
          await ensureHostInitialized(currentUser);
        }
        const result = await loadWorkspaceFromFirestore(activeFirestoreHostId);
        setWorkspace(result.workspace);
        setBusyWindows(result.busyWindows);
        setIsHostOwner(result.isHostOwner);
        setError(null);
        return;
      }

      const res = await fetch('/api/workspace');
      if (!res.ok) {
        throw new Error('Failed to load workspace data.');
      }
      const data = (await res.json()) as WorkspaceState;
      setWorkspace(data);
      setBusyWindows([]);
      setIsHostOwner(false);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to reach the LetzKnct scheduling service.'
      );
    } finally {
      setLoading(false);
    }
  }, [authReady, activeFirestoreHostId, currentUser]);

  useEffect(() => {
    fetchWorkspace();
  }, [fetchWorkspace]);

  const handleSignIn = async () => {
    setAuthBusy(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setSharedHostId(null);
  };

  const handleCopyPrimaryLink = async () => {
    const defaultSlug =
      workspace?.templates.find((t) => t.isActive)?.slug ||
      workspace?.host.handle ||
      'discovery-30';
    try {
      await navigator.clipboard.writeText(
        buildShareableBookingLink(defaultSlug, activeFirestoreHostId)
      );
      setCopiedHeaderLink(true);
      setTimeout(() => setCopiedHeaderLink(false), 1800);
    } catch {
      setCopiedHeaderLink(false);
    }
  };

  const requiresHostSignInForTab =
    activeTab !== 'book' && (!currentUser || (sharedHostId && sharedHostId !== currentUser.uid));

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
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-6 py-6 space-y-6">
        {/* Account & Firestore Cloud Persistence Bar */}
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {currentUser ? (
            <>
              <div className="text-xs text-slate-600">
                Signed in as{' '}
                <span className="font-semibold text-slate-900">
                  {currentUser.displayName || currentUser.email}
                </span>{' '}
                · Cloud persistence active in Firestore
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {sharedHostId && sharedHostId !== currentUser.uid && (
                  <button
                    type="button"
                    onClick={() => setSharedHostId(null)}
                    className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    Switch to My Calendar
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign out</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="text-xs text-slate-600">
                {sharedHostId
                  ? 'Viewing a shared Firestore booking link. Sign in with Google to manage your own calendar.'
                  : 'Sign in with Google to save your LetzKnct calendar, templates, and appointments in Firebase Firestore.'}
              </div>
              <button
                type="button"
                disabled={authBusy}
                onClick={handleSignIn}
                className="inline-flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>{authBusy ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
            </>
          )}
        </div>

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
        ) : requiresHostSignInForTab && sharedHostId ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Host Sign-In Required
            </h2>
            <p className="text-sm text-slate-600">
              You are currently viewing a shared booking page. Switch to your own calendar or sign
              in as the host to manage appointments, availability, and reminders.
            </p>
            <button
              type="button"
              onClick={() => setSharedHostId(null)}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg cursor-pointer"
            >
              Open My Calendar
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'book' && (
              <BookingView
                workspace={workspace}
                initialTemplateSlug={initialSlug}
                firestoreHostId={activeFirestoreHostId}
                busyWindows={busyWindows}
                onAppointmentCreated={fetchWorkspace}
              />
            )}
            {activeTab === 'appointments' && (
              <AppointmentsView
                workspace={workspace}
                firestoreHostId={isHostOwner ? activeFirestoreHostId : null}
                onRefresh={fetchWorkspace}
              />
            )}
            {activeTab === 'availability' && (
              <AvailabilityView
                workspace={workspace}
                firestoreHostId={isHostOwner ? activeFirestoreHostId : null}
                onRefresh={fetchWorkspace}
              />
            )}
            {activeTab === 'templates' && (
              <TemplatesView
                workspace={workspace}
                firestoreHostId={isHostOwner ? activeFirestoreHostId : null}
                onRefresh={fetchWorkspace}
                onOpenBookingTemplate={(slug) => {
                  setInitialSlug(slug);
                  setActiveTab('book');
                }}
              />
            )}
            {activeTab === 'integrations' && (
              <IntegrationsView
                workspace={workspace}
                firestoreHostId={isHostOwner ? activeFirestoreHostId : null}
                onRefresh={fetchWorkspace}
              />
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
