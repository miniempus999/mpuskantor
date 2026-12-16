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
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error),
    };
  }

  componentDidCatch(error: unknown) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#f4efe4] p-6 text-[#1e2230]">
          <div className="max-w-md w-full rounded-2xl border border-[#cfc8b8] bg-[#fffcf5] p-6 shadow-lg space-y-3">
            <h1 className="font-display text-lg font-bold">
              Terjadi Gangguan Tampilan
            </h1>
            <p className="text-xs text-[#5c554b] leading-relaxed">
              Aplikasi mengalami kesalahan tak terduga. Data tersimpan tetap aman; silakan muat ulang halaman.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-[#385747] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2b4538]"
            >
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
