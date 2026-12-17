import { Component, type ReactNode } from 'react'

interface SceneBoundaryProps {
  children: ReactNode
  onError: () => void
}

/** Keeps the trip form usable when WebGL is unavailable. React needs a class for this. */
export class SceneBoundary extends Component<SceneBoundaryProps, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override componentDidCatch() {
    this.props.onError()
  }

  override render() {
    return this.state.failed ? null : this.props.children
  }
}
