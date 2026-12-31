import { useFrame } from '@react-three/fiber'
import { useRef } from 'react'
import { MathUtils } from 'three'
import type { PointLight, Vector4 } from 'three'
import { lampX } from './bank'

const POOL = 3

function strength(lamp: number, playerX: number) {
  const ahead = lampX(lamp) - playerX
  return 1 - MathUtils.smoothstep(ahead, 14, 22) - MathUtils.smoothstep(-ahead, 15, 23)
}

// Three real lights serve the whole course. Each fades out behind the pack, then moves to a lamp still out of view.
// Keeping the count fixed also means materials never recompile mid-race.
export function BankLamps({ hulls }: { hulls: Vector4[] }) {
  const lights = useRef<(PointLight | null)[]>([])
  useFrame(() => {
    const playerX = hulls[0].x
    lights.current.forEach((light, slot) => {
      if (!light) return
      let lamp = slot
      while (strength(lamp + POOL, playerX) > strength(lamp, playerX)
        || lampX(lamp) < playerX - 23) lamp += POOL
      const pink = lamp % 2 === 0
      light.position.set(lampX(lamp), pink ? 1.35 : 1.1, pink ? -8 : -8.1)
      light.color.set(pink ? '#ff45ba' : '#38e4ff')
      light.intensity = (pink ? 24 : 46) * Math.max(0, strength(lamp, playerX))
    })
  })
  return <>{Array.from({ length: POOL }, (_, slot) => (
    <pointLight key={slot} ref={light => { lights.current[slot] = light }} intensity={0} distance={11} decay={2} />
  ))}</>
}
