import React, { useState } from 'react';
import { AudioWaveform, FileText, LayoutDashboard, Mic, TrendingUp } from 'lucide-react';
import { AppRoute } from '../types';

interface LayoutShellProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  firstCompletedMeetingId?: string;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export function LayoutShell({
  route,
  onNavigate,
  firstCompletedMeetingId,
  children,
  maxWidthClass = 'max-w-7xl',
}: LayoutShellProps) {
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setEmail('');
    setSubscribed(true);
    window.setTimeout(() => setSubscribed(false), 2400);
  };

  const openSampleDetail = (scrollToIntelligence = false) => {
    if (!firstCompletedMeetingId) {
      onNavigate({ page: 'dashboard' });
      return;
    }
    onNavigate({
      page: 'detail',
      meetingId: firstCompletedMeetingId,
      scrollToIntelligence,
    });
  };

  const isDashboard = route.page === 'dashboard';
  const isRecord = route.page === 'record';

  return (
    <div className="relative overflow-x-hidden bg-light-surface text-light-on-background font-body min-h-screen flex flex-col">
      {/* Subtle architectural vertical guides & organic corner accents */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 grid grid-cols-2 sm:grid-cols-4 gap-0">
          <div className="border-l border-dashed border-light-outline-variant/70 h-full" />
          <div className="border-l border-dashed border-light-outline-variant/70 h-full hidden sm:block" />
          <div className="border-l border-dashed border-light-outline-variant/70 h-full hidden sm:block" />
          <div className="border-l border-r border-dashed border-light-outline-variant/70 h-full" />
        </div>

        <svg
          className="hidden md:block absolute -top-12 -right-16 w-80 h-80 opacity-70"
          viewBox="0 0 320 320"
          fill="none"
        >
          <path
            d="M220 20C278 28 310 88 300 154C290 220 236 276 168 272C100 268 48 206 60 140C72 74 162 12 220 20Z"
            fill="#FEF3C7"
          />
          <path
            d="M180 68C224 72 262 110 256 156C250 202 204 232 160 224"
            stroke="#F59E0B"
            strokeWidth="2"
            strokeDasharray="5 5"
          />
        </svg>

        <svg
          className="hidden md:block absolute top-80 -left-16 w-64 h-64 opacity-80"
          viewBox="0 0 260 260"
          fill="none"
        >
          <path
            d="M40 70C95 30 185 52 205 112C225 172 175 232 110 225C45 218 -15 110 40 70Z"
            fill="#DCFCE7"
          />
          <path
            d="M115 44C165 44 212 82 216 132"
            stroke="#18181B"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>

        {!isRecord && (
          <svg
            className="hidden md:block absolute bottom-12 -right-10 w-72 h-72 opacity-80"
            viewBox="0 0 280 280"
            fill="none"
          >
            <circle cx="195" cy="195" r="78" fill="#DBEAFE" />
            <path
              d="M90 220C115 170 165 145 220 150"
              stroke="#1D4ED8"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray="4 6"
            />
          </svg>
        )}
      </div>

      {/* Global Top Navbar */}
      <header className="sticky top-0 z-30 bg-light-surface/95 backdrop-blur-sm border-b border-light-outline-variant">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigate({ page: 'dashboard' })}
            className="flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary rounded-lg shrink-0 whitespace-nowrap cursor-pointer"
          >
            <span className="w-9 h-9 rounded-lg bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
              <AudioWaveform className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="font-headline text-title-lg text-light-on-surface tracking-tight whitespace-nowrap">
              Meeting Intelligence
            </span>
          </button>

          <nav aria-label="Primary navigation" className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate({ page: 'dashboard' })}
              aria-current={isDashboard ? 'page' : undefined}
              className={`px-3 py-2 rounded-lg font-label text-label-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary ${
                isDashboard
                  ? 'bg-light-surface-container text-light-on-surface'
                  : 'text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low'
              }`}
            >
              Dashboard
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`relative z-10 flex-1 ${maxWidthClass} w-full mx-auto px-4 sm:px-6 py-8 flex flex-col gap-8`}
      >
        {children}
      </main>

      {/* Global Footer */}
      <footer className="relative z-10 bg-light-primary text-light-on-primary overflow-hidden mt-8 border-t border-light-outline-variant">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 grid grid-cols-2 sm:grid-cols-4 gap-0">
            <div className="border-l border-dashed border-white/10 h-full" />
            <div className="border-l border-dashed border-white/10 h-full hidden sm:block" />
            <div className="border-l border-dashed border-white/10 h-full hidden sm:block" />
            <div className="border-l border-r border-dashed border-white/10 h-full" />
          </div>
          <svg
            className="hidden md:block absolute -bottom-12 -left-12 w-56 h-56 opacity-90"
            viewBox="0 0 220 220"
            fill="none"
          >
            <path
              d="M24 58C72 20 156 38 176 96C196 154 146 208 82 202C18 196 -24 96 24 58Z"
              fill="#60A5FA"
            />
          </svg>
          <svg
            className="hidden md:block absolute -top-10 -right-10 w-52 h-52 opacity-90"
            viewBox="0 0 220 220"
            fill="none"
          >
            <path
              d="M160 18C200 30 218 82 202 128C186 174 134 202 90 186C46 170 28 118 52 72C76 26 120 6 160 18Z"
              fill="#FDE047"
            />
          </svg>
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-8 pb-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-8">
            <button
              type="button"
              onClick={() => onNavigate({ page: 'dashboard' })}
              className="inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-lg w-fit cursor-pointer whitespace-nowrap"
            >
              <span className="w-9 h-9 rounded-lg bg-light-surface text-light-primary flex items-center justify-center shrink-0">
                <AudioWaveform className="w-5 h-5" aria-hidden="true" />
              </span>
              <span className="font-headline text-title-lg text-light-on-primary tracking-tight">
                Meeting Intelligence
              </span>
            </button>

            <form
              onSubmit={handleSubscribe}
              className="bg-light-surface rounded-xl p-1.5 flex items-center gap-2 w-full md:w-auto md:min-w-[380px] shadow-sm"
            >
              <label htmlFor="footer-email-input" className="sr-only">
                Email address for release updates
              </label>
              <input
                id="footer-email-input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email for updates"
                className="flex-1 min-w-0 bg-transparent border-0 px-3 py-1.5 font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:ring-0 focus:outline-none"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-light-primary text-light-on-primary hover:bg-light-secondary font-label text-label-md whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                {subscribed ? 'Subscribed' : 'Get Updates'}
              </button>
            </form>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pb-8">
            <div className="flex flex-col gap-2">
              <h2 className="font-headline text-title-md text-light-on-primary">Platform</h2>
              <ul className="flex flex-col gap-1">
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'dashboard' })}
                    className="font-body text-body-md text-white/75 hover:text-white transition-colors cursor-pointer"
                  >
                    Meeting Dashboard
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onNavigate({ page: 'record' })}
                    className="font-body text-body-md text-white/75 hover:text-white transition-colors cursor-pointer"
                  >
                    Record Live Meeting
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openSampleDetail(false)}
                    className="font-body text-body-md text-white/75 hover:text-white transition-colors cursor-pointer"
                  >
                    Sample Meeting Detail
                  </button>
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-2">
              <h2 className="font-headline text-title-md text-light-on-primary">Capabilities</h2>
              <ul className="flex flex-col gap-1 font-body text-body-md text-white/75">
                <li>English Transcription</li>
                <li>Speaker Diarization</li>
                <li>Indian Language Translation</li>
                <li>NLP Insights &amp; Charts</li>
              </ul>
            </div>

            <div className="flex flex-col gap-2">
              <h2 className="font-headline text-title-md text-light-on-primary">Quick Links</h2>
              <a
                href="mailto:support@meetingintelligence.ai"
                className="font-label text-label-lg text-amber-400 hover:underline break-all"
              >
                support@meetingintelligence.ai
              </a>
              <div className="flex items-center gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'dashboard' })}
                  aria-label="Dashboard"
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate({ page: 'record' })}
                  aria-label="Record Live"
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Mic className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => openSampleDetail(false)}
                  aria-label="Transcripts"
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <FileText className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => openSampleDetail(true)}
                  aria-label="Meeting Insights"
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <TrendingUp className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <h2 className="font-headline text-title-md text-light-on-primary">Workflow</h2>
              <p className="font-headline text-title-lg text-amber-400">REST API Ready</p>
              <p className="font-body text-body-sm text-white/70">
                Modular React UI wired for Django REST endpoints &amp; CSRF headers.
              </p>
            </div>
          </div>

          <div className="border-t border-white/10 pt-4 text-center">
            <p className="font-body text-body-sm text-white/60">
              © 2027 Meeting Intelligence. Transcription &amp; Insights Interface.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
