import './utils/pwaInstall';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initServiceWorkerOnLoad } from './utils/swRegister';

interface ErrorBoundaryState {
  error: Error | null;
  componentStack: string;
}

class RootErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null, componentStack: '' };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    this.setState({ error, componentStack: info.componentStack ?? '' });
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div
          role="alert"
          className="min-h-[100dvh] w-full bg-[#0E1210] text-[#EFECE4] p-5 font-mono text-xs overflow-auto"
        >
          <div className="mx-auto max-w-[480px] rounded-2xl border-2 border-[#EFECE4] bg-[#161B18] p-4 space-y-3">
            <h1 className="text-sm font-bold text-[#EFECE4]">Terracast Runtime Error</h1>
            <p className="text-[#EFECE4] break-words">
              {this.state.error.name}: {this.state.error.message}
            </p>
            {this.state.error.stack && (
              <pre className="whitespace-pre-wrap break-words rounded-lg border border-[#2C3630] bg-[#0C0F0D] p-3 text-[11px] text-[#CBD3C9] overflow-x-auto">
                {this.state.error.stack}
              </pre>
            )}
            {this.state.componentStack && (
              <pre className="whitespace-pre-wrap break-words rounded-lg border border-[#2C3630] bg-[#0C0F0D] p-3 text-[11px] text-[#A8B0A6] overflow-x-auto">
                {this.state.componentStack}
              </pre>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl border-2 border-[#EFECE4] bg-[#EFECE4] px-4 text-xs font-bold text-[#131715]"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

initServiceWorkerOnLoad();

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>
);
