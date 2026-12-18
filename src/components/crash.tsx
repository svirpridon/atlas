import { Component, ReactNode } from "react";

const ISSUES = "https://github.com/svirpridon/atlas/issues";

interface State {
  error: Error | null;
  // The link that was open when it went wrong.
  hash: string;
}

// What's shown instead of the builder when drawing it throws. The build's link is still in the
// address bar, so nothing is lost; going to another build (Back, or another link) tries again.
export default class CrashPage extends Component<{ children: ReactNode }, State> {
  state: State = { error: null, hash: "" };

  static getDerivedStateFromError(error: Error): State {
    return { error, hash: window.location.hash };
  }

  componentDidMount() {
    window.addEventListener("hashchange", this.retry);
  }

  componentWillUnmount() {
    window.removeEventListener("hashchange", this.retry);
  }

  retry = () => {
    if (this.state.error && window.location.hash !== this.state.hash) {
      this.setState({ error: null });
    }
  };

  render() {
    const { error } = this.state;
    if (!error) {
      return this.props.children;
    }
    return (
      <main className="crash">
        <div className="notice">
          <h2>Something went wrong showing this build</h2>
          <p>
            The build isn&apos;t lost: its link is still in the address bar, to bookmark or send on. Going back, or
            opening another build&apos;s link, tries again.
          </p>
          <p>
            Please{" "}
            <a href={ISSUES} target="_blank" rel="noreferrer">
              report it
            </a>
            , with the link, so it can be fixed.
          </p>
          <details>
            <summary>What went wrong</summary>
            <pre>{error.message}</pre>
          </details>
          <a className="notice-button" href={window.location.pathname}>
            Start a new build
          </a>
        </div>
      </main>
    );
  }
}
