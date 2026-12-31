import { Component } from 'react'
import type { ReactNode } from 'react'

export class GraphicsBoundary extends Component<{ children: ReactNode }, { detail: string }> {
  state = { detail: '' }
  static getDerivedStateFromError(error: unknown) {
    return { detail: error instanceof Error ? error.message : String(error) }
  }
  render() {
    return this.state.detail
      ? <div className="graphics-error" role="alert">
          Jerry’s Duck Derby could not load the 3D scene. Check WebGL2 support and reload.
          <small>{this.state.detail}</small>
        </div>
      : this.props.children
  }
}
