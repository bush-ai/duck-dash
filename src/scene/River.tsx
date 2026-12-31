import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'

import type { Vector4 } from 'three'
import { PAST_FINISH } from './bank'
import { BankLamps } from './BankLamps'
import { Banks } from './Banks'


const riverVertex = /* glsl */ `
  varying vec3 worldPoint;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    worldPoint = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const riverFragment = /* glsl */ `
  uniform float time;
  uniform vec4 hulls[5];
  varying vec3 worldPoint;
  float grain(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    vec4 h = fract(sin(vec4(dot(i, vec2(41.7, 89.1))) + vec4(0.0, 41.7, 89.1, 130.8)) * 4375.19);
    return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
  }
  // Distance along x to the nearest of a row of lamps: the first at first, then one every gap.
  float along(float x, float first, float gap) {
    return x - first - gap * max(0.0, floor((x - first) / gap + 0.5));
  }
  float glow(float x, float z, vec2 falloff) {
    return exp(-length(vec2(x, z) * falloff));
  }
  void main() {
    vec2 p = worldPoint.xz;
    float angle = 1.0 - normalize(cameraPosition - worldPoint).y;
    vec2 q = p + vec2(time * 0.28, -time * 0.12);
    float swell = grain(q * vec2(0.67, 1.48));
    float chop = grain(q * vec2(3.3, 6.8) + vec2(swell * 2.8));
    float flecks = grain(q * vec2(8.5, 12.0) - vec2(chop, swell));
    float glint = smoothstep(0.45, 0.89, chop) * smoothstep(0.29, 0.79, flecks);
    vec2 r = p + vec2((swell - 0.5) * 2.3, (chop - 0.5) * 0.8);
    // Opening lamps, then the same lights repeated downriver. Positions match lampX in bank.ts.
    float cyan = glow(r.x - 12.0, r.y + 8.1, vec2(0.42, 0.27))
      + 0.7 * glow(r.x - 4.0, r.y - 5.3, vec2(0.48, 0.70))
      + glow(along(r.x, 44.0, 32.0), r.y + 8.1, vec2(0.42, 0.27))
      + 0.7 * glow(along(r.x, 37.0, 32.0), r.y - 5.3, vec2(0.48, 0.70));
    float pink = glow(r.x - 3.4, r.y + 8.0, vec2(0.48, 0.34))
      + 0.9 * glow(r.x - 16.0, r.y + 9.4, vec2(0.46, 0.34))
      + glow(along(r.x, 28.0, 32.0), r.y + 8.0, vec2(0.48, 0.34))
      + 0.9 * glow(along(r.x, 50.0, 32.0), r.y + 9.4, vec2(0.46, 0.34));
    // The sun stays put on screen, so its reflection travels with the camera.
    float sunset = glow(r.x - max(17.0, cameraPosition.x + 0.35), r.y + 4.0, vec2(0.26, 0.22));
    vec3 color = mix(vec3(0.003, 0.009, 0.027), vec3(0.012, 0.038, 0.091), angle);
    color += (swell * 0.35 + chop * 0.16) * vec3(0.011, 0.027, 0.063);
    color += glint * (vec3(0.024, 0.52, 0.85) * cyan + vec3(1.03, 0.036, 0.54) * pink
      + vec3(0.65, 0.15, 0.11) * sunset);
    for (int i = 0; i < 5; i++) {
      vec4 hull = hulls[i];
      vec2 d = p - hull.xy;
      // Ripples and wake fit in this box, so most of the river skips the work.
      if (d.x < -4.5 || d.x > 1.6 || abs(d.y) > 1.6) continue;
      float back = max(0.0, -d.x);
      float speed = hull.z;
      float radius = length(d * vec2(0.74, 1.68));
      float contact = exp(-radius * radius * 5.5);
      float ring = pow(max(0.0, cos(radius * 37.0 - time * 3.1)), 5.0)
        * smoothstep(0.26, 0.39, radius) * (1.0 - smoothstep(0.42, 1.0, radius));
      float arm = abs(abs(d.y) - (0.15 + back * 0.20));
      float trail = (1.0 - smoothstep(0.028, 0.16, arm + (chop - 0.48) * 0.11))
        * (1.0 - smoothstep(0.42, 1.9 + speed * 1.8, back)) * smoothstep(0.04, 0.38, -d.x);
      float foam = smoothstep(0.35, 0.81, grain(d * vec2(16.0, 22.0) + vec2(time * 8.0, 0.0)));
      float bow = (1.0 - smoothstep(0.03, 0.15, abs(radius - 0.43))) * smoothstep(-0.18, 0.37, d.x);
      color *= 1.0 - hull.w * contact * 0.50;
      color += hull.w * (ring * (0.10 + speed * 0.25) + (bow * 0.8 + trail) * speed * (0.14 + foam))
        * vec3(0.37, 0.70, 1.0);
      color += hull.w * contact * chop * vec3(0.20, 0.092, 0.012);
    }
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

const checkerVertex = /* glsl */ `
  varying vec2 texCoord;
  void main() {
    texCoord = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const checkerFragment = /* glsl */ `
  varying vec2 texCoord;
  void main() {
    float cell = mod(floor(texCoord.x * 16.0) + floor(texCoord.y * 2.0), 2.0);
    gl_FragColor = vec4(mix(vec3(0.02, 0.014, 0.052), vec3(0.93, 0.81, 0.95), cell), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// Duck beaks reach 0.77 at the start. The line begins just past them, centered under the arch.
const START_X = 1.12

// A checkered strip on the water, from the far post to the near one.
function WaterLine({ x, nearZ }: { x: number; nearZ: number }) {
  return (
    <mesh position={[x, 0.012, (nearZ - 7.2) / 2]} rotation={[-Math.PI / 2, 0, Math.PI / 2]}>
      <planeGeometry args={[nearZ + 7.2, 0.5]} />
      <shaderMaterial vertexShader={checkerVertex} fragmentShader={checkerFragment} />
    </mesh>
  )
}

// nearZ is the post on the camera's side. The start arch sets it wider so the post doesn't hide Jerry.
function Gate({ x, nearZ = 3.25, finish = false }: { x: number; nearZ?: number; finish?: boolean }) {
  const center = (nearZ - 7.2) / 2
  const width = nearZ + 7.2
  const strip = finish ? '#f25bab' : '#60dcf5'
  return (
    <group position-x={x}>
      {[-7.2, nearZ].map(z => (
        <group key={z} position-z={z}>
          <mesh position-y={1.46}>
            <boxGeometry args={[0.28, 2.92, 0.28]} />
            <meshStandardMaterial color="#3f2350" />
          </mesh>
          <mesh position={[0.15, 1.52, 0]}>
            <boxGeometry args={[0.033, 2.84, 0.084]} />
            <meshBasicMaterial color={strip} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 3.08, center]} rotation-y={Math.PI / 2}>
        <boxGeometry args={[width + 0.27, 0.45, 0.16]} />
        <meshBasicMaterial color={strip} />
      </mesh>
      <mesh position={[0.085, 3.08, center]} rotation-y={Math.PI / 2}>
        <planeGeometry args={[width - 0.25, 0.32]} />
        <shaderMaterial vertexShader={checkerVertex} fragmentShader={checkerFragment} />
      </mesh>
    </group>
  )
}

function StartDock() {
  return (
    <group>
      <pointLight position={[4, 0.85, 5.3]} color="#42d9ff" intensity={52} distance={8} decay={2} />
      <group position={[8.4, -0.07, 4.85]}>
        <mesh position-y={0.20}>
          <boxGeometry args={[5.2, 0.17, 1.05]} />
          <meshStandardMaterial color="#5a3345" roughness={0.88} />
        </mesh>
        {[-2.4, -0.8, 0.8, 2.4].map(x => (
          <mesh key={x} position={[x, 0.45, -0.38]}>
            <boxGeometry args={[0.075, 0.92, 0.08]} />
            <meshStandardMaterial color="#513247" />
          </mesh>
        ))}
        <mesh position={[0, 0.88, -0.38]}>
          <boxGeometry args={[4.95, 0.04, 0.06]} />
          <meshBasicMaterial color="#fc63ca" />
        </mesh>
      </group>
    </group>
  )
}

export function River({ length, animate, lineup, hulls }: {
  length: number
  animate: boolean
  lineup: boolean
  hulls: Vector4[]
}) {
  const uniforms = useMemo(() => ({ time: { value: 0 }, hulls: { value: hulls } }), [hulls])
  useFrame((_, delta) => { if (animate) uniforms.time.value += Math.min(delta, 0.05) })
  return (
    <>
      <mesh position={[(length + PAST_FINISH - 24) / 2, -0.015, 1.85]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[length + PAST_FINISH + 32, 24]} />
        <shaderMaterial vertexShader={riverVertex} fragmentShader={riverFragment} uniforms={uniforms} />
      </mesh>
      <mesh position={[(length + PAST_FINISH - 26) / 2, -0.55, -14.2]}>
        <boxGeometry args={[length + PAST_FINISH + 26, 1.5, 10]} />
        <meshStandardMaterial color="#141b2b" roughness={1} />
      </mesh>
      <Banks length={length} />
      <BankLamps hulls={hulls} />
      <StartDock />
      {/* The start screen keeps its own arch position, behind the resting ducks. */}
      {lineup ? <><Gate x={START_X} nearZ={4.4} /><WaterLine x={START_X} nearZ={4.4} /></> : <Gate x={-2.1} />}
      <Gate x={length} finish />
      <WaterLine x={length} nearZ={3.25} />
    </>
  )
}
