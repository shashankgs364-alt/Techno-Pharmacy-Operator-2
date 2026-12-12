import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { getReadableErrorMessage } from '../firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  error: unknown;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { hasError: true, error };
  }

  override componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('Unhandled application error:', error, info);
  }

  override render(): React.ReactNode {
    if (this.state.hasError) {
      const message = getReadableErrorMessage(
        this.state.error,
        'An unexpected error occurred while loading Techno Pharmacy Rider.'
      );

      return (
        <div className="min-h-screen bg-[#F6F8F7] flex items-center justify-center p-5">
          <div className="w-full max-w-md bg-white rounded-3xl border border-red-200 p-6 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-red-50 flex items-center justify-center text-red-600 mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 mb-2">
              Unable to load screen
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed mb-6 break-words">
              {message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reload app</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
