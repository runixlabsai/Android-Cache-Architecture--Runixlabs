import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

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

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected runtime exception.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Mímir_Cache ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#020502] text-white font-mono flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#071109] border border-[#ef4444]/60 rounded-lg p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-[#ff3333] font-semibold text-sm">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>Application Runtime Recovery</span>
            </div>
            <p className="text-xs text-[#d1fae5] leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="px-4 py-2 text-xs font-semibold rounded-md bg-[#00ff66] text-black hover:bg-[#39ff14] inline-flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
