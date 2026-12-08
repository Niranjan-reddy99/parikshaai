import React, { Component } from 'react';
import { AlertCircle } from 'lucide-react';
import { phCaptureException } from '../../lib/posthog';
import { C } from '../../lib/tokens';

// A page file that could not be downloaded, which almost always means the site
// was updated while this tab was open. Reloading fixes it.
export function isUpdateError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /dynamically imported module|Importing a module script failed|Unable to preload CSS|error loading dynamically imported module/i.test(message);
}

export class ErrorBoundary extends Component<{ children: React.ReactNode }, { hasError: boolean; error: any }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    // getDerivedStateFromError only updates render state — PostHog's exception
    // autocapture never sees React render errors since this boundary catches
    // them before they reach window.onerror. Report explicitly so a crash here
    // (the worst case: a blank/broken screen) is actually visible in PostHog.
    phCaptureException(error, { componentStack: errorInfo.componentStack });
  }

  render() {
    if (this.state.hasError) return (
      <div data-nosnippet className="min-h-screen flex items-center justify-center p-4" style={{ background: C.bg }}>
        <div className="max-w-md w-full glass-panel rounded-3xl p-8 text-center">
          <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-4" />
          <h1 className="text-xl font-bold mb-2" style={{ color: C.text }}>
            {isUpdateError(this.state.error) ? 'ParikshaGPT was updated' : 'Something went wrong'}
          </h1>
          <p className="mb-6 text-sm" style={{ color: C.textSec }}>
            {isUpdateError(this.state.error)
              ? 'A new version is ready. Tap Reload to continue where you left off.'
              : 'Please tap Reload. If this keeps happening, tell us from the Contact page.'}
          </p>
          <button onClick={() => window.location.reload()} className="w-full py-3 text-white rounded-xl font-medium" style={{ background: C.accent }}>Reload</button>
        </div>
      </div>
    );
    return this.props.children;
  }
}
