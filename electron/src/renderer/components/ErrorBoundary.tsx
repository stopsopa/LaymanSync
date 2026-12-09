import { Component, type ErrorInfo, type ReactNode } from "react";
import { configManager } from "../tools/ConfigManager";

type Props = { children: ReactNode };
type State = { error: Error | null };

/**
 * Last line of defence: if rendering throws (e.g. because of unexpected config content)
 * show the error instead of a blank window and let the user drop the config file,
 * so the app is not broken on every start.
 */
class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("UI crashed:", error, info.componentStack);
  }

  handleForget = () => {
    configManager.setPath(null);
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    const path = configManager.getPath();

    return (
      <div role="alert" style={{ padding: "24px", color: "#16191f" }}>
        <h3 style={{ color: "#d13212", marginTop: 0 }}>Something went wrong</h3>
        <p>The application could not display the current configuration.</p>
        {path && (
          <p>
            Config file: <code style={{ overflowWrap: "anywhere" }}>{path}</code>
          </p>
        )}
        <pre
          style={{
            background: "#f9f9f9",
            border: "1px solid #ddd",
            padding: "12px",
            whiteSpace: "pre-wrap",
            overflowWrap: "anywhere",
          }}
        >
          {error.message}
        </pre>
        <p style={{ fontSize: "0.9rem", color: "#666" }}>
          "Forget config file" only makes the app stop using this file. The file itself is not modified or deleted.
        </p>
        <button type="button" className="aws-button aws-button-primary" onClick={this.handleForget}>
          Forget config file
        </button>
      </div>
    );
  }
}

export default ErrorBoundary;
