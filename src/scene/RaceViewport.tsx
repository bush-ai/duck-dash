import { Canvas, useFrame } from '@react-three/fiber'
import { memo, Suspense, useRef } from 'react'
import type { RefObject } from 'react'
import { Group, Vector3, Vector4 } from 'three'
import type { Race } from '../race/race'
import { GraphicsBoundary } from './GraphicsBoundary'
import { RacerModel } from './models'
import { River } from './River'

const lanes = [0, 1, 2, 3, 4]
const previewNames = ['Jerry', '', '', '', '']
const previewX = [0, -0.7, 0.6, 1.9, 2.55]
const laneZ = (lane: number) => 1.9 - lane * 1.83

type View = 'ready' | 'countdown' | 'racing' | 'paused' | 'finishing' | 'results'
type LabelRefs = RefObject<(HTMLSpanElement | null)[]>

const Pack = memo(function Pack({
  race, view, labels, panel, onReady,
}: {
  race: RefObject<Race | null>
  view: View
  labels: LabelRefs
  panel: RefObject<HTMLDivElement | null>
  onReady: () => void
}) {
  const groups = useRef<(Group | null)[]>([])
  const memory = useRef({
    hulls: lanes.map(() => new Vector4()),
    filteredX: lanes.map(() => 0),
    previous: null as Race | null,
    view: null as View | null,
    camera: new Vector3(),
    target: new Vector3(),
    point: new Vector3(),
    tagPositions: lanes.map(() => ({ x: 0, y: 0, halfWidth: 0, visible: false })),
    seconds: 0,
    lastMetrics: -1,
    ready: false,
  })
  const length = race.current ? Math.max(8, race.current.story.text.length * 0.4) : 100

  useFrame(({ camera, gl, size }, rawDelta) => {
    const state = memory.current
    const dt = Math.min(rawDelta, 0.05)
    const snapshot = race.current?.snapshot(performance.now())
    const reset = state.previous !== race.current || state.view === null
    const resultsPose = view === 'results' || view === 'finishing'
    const motion = view !== 'paused'
    const extent = snapshot ? Math.max(8, snapshot.story.text.length * 0.4) : 100
    if (motion) state.seconds += dt
    const smoothing = reset ? 1 : 1 - Math.exp(-11 * dt)
    let playerX = 0

    for (const lane of lanes) {
      const racer = snapshot?.racers.find(entry => entry.lane === lane)
      const position = racer ? racer.progress * extent : previewX[lane]
      const model = groups.current[lane]!
      model.visible = lane === 0 || !resultsPose
      const hull = state.hulls[lane]
      const blend = reset ? 1 : motion ? smoothing : 0
      state.filteredX[lane] += (position - state.filteredX[lane]) * blend
      const shift = (state.filteredX[lane] - model.position.x) * blend
      model.position.x += shift
      hull.z += ((reset ? 0 : Math.min(1, shift / Math.max(dt, 0.001) / 3)) - hull.z) * (reset ? 1 : motion ? 1 - Math.exp(-4 * dt) : 0)
      model.position.y = 0.025 + 0.028 * Math.sin(state.seconds * 2.5 + lane * 1.4)
      model.position.z = laneZ(lane)
      model.rotation.z = 0.025 * Math.sin(state.seconds * 2 + lane * 0.9) + hull.z * 0.045
      hull.set(model.position.x, model.position.z, hull.z, model.visible ? 1 : 0)
      if (lane === 0) playerX = model.position.x
    }

    const narrow = size.width / size.height < 1.55
    const viewport = panel.current
    const focusX = view === 'ready' ? -2.1 : playerX + (narrow ? 0.28 : 1.85)
    const nextCamera = resultsPose
      ? state.point.set(extent + 3.25, 1.85, 5.15)
      : state.point.set(focusX + (narrow ? 5.55 : 4.8), narrow ? 4.2 : 3.12, narrow ? 9.6 : 7.15)
    const cut = reset || (state.view !== view && (view === 'ready' || view === 'countdown'))
    const cameraEase = cut ? 1 : motion ? 1 - Math.exp(-(resultsPose ? 5.3 : 3.6) * dt) : 0
    state.camera.lerp(nextCamera, cameraEase)
    const nextTarget = resultsPose ? state.point.set(extent, 0.79, laneZ(0)) : state.point.set(focusX, 1.18, -1.45)
    state.target.lerp(nextTarget, cameraEase)
    camera.position.copy(state.camera)
    camera.lookAt(state.target)
    camera.updateMatrixWorld()

    for (const lane of lanes) {
      const tag = labels.current[lane]
      const placed = state.tagPositions[lane]
      placed.visible = false
      if (!tag || resultsPose || !snapshot && lane !== 0) continue
      const model = groups.current[lane]!
      const racer = snapshot?.racers.find(entry => entry.lane === lane)
      state.point.set(model.position.x, model.position.y + (lane === 0 ? 1.97 : 1.02), model.position.z)
      state.point.project(camera)
      const px = (state.point.x * 0.5 + 0.5) * size.width
      const py = (-state.point.y * 0.5 + 0.5) * size.height
      const edge = px < 55 ? 'left' : px > size.width - 55 ? 'right' : ''
      const x = Math.max(53, Math.min(size.width - 53, px))
      const name = racer?.name ?? previewNames[lane]
      const text = edge === 'left' ? '‹ ' + name : edge === 'right' ? name + ' ›' : name
      const preferredY = edge ? 83 + lane * 26 : Math.max(57, Math.min(size.height - 24, py))
      const halfWidth = Math.min(55, 8 + text.length * 3.8)
      let y = preferredY
      for (const offset of [0, -24, 24, -48, 48, -72, 72, -96, 96]) {
        const candidate = preferredY + offset
        if (candidate < 57 || candidate > size.height - 24) continue
        const overlaps = state.tagPositions.some((other, index) => index < lane && other.visible
          && Math.abs(other.x - x) < other.halfWidth + halfWidth + 4 && Math.abs(other.y - candidate) < 24)
        if (!overlaps) { y = candidate; break }
      }
      Object.assign(placed, { x, y, halfWidth, visible: true })
      tag.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-50%)'
      if (tag.textContent !== text) tag.textContent = text
    }

    if (state.seconds - state.lastMetrics > 0.45 && gl.info.render.calls > 0) {
      if (viewport) {
        viewport.dataset.drawCalls = String(gl.info.render.calls)
        viewport.dataset.triangles = String(gl.info.render.triangles)
      }
      state.lastMetrics = state.seconds
      if (!state.ready) {
        state.ready = true
        onReady()
      }
    }
    state.previous = race.current
    state.view = view
  })

  return (
    <>
      <fog attach="fog" args={['#98627d', 32, 118]} />
      <hemisphereLight args={['#ffe5dc', '#304477', 1.5]} />
      <directionalLight color="#ffe5bc" position={[3, 8, -4]} intensity={2.55} />
      <directionalLight color="#57d9f4" position={[-4, 3, 6]} intensity={1.25} />
      <directionalLight color="#f56fae" position={[-1, 2, -6]} intensity={1.65} />
      <River length={length} animate={view !== 'paused'} lineup={view !== 'ready'} hulls={memory.current.hulls} />
      {lanes.map(lane => (
        <group key={lane}>
          <group ref={node => { groups.current[lane] = node }} position={[previewX[lane], 0, laneZ(lane)]}>
            <RacerModel rider={lane === 0} />
          </group>
        </group>
      ))}
    </>
  )
})

export function RaceViewport({
  race, view, onReady, onContextLoss, children,
}: {
  race: RefObject<Race | null>
  view: View
  onReady: () => void
  onContextLoss: () => void
  children?: React.ReactNode
}) {
  const panel = useRef<HTMLDivElement>(null)
  const labels = useRef<(HTMLSpanElement | null)[]>([])
  const track = view !== 'finishing' && view !== 'results'

  return (
    <div ref={panel} className="race-viewport" aria-label="3D Jerry’s Duck Derby river" data-testid="race-viewport">
      <div className="skyline" aria-hidden="true"><i /><em className="cloud cloud-one" /><em className="cloud cloud-two" /><em className="cloud cloud-three" /><b /><span /></div>
      <GraphicsBoundary>
        <Canvas
          dpr={[1, 1.5]}
          camera={{ fov: 40, near: 0.08, far: 180, position: [8, 5, 13] }}
          fallback={<p className="graphics-error" role="alert">WebGL2 is needed to display the race.</p>}
          onCreated={({ gl }) => {
            const canvas = gl.domElement
            canvas.addEventListener('webglcontextlost', event => {
              event.preventDefault()
              onContextLoss()
            })
            canvas.addEventListener('webglcontextrestored', onReady)
          }}
        >
          <Suspense fallback={null}>
            <Pack race={race} view={view} labels={labels} panel={panel} onReady={onReady} />
          </Suspense>
        </Canvas>
      </GraphicsBoundary>
      {track && (
        <div className="racer-labels" aria-hidden="true">
          {lanes.map(lane => (lane === 0 || view !== 'ready') && (
            <span className={lane === 0 ? 'racer-tag player-tag' : 'racer-tag'} key={lane}
              ref={element => { labels.current[lane] = element }} />
          ))}
        </div>
      )}
      {children}
    </div>
  )
}
