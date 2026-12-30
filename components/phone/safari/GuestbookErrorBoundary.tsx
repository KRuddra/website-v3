import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { LoadError } from "./GuestbookWall";

interface GuestbookErrorBoundaryProps {
  /** Asked for after the boundary resets, to load the wall again. */
  onRetry: () => void;
  children: ReactNode;
}

interface GuestbookErrorBoundaryState {
  failed: boolean;
}

/** Catches a render error in the wall so one bad entry cannot take down the whole phone page. */
export class GuestbookErrorBoundary extends Component<GuestbookErrorBoundaryProps, GuestbookErrorBoundaryState> {
  state: GuestbookErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): GuestbookErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("The guestbook wall failed to render", error, info.componentStack);
  }

  private retry = (): void => {
    this.setState({ failed: false });
    this.props.onRetry();
  };

  render(): ReactNode {
    if (this.state.failed) return <LoadError onRetry={this.retry} />;
    return this.props.children;
  }
}
