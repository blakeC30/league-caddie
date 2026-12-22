import { Component, type ErrorInfo, type ReactNode } from "react";
import { BUTTON, CARD, PAGE_TITLE } from "../styles";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Intentionally silent — avoid exposing stack traces in DevTools.
    // When error reporting (e.g. Sentry) is added, send the error here.
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
          <div className={`${CARD} max-w-md w-full`}>
            <h1 className={PAGE_TITLE}>
              Something went wrong
            </h1>
            <p className="mt-2 mb-5 text-sm text-gray-600">
              Try refreshing the page. If that doesn’t help, go back to the home page.
            </p>
            <button
              onClick={() => {
                this.setState({ hasError: false });
                window.location.href = "/";
              }}
              className={BUTTON}
            >
              Go to home page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
