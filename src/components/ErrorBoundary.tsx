import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
  resetKey?: string;
  label?: string;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): State {
    const message = error instanceof Error ? error.message : 'Ett oväntat fel inträffade.';
    return { hasError: true, message };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  componentDidUpdate(prevProps: Props) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, message: '' });
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false, message: '' });
  };

  private handleHardReset = () => {
    try {
      if ('caches' in window) {
        caches.keys().then((keys) => keys.forEach((k) => void caches.delete(k)));
      }
    } catch {
      // ignore
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="mx-auto my-8 max-w-md rounded-2xl border border-rose-500/35 bg-[#0e1f40] p-6 text-center space-y-3 shadow-xl">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-400">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <h3 className="text-sm font-extrabold text-white">
          Något gick fel{this.props.label ? ` i ${this.props.label}` : ''}
        </h3>
        <p className="text-xs text-slate-400 break-words">
          {this.state.message || 'Vyn kunde inte visas just nu.'}
        </p>
        <div className="flex items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={this.handleRetry}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Försök igen
          </button>
          <button
            type="button"
            onClick={this.handleHardReset}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#244075] bg-[#060f21] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Ladda om app
          </button>
        </div>
      </div>
    );
  }
}
