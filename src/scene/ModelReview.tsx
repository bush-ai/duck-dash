import { Canvas, useThree } from '@react-three/fiber'
import { Suspense, useLayoutEffect, useState } from 'react'
import { GraphicsBoundary } from './GraphicsBoundary'
import { RacerModel } from './models'

const views = ['Three-quarter', 'Front', 'Side', 'Rear'] as const
type Angle = typeof views[number]

function StudioCamera({ angle, rider }: { angle: Angle; rider: boolean }) {
  const { camera } = useThree()
  useLayoutEffect(() => {
    const y = rider ? 0.94 : 0.51
    const radius = rider ? 3.75 : 2.83
    const azimuth = { 'Three-quarter': 0.72, Front: 0, Side: -Math.PI / 2, Rear: Math.PI }[angle]
    camera.position.set(Math.cos(azimuth) * radius, y + 0.23, Math.sin(azimuth) * radius)
    camera.lookAt(0, y, 0)
  }, [angle, rider, camera])
  return null
}

export function ModelReview() {
  const [rider, setRider] = useState(false)
  const [angle, setAngle] = useState<Angle>('Three-quarter')
  return (
    <>
      <header className="topbar">
        <a className="wordmark" href={import.meta.env.BASE_URL}><span>Jerry’s</span> <em>Duck Derby</em></a>
        <a className="nav-link" href={import.meta.env.BASE_URL}>Back to race</a>
      </header>
      <main className="model-page">
        <div className="review-title">
          <h1>Model review</h1>
          <p>Phase 2 · Preview each model from four angles under studio lighting.</p>
        </div>
        <div className="review-controls">
          <div className="segmented" aria-label="Model">
            <button aria-pressed={!rider} onClick={() => setRider(false)}>Standard duck</button>
            <button aria-pressed={rider} onClick={() => setRider(true)}>Jerry on duck</button>
          </div>
          <div className="segmented" aria-label="View angle">
            {views.map(view => (
              <button key={view} aria-pressed={angle === view} onClick={() => setAngle(view)}>{view}</button>
            ))}
          </div>
        </div>
        <div className="studio" aria-label={(rider ? 'Jerry on duck' : 'Standard duck') + ' · ' + angle}>
          <GraphicsBoundary>
            <Canvas dpr={[1, 1.5]} camera={{ fov: 34, near: 0.05, far: 50, position: [3, 1, 2] }}>
              <StudioCamera angle={angle} rider={rider} />
              <hemisphereLight args={['#fff4ed', '#84849b', 1.6]} />
              <directionalLight position={[4, 7, 3]} color="#fff6ed" intensity={1.85} />
              <directionalLight position={[-3, 4, -4]} color="#bcd7ff" intensity={1.45} />
              <mesh position={[0, -0.007, 0]} rotation-x={-Math.PI / 2}>
                <circleGeometry args={[1.16, 80]} />
                <meshStandardMaterial color="#282c43" roughness={0.7} />
              </mesh>
              <Suspense fallback={null}><RacerModel rider={rider} studio /></Suspense>
            </Canvas>
          </GraphicsBoundary>
        </div>
        <p className="review-note">
          {rider ? 'Jerry is a separate rider model seated on the shared duck.' : 'All four opponent ducks use this same model.'}
        </p>
      </main>
    </>
  )
}
