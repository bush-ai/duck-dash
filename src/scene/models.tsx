import { useLoader } from '@react-three/fiber'
import { useMemo } from 'react'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import duckUrl from '../assets/duck.glb?url'
import jerryUrl from '../assets/jerry.glb?url'

export function RacerModel({ rider = false, studio = false }: { rider?: boolean; studio?: boolean }) {
  const [duck, jerry] = useLoader(GLTFLoader, [duckUrl, jerryUrl])
  const models = useMemo(() => ({
    duck: duck.scene.clone(),
    jerry: rider ? jerry.scene.clone() : null,
  }), [duck.scene, jerry.scene, rider])
  return (
    <group position-y={studio ? 0.205 : 0}>
      <primitive object={models.duck} dispose={null} />
      {models.jerry && <primitive object={models.jerry} dispose={null} />}
    </group>
  )
}
