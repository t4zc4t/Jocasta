import { Component, type ReactNode } from "react";

type Props = { children: ReactNode };

// a map that can't start, like in a browser without WebGL, only drops its
// own card to one line instead of taking the whole page down with it
export default class MapGuard extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <p className="map-failed">The map can't be drawn in this browser.</p>;
    }
    return this.props.children;
  }
}
