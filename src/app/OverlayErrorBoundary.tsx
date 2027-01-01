import { Component, type ErrorInfo, type ReactNode } from 'react';

interface OverlayErrorBoundaryProps {
  children: ReactNode;
  fallbackLabel: string;
  dismissLabel: string;
  onReset?: () => void;
}

interface OverlayErrorBoundaryState {
  hasError: boolean;
}

/**
 * Isolates lazy overlay failures (QuickActionsDrawer, SearchPalette) so an
 * unexpected runtime error can never white-screen the main application shell.
 */
export class OverlayErrorBoundary extends Component<
  OverlayErrorBoundaryProps,
  OverlayErrorBoundaryState
> {
  state: OverlayErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): OverlayErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Overlay boundary caught error:', error, info.componentStack);
  }

  private handleDismiss = () => {
    this.setState({ hasError: false });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return (
      <div
        role="alert"
        className="fixed bottom-24 left-4 right-4 z-50 mx-auto max-w-md rounded-2xl border border-accent bg-surface p-3.5 shadow-lg flex items-center justify-between gap-3"
      >
        <p className="text-xs text-fg break-words">{this.props.fallbackLabel}</p>
        <button
          type="button"
          onClick={this.handleDismiss}
          className="min-h-[44px] px-3 rounded-xl border border-line bg-raised text-xs font-medium text-fg shrink-0 cursor-pointer"
        >
          {this.props.dismissLabel}
        </button>
      </div>
    );
  }
}
