import { Component } from "react";

/**
 * Top-level boundary: friendly, token-styled fallback with reload.
 * Uses inline CSS variables so it still renders if utility classes fail to load.
 * Pass a changing `resetKey` (e.g. pathname) to recover on navigation.
 */
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("Unhandled UI error:", error, info?.componentStack);
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        role="alert"
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          background: "var(--bg, #f5f7fa)",
          color: "var(--ink, #0e1a2b)",
          fontFamily: "var(--font-primary, system-ui, sans-serif)",
        }}
      >
        <div
          style={{
            maxWidth: 440,
            textAlign: "center",
            padding: 32,
            borderRadius: 16,
            background: "var(--surface, #fff)",
            border: "1px solid var(--line, #dde4ed)",
          }}
        >
          <h1 style={{ fontSize: 22, margin: "0 0 8px", fontWeight: 700 }}>Something went wrong</h1>
          <p style={{ margin: "0 0 20px", color: "var(--ink-2, #374559)", lineHeight: 1.5 }}>
            An unexpected error stopped this page from loading. Reloading usually fixes it.
          </p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: "10px 20px",
                borderRadius: 10,
                border: 0,
                cursor: "pointer",
                fontWeight: 600,
                fontSize: 15,
                background: "var(--brand-solid, #1b6fd0)",
                color: "var(--on-brand, #fff)",
              }}
            >
              Reload page
            </button>
            <a
              href="/"
              style={{
                padding: "10px 20px",
                borderRadius: 10,
                fontWeight: 600,
                fontSize: 15,
                textDecoration: "none",
                border: "1px solid var(--line-strong, #c2cddb)",
                color: "var(--ink, #0e1a2b)",
              }}
            >
              Go home
            </a>
          </div>
        </div>
      </div>
    );
  }
}
