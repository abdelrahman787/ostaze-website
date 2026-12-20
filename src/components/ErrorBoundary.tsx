import React, { Component, ErrorInfo, ReactNode } from "react";
import { isChunkLoadError, reloadOnceForFreshVersion } from "@/lib/chunkReload";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  /** An automatic reload for a stale page chunk is under way. */
  reloading: boolean;
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null, reloading: false };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("[OSTAZE] Error Boundary caught:", error, errorInfo);

    // Auto-recover from stale chunk errors after a deploy without showing an
    // intermediate error screen on mobile browsers with aggressive caching.
    // Only once per page per few minutes; after that the error screen below
    // (with its reload button) shows instead of a blank, looping page.
    if (isChunkLoadError(error) && reloadOnceForFreshVersion())
      this.setState({ reloading: true });
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null, reloading: false });
  };

  handleHardReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      if (this.state.reloading)
        return (
          <div className="min-h-screen bg-background" aria-hidden="true" />
        );

      // Class component: no context hook, so read the language the provider set.
      const ar =
        typeof document === "undefined" ||
        document.documentElement.lang !== "en";
      return (
        <div className="min-h-screen flex items-center justify-center bg-background p-6">
          <div className="max-w-md text-center animate-fade-in">
            <div className="w-16 h-16 rounded-2xl bg-destructive/10 text-destructive flex items-center justify-center mx-auto mb-4 text-2xl">
              ⚠️
            </div>
            <h1 className="text-2xl font-extrabold text-foreground mb-2">
              {ar ? "حدث خطأ غير متوقع" : "Something went wrong"}
            </h1>
            <p className="text-muted-foreground mb-6 text-sm">
              {ar
                ? "نعتذر عن هذا الخطأ. يرجى المحاولة مرة أخرى."
                : "Sorry about that. Please try again."}
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                onClick={this.handleReset}
                className="bg-secondary text-secondary-foreground px-5 py-3 rounded-xl font-bold transition-all hover:opacity-90"
              >
                {ar ? "إعادة المحاولة" : "Try again"}
              </button>
              <button
                onClick={this.handleHardReload}
                className="bg-primary text-primary-foreground px-5 py-3 rounded-xl font-bold transition-all hover:opacity-90"
              >
                {ar ? "تحديث الصفحة" : "Reload page"}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
