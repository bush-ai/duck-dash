import { useLoader } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { Matrix4, MeshLambertMaterial, Object3D } from 'three'
import type { InstancedMesh, Mesh, MeshStandardMaterial } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import palmsUrl from '../assets/environment/palms.glb?url'
import fernUrl from '../assets/environment/fern-clumps.glb?url'
import boulderUrl from '../assets/environment/boulder-01-light.glb?url'
import { bankSections } from './bank'
import type { Placement, Planting } from './bank'

// From the start camera the sun sits behind roughly x -0.2 to 4.3. Keep tall pieces out of that gap.
// Palms lean toward +x when unturned, so the two sides lean in toward the sun.
const opening: Planting = {
  palm_tall: [[-22.5, 0.1, -13, 0.6, 1], [-17, 0.1, -14.5, 0.66, 0.3], [20.5, 0.1, -13.2, 0.7, 2.7]],
  palm_medium: [[-3.9, 0.1, -11.4, 0.74, 0.1], [-11.5, 0.1, -12.6, 0.74, -0.4], [7.6, 0.1, -11.6, 0.78, 2.9], [15.6, 0.1, -12, 0.72, 0.5]],
  palm_short: [[-6.1, 0.1, -12.8, 0.86, 2.4], [-14.2, 0.1, -11.4, 0.8, 0.8], [5.7, 0.1, -12.7, 0.74, 3.6], [11.2, 0.1, -12.9, 0.95, 1.9], [23.6, 0.1, -11.4, 0.85, 3.3]],
  fern_02_a: [[-1.5, 0.35, -10.5, 3, 0.4], [2.4, 0.15, -10.4, 2.8, 2.1], [9.6, 0.15, -10.3, 3, 1.2]],
  fern_02_b: [[-1.2, 0.15, -14.8, 3.6, 3.3], [3.3, 0.1, -15.8, 3, 1.2], [-9.4, 0.15, -15.4, 3.6, 0.4], [7.6, 0.15, -15.6, 3.8, 5.1], [-15.6, 0.15, -13, 3.2, 2.4], [-4.8, 0.15, -10.2, 2.5, 0], [-8.9, 0.15, -10.4, 2.8, 1.7], [6.4, 0.15, -10.5, 2.7, 2.6], [12.8, 0.15, -10.4, 2.5, 0.9], [18.2, 0.15, -10.5, 2.8, 3.8], [-13, 0.15, -10.2, 2.6, 4.4], [0.6, 0.15, -12, 2.5, 5]],
  fern_02_c: [[-17.6, 0.15, -10.6, 3, 1], [1.6, 0.15, -13.6, 3.2, 2.9], [5.2, 0.15, -14.4, 3.4, 0.6], [-5.4, 0.15, -15, 3.6, 1.9], [10.6, 0.15, -14.6, 3.4, 4.2], [-19.5, 0.15, -12.4, 3.2, 3.4], [-2.9, 0.15, -12.3, 2.9, 3.1], [-7.2, 0.15, -11.7, 2.8, 5.2], [3.9, 0.15, -11.7, 2.7, 1.1], [8.9, 0.15, -12.2, 3, 4], [14.3, 0.15, -11.3, 2.8, 2.2], [21.8, 0.15, -10.4, 2.8, 0.7], [-10.7, 0.15, -13.6, 3, 0.2]],
  boulder_01: [
    [-20.8, -0.35, -9.6, 1.5, 0.9, 1.7], [-16, -0.4, -9.5, 1.8, 2.8, 1.5], [-11.7, -0.4, -9.5, 1.5, 0.5, 1.6], [-7.6, -0.45, -9.6, 1.9, 2.2, 1.4],
    [-3.6, -0.45, -9.5, 1.7, 4.1, 1.5], [0.1, -0.5, -9.5, 1.45, 1.2, 1.7], [3.7, -0.5, -9.6, 1.6, 5.3, 1.5], [7.7, -0.45, -9.6, 1.95, 3, 1.5],
    [11.8, -0.4, -9.5, 1.5, 0.2, 1.7], [16, -0.4, -9.6, 1.85, 1.8, 1.5], [20.6, -0.4, -9.5, 1.6, 4.7, 1.7],
  ],
}

// Two halves, so the renderer can drop the first once the race has passed it.
const openingHalves = [(x: number) => x < 0, (x: number) => x >= 0].map((inHalf): Planting => Object.fromEntries(
  Object.entries(opening).map(([name, placements]) => [name, placements.filter(([x]) => inHalf(x))]),
))

// The source textures are lit for daylight. These multiply them down to dusk.
const duskTint: Record<string, string> = { palm: '#a08683', fern: '#94887f', boulder: '#706c7c' }
// A little warm light of the scenery's own, so it lifts the shadows without reaching the ducks.
const warmFill: Record<string, string> = { palm: '#3f2c1e', fern: '#3c2d1c', boulder: '#30292a' }

// Matte shading is enough for dark, distant scenery and far cheaper than the imported PBR materials.
function duskMaterial(mesh: Mesh, name: string) {
  const { map, side, alphaTest } = mesh.material as MeshStandardMaterial
  const kind = name.split('_')[0]
  return new MeshLambertMaterial({
    map, side, alphaTest, color: duskTint[kind], emissive: warmFill[kind], emissiveMap: map,
  })
}

function Instances({ mesh, material, root, placements }: {
  mesh: Mesh
  material: MeshLambertMaterial
  root: Object3D
  placements: readonly Placement[]
}) {
  const instances = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const target = instances.current!
    const local = new Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld)
    const spot = new Object3D()
    const shore = new Matrix4()
    placements.forEach(([x, y, z, scale, turn, stretch = 1], index) => {
      spot.rotation.y = turn
      spot.scale.setScalar(scale)
      spot.updateMatrix()
      // Stretch after turning, so it always runs along the shore.
      spot.matrix.premultiply(shore.makeScale(stretch, 1, 1)).setPosition(x, y, z)
      target.setMatrixAt(index, spot.matrix.multiply(local))
    })
    target.instanceMatrix.needsUpdate = true
    target.computeBoundingSphere()
  }, [mesh, root, placements])
  return <instancedMesh ref={instances} args={[mesh.geometry, material, placements.length]} dispose={null} />
}

interface Part {
  mesh: Mesh
  root: Object3D
  material: MeshLambertMaterial
}

// Each stretch is its own set of instances, so the renderer can skip the ones out of view.
function Stretch({ planting, parts }: { planting: Planting; parts: ReadonlyMap<string, readonly Part[]> }) {
  return <>{Object.entries(planting).flatMap(([name, placements]) => placements.length === 0 ? [] : parts.get(name)!.map(part => (
    <Instances key={part.mesh.uuid} {...part} placements={placements} />
  )))}</>
}

export function Banks({ length }: { length: number }) {
  const assets = useLoader(GLTFLoader, [palmsUrl, fernUrl, boulderUrl])
  // One geometry and one material per part, shared by every stretch.
  const parts = useMemo(() => {
    assets.forEach(asset => asset.scene.updateMatrixWorld(true))
    return new Map(Object.keys(opening).map(name => {
      const root = assets.map(asset => asset.scene.getObjectByName(name)).find(Boolean)
      if (!root) throw new Error('Missing scenery object: ' + name)
      const found: Part[] = []
      root.traverse(object => {
        const mesh = object as Mesh
        if (mesh.isMesh) found.push({ mesh, root, material: duskMaterial(mesh, name) })
      })
      return [name, found] as const
    }))
  }, [assets])
  const sections = useMemo(() => bankSections(length), [length])
  return <>
    {openingHalves.map((planting, index) => <Stretch key={'opening' + index} planting={planting} parts={parts} />)}
    {sections.map((planting, index) => <Stretch key={index} planting={planting} parts={parts} />)}
  </>
}
