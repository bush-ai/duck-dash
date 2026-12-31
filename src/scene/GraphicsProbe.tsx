import { Canvas, useFrame } from '@react-three/fiber'
import { Component, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Mesh } from 'three'
import { createProbeMotion } from './motion'
import type { ProbeMotion } from './motion'

interface ProbeResult {
  mode: ProbeMotion['mode']
  fallbackReason?: string
  webgl: string
  drawCalls: number
  initialHeight: number
  height: number
}

const STEP = 1 / 60

function ProbeMesh({ motion, report }: { motion: ProbeMotion; report: (result: ProbeResult) => void }) {
  const mesh = useRef<Mesh>(null)
  const probe = useRef({ debt: 0, elapsed: 0, height: 1, reported: false })
  useFrame(({ gl }, delta) => {
    if (!mesh.current) return
    const frame = probe.current
    frame.debt = Math.min(frame.debt + delta, 4 * STEP)
    while (frame.debt >= STEP) {
      frame.height = motion.step(STEP)
      frame.elapsed += STEP
      frame.debt -= STEP
    }
    mesh.current.position.y = frame.height
    if (!frame.reported && frame.elapsed >= 0.25 && gl.info.render.calls > 0) {
      const context = gl.getContext()
      frame.reported = true
      report({
        mode: motion.mode, fallbackReason: motion.fallbackReason,
        webgl: context.getParameter(context.VERSION) as string,
        drawCalls: gl.info.render.calls, initialHeight: 1, height: frame.height,
      })
    }
  })
  return (
    <mesh ref={mesh} position-y={1} rotation={[0.35, 0.5, 0.15]}>
      <icosahedronGeometry args={[0.48, 1]} />
      <meshStandardMaterial color="#fbbb18" roughness={0.38} />
    </mesh>
  )
}

class GraphicsBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  render() {
    return this.state.error
      ? <p role="alert">WebGL2 could not start. Enable browser graphics acceleration, then reload.</p>
      : this.props.children
  }
}

export function GraphicsProbe() {
  const [motion, setMotion] = useState<ProbeMotion>()
  const [result, setResult] = useState<ProbeResult>()
  useEffect(() => {
    let active = true
    let current: ProbeMotion | undefined
    void createProbeMotion().then(created => {
      current = created
      if (active) setMotion(created)
      else created.dispose()
    })
    return () => {
      active = false
      current?.dispose()
    }
  }, [])

  return (
    <section aria-labelledby="graphics-title">
      <h2 id="graphics-title">Graphics and motion</h2>
      {motion && (
        <div className="viewport">
          <GraphicsBoundary>
            <Canvas
              dpr={1} camera={{ position: [0, 1.6, 4], fov: 40 }}
              fallback={<p role="alert">WebGL2 is unavailable in this browser.</p>}
            >
              <color attach="background" args={['#101b32']} />
              <ambientLight intensity={0.65} />
              <directionalLight position={[3, 4, 2]} intensity={2.4} />
              <ProbeMesh motion={motion} report={setResult} />
            </Canvas>
          </GraphicsBoundary>
        </div>
      )}
      <p role="status" data-testid="motion-status">
        {result ? result.webgl + ' · ' + result.mode : 'Starting graphics and motion…'}
      </p>
      {result && (
        <p data-testid="motion-reading" data-height={result.height} data-draw-calls={result.drawCalls}>
          Mesh height after stepping {result.initialHeight.toFixed(2)} → {result.height.toFixed(2)}
        </p>
      )}
      {result?.fallbackReason && <p>Rapier could not initialize. {result.fallbackReason}</p>}
    </section>
  )
}
