import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const raw = error instanceof Error ? error.message : String(error);
    let friendly = 'Something went wrong while loading this view.';
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      if (parsed?.error) {
        friendly = parsed.error.includes('Missing or insufficient permissions')
          ? 'You do not have permission to perform this action. Please sign in with an authorized admin account.'
          : parsed.error;
      }
    } catch {
      if (raw) friendly = raw;
    }
    return { hasError: true, message: friendly };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-secondary text-on-secondary flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-surface text-on-surface rounded-xl p-6 shadow-lg flex flex-col items-center gap-4 text-center">
            <h1 className="font-headline text-headline-md text-secondary uppercase">
              Flavorist Notice
            </h1>
            <p className="font-body text-body-md text-outline">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-proto bg-primary text-on-primary font-label text-label-lg px-6 py-2.5 rounded-full cursor-pointer hover:bg-flame-yellow"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
