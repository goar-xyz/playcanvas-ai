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

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('PlayCanvas UI ErrorBoundary caught:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen w-full bg-[#111318] text-[#F5F7FA] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#1A1D25] p-6 text-center">
          <h1 className="font-display text-xl font-bold text-white">Something went wrong</h1>
          <p className="text-xs text-[#9AA4B8] mt-2 leading-relaxed break-words">
            {this.state.message.slice(0, 240)}
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, message: '' });
              window.location.reload();
            }}
            className="mt-5 min-h-[44px] px-5 rounded-xl bg-[#FACC15] hover:bg-[#FDE047] text-[#14161D] font-semibold text-sm cursor-pointer"
          >
            Reload PlayCanvas
          </button>
        </div>
      </div>
    );
  }
}
