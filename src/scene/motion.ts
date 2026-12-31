export interface ProbeMotion {
  readonly mode: 'Rapier' | 'Spring fallback'
  readonly fallbackReason?: string
  step(seconds: number): number
  dispose(): void
}

const START_HEIGHT = 1

export async function createProbeMotion(): Promise<ProbeMotion> {
  try {
    const rapier = await import('@dimforge/rapier3d-compat')
    await rapier.init()
    const world = new rapier.World({ x: 0, y: -9.81, z: 0 })
    try {
      const body = world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(0, START_HEIGHT, 0))
      world.createCollider(rapier.ColliderDesc.ball(0.4), body)
      world.createCollider(rapier.ColliderDesc.cuboid(2, 0.1, 2).setTranslation(0, -0.8, 0))
      return {
        mode: 'Rapier',
        step(seconds) {
          world.timestep = seconds
          world.step()
          return body.translation().y
        },
        dispose: () => world.free(),
      }
    } catch (error) {
      world.free()
      throw error
    }
  } catch (error) {
    let height = START_HEIGHT
    let velocity = 0
    return {
      mode: 'Spring fallback',
      fallbackReason: error instanceof Error ? error.message : String(error),
      step(seconds) {
        velocity += (-14 * height - 5 * velocity) * seconds
        height += velocity * seconds
        return height
      },
      dispose() {},
    }
  }
}
