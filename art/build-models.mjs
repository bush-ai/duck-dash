import { mkdir, writeFile } from 'node:fs/promises'
import {
  Box3, BufferGeometry, CatmullRomCurve3, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
  Quaternion, Shape, SphereGeometry, ExtrudeGeometry, TubeGeometry, Vector3,
} from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

// GLTFExporter uses FileReader for binary blobs. Keep the adapter in the authoring tool.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then(result => {
      this.result = result
      this.onloadend?.()
    }).catch(error => this.onerror?.(error))
  }
}

const material = (name, color, roughness, metalness = 0) =>
  new MeshStandardMaterial({ name, color, roughness, metalness })

const rubber = material('Marigold rubber', '#ffb408', 0.25)
const orange = material('Tangerine bill', '#f7630a', 0.27)
const mouth = material('Bill interior', '#8b2511', 0.67)
const eye = material('Gloss black', '#111018', 0.16)
const light = material('Eye and lens highlights', '#e5f3ff', 0.3)
const skin = material('Warm complexion', '#cd875e', 0.65)
const ear = material('Ear and lower lip', '#a75b49', 0.67)
const beard = material('Chestnut beard', '#34211b', 0.86)
const hair = material('Beard detail', '#4a2e21', 0.89)
const fleece = material('Charcoal sweatshirt', '#262633', 0.94)
const ribs = material('Fleece trim', '#30303c', 0.92)
const pants = material('Black joggers', '#1c1d29', 0.93)
const cream = material('Cap panels and sneaker uppers', '#ebe8e8', 0.67)
const seam = material('Cap seams and shoe panels', '#cdcbd4', 0.75)
const soles = material('Sneaker outsoles', '#737989', 0.87)
const frames = material('Black acetate', '#11131e', 0.31)
const lenses = material('Smoke lenses', '#222534', 0.2, 0.12)
const visor = material('Black visor', '#181a25', 0.78)

const vec = (value) => new Vector3(...value)
const clamp = (value, low, high) => Math.max(low, Math.min(value, high))

function ellipsoid(shape, x, y, z) {
  const [center, radius, angle = 0] = shape
  const dx = x - center[0]
  const dy = y - center[1]
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return (Math.hypot((dx * c + dy * s) / radius[0],
    (dy * c - dx * s) / radius[1], (z - center[2]) / radius[2]) - 1) * Math.min(...radius)
}

function smoothUnion(a, b, blend) {
  const t = Math.max(blend - Math.abs(a - b), 0) / blend
  return Math.min(a, b) - t * t * blend * 0.25
}

function sculpt(shapes, blend, bounds, resolution, floor = -Infinity) {
  const box = new Box3(vec(bounds[0]), vec(bounds[1]))
  const center = box.getCenter(new Vector3())
  const half = box.getSize(new Vector3()).multiplyScalar(0.5)
  const surface = new MarchingCubes(resolution, rubber, false, false, 22000)
  surface.isolation = 0
  for (let z = 0; z < resolution; z++) {
    for (let y = 0; y < resolution; y++) {
      for (let x = 0; x < resolution; x++) {
        const px = center.x + (2 * x / resolution - 1) * half.x
        const py = center.y + (2 * y / resolution - 1) * half.y
        const pz = center.z + (2 * z / resolution - 1) * half.z
        let distance = Infinity
        for (const shape of shapes) distance = smoothUnion(distance, ellipsoid(shape, px, py, pz), blend)
        surface.setCell(x, y, z, -Math.max(distance, floor - py))
      }
    }
  }
  surface.update()
  const count = surface.geometry.drawRange.count
  if (count === 0 || count > 66000) throw new Error('Sculpt exceeds its polygon buffer')
  const indices = surface.indexArray.slice(0, count)
  let vertexCount = 0
  for (const index of indices) vertexCount = Math.max(vertexCount, index + 1)
  const geo = new BufferGeometry()
  geo.setIndex(Array.from(indices))
  geo.setAttribute('position', new Float32BufferAttribute(surface.positionArray.slice(0, vertexCount * 3), 3))
  geo.setAttribute('normal', new Float32BufferAttribute(surface.normalArray.slice(0, vertexCount * 3), 3))
  geo.scale(half.x, half.y, half.z).translate(center.x, center.y, center.z)
  geo.normalizeNormals()
  surface.geometry.dispose()
  return geo
}

function oval(center, radius, angle = 0, detail = 16) {
  return new SphereGeometry(1, detail, Math.ceil(detail * 0.65))
    .scale(...radius).rotateZ(angle).translate(...center)
}

function line(points, radius, segments = 9) {
  return new TubeGeometry(new CatmullRomCurve3(points.map(vec)), segments, radius, 5, false)
}

function roundedShape(width, height, radius) {
  const x = width / 2
  const y = height / 2
  const shape = new Shape()
  shape.moveTo(-x + radius, -y)
  shape.lineTo(x - radius, -y)
  shape.quadraticCurveTo(x, -y, x, -y + radius)
  shape.lineTo(x, y - radius)
  shape.quadraticCurveTo(x, y, x - radius, y)
  shape.lineTo(-x + radius, y)
  shape.quadraticCurveTo(-x, y, -x, y - radius)
  shape.lineTo(-x, -y + radius)
  shape.quadraticCurveTo(-x, -y, -x + radius, -y)
  return shape
}

function roundedLens(center, width, height, depth, bevel, yaw) {
  return new ExtrudeGeometry(roundedShape(width, height, 0.024), {
    depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 4, steps: 1,
  }).rotateY(Math.PI / 2 + yaw).translate(...center)
}

function builder(name) {
  const surfaces = new Map()
  const root = new Group()
  root.name = name
  return {
    root,
    add(material, geometry) {
      geometry.deleteAttribute('uv')
      geometry.normalizeNormals()
      if (!surfaces.has(material)) surfaces.set(material, [])
      surfaces.get(material).push(geometry.index ? geometry.toNonIndexed() : geometry)
    },
    anchor(name, position) {
      const anchor = new Group()
      anchor.name = name
      anchor.position.set(...position)
      root.add(anchor)
    },
    finish() {
      for (const [material, geometries] of surfaces) {
        const mesh = new Mesh(mergeVertices(mergeGeometries(geometries)), material)
        mesh.name = material.name
        root.add(mesh)
      }
      return root
    },
  }
}

function bill(rings, upper) {
  const points = []
  const indices = []
  const path = new CatmullRomCurve3(rings.map(([x, y, width]) => new Vector3(x, y, width)))
  const around = 24
  const length = 14
  for (let i = 0; i <= length; i++) {
    const t = i / length
    const ring = path.getPoint(t)
    for (let j = 0; j < around; j++) {
      const theta = 2 * Math.PI * j / around
      const vertical = Math.cos(theta)
      const cross = Math.sin(theta)
      const thickness = (upper ? 0.046 : 0.036) * Math.max(0.04, Math.sin(Math.PI * t) ** 0.7)
      const contour = upper ? 0.022 * cross * cross : 0.011 * cross * cross
      points.push(ring.x, ring.y + vertical * thickness - contour, Math.max(0.001, ring.z) * cross)
    }
  }
  for (let i = 0; i < length; i++) {
    for (let j = 0; j < around; j++) {
      const a = i * around + j
      const b = i * around + (j + 1) % around
      indices.push(a, b, a + around, b, b + around, a + around)
    }
  }
  const geo = new BufferGeometry()
  geo.setIndex(indices)
  geo.setAttribute('position', new Float32BufferAttribute(points, 3))
  geo.computeVertexNormals()
  return geo
}

function makeDuck() {
  const duck = builder('StandardDuck')
  duck.add(rubber, sculpt([
    [[-0.13, 0.008, 0], [0.51, 0.245, 0.327]],
    [[0.209, 0.063, 0], [0.342, 0.227, 0.316], -0.07],
    [[-0.49, 0.149, 0], [0.27, 0.115, 0.215], -0.54],
    [[0.259, 0.300, 0], [0.205, 0.160, 0.195]],
    [[0.276, 0.525, 0], [0.313, 0.303, 0.292], -0.08],
  ], 0.105, [[-0.89, -0.37, -0.46], [0.77, 1.01, 0.46]], 28, -0.205))

  for (const side of [-1, 1]) {
    const wing = oval([-0.125, 0.087, 0.267 * side], [0.351, 0.113, 0.083], -0.19, 20)
    const positions = wing.attributes.position
    for (let index = 0; index < positions.count; index++) {
      const x = positions.getX(index)
      const tail = clamp((-x - 0.13) / 0.39, 0, 1)
      positions.setY(index, positions.getY(index) + 0.067 * tail * tail)
      positions.setZ(index, positions.getZ(index) - side * 0.052 * tail)
    }
    wing.computeVertexNormals()
    wing.normalizeNormals()
    duck.add(rubber, wing)
    duck.add(eye, oval([0, 0.563, 0], [0.056, 0.066, 0.024], -0.12, 17)
      .rotateY(side * 0.72).translate(0.492, 0, 0.210 * side))
    duck.add(light, oval([0.507, 0.588, 0.226 * side], [0.014, 0.014, 0.010], 0, 10))
  }
  duck.add(mouth, oval([0.563, 0.409, 0], [0.145, 0.046, 0.125], -0.03, 16))
  duck.add(orange, bill([
    [0.486, 0.449, 0.012], [0.534, 0.461, 0.127], [0.607, 0.424, 0.148],
    [0.71, 0.445, 0.118], [0.757, 0.455, 0.049], [0.765, 0.45, 0.002],
  ], true))
  duck.add(orange, bill([
    [0.482, 0.405, 0.006], [0.532, 0.390, 0.105], [0.596, 0.372, 0.133],
    [0.700, 0.398, 0.095], [0.737, 0.401, 0.003],
  ], false))
  duck.anchor('Seat', [-0.29, 0.22, 0])
  duck.anchor('HeadContact', [0.27, 0.8, 0])
  duck.anchor('Label', [0.05, 1.10, 0])
  return duck.finish()
}

function rotatedOvalBetween(from, to, width, depth, detail = 17) {
  const start = vec(from)
  const end = vec(to)
  const direction = end.clone().sub(start)
  const center = start.addScaledVector(direction, 0.5)
  const orientation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.clone().normalize())
  return new SphereGeometry(1, detail, Math.ceil(detail * 0.66))
    .scale(width, direction.length() / 2 + width * 0.55, depth)
    .applyQuaternion(orientation).translate(...center.toArray())
}

function makeJerry() {
  const jerry = builder('JerryRider')
  jerry.add(fleece, sculpt([
    [[-0.28, 0.789, 0], [0.274, 0.331, 0.359], -0.19],
    [[-0.325, 0.595, 0], [0.262, 0.201, 0.328], -0.08],
    [[-0.229, 0.961, 0], [0.244, 0.185, 0.334], -0.17],
  ], 0.078, [[-0.76, 0.29, -0.52], [0.15, 1.28, 0.52]], 23))
  jerry.add(ribs, oval([-0.24, 1.087, 0], [0.170, 0.060, 0.166], -0.15))
  jerry.add(skin, oval([-0.210, 1.156, 0], [0.139, 0.129, 0.134]))
  jerry.add(skin, oval([-0.175, 1.345, 0], [0.245, 0.268, 0.215], -0.10, 27))
  jerry.add(beard, sculpt([
    [[-0.127, 1.230, 0], [0.204, 0.141, 0.215], 0.08],
    [[-0.063, 1.215, 0], [0.172, 0.128, 0.182], 0.12],
    [[-0.262, 1.295, 0], [0.096, 0.122, 0.195], 0.14],
  ], 0.038, [[-0.45, 1.02, -0.29], [0.21, 1.46, 0.29]], 24))
  jerry.add(skin, oval([-0.004, 1.322, 0], [0.137, 0.080, 0.142], -0.10, 20))
  jerry.add(skin, oval([0.101, 1.343, 0], [0.058, 0.043, 0.061], -0.39, 18))
  jerry.add(skin, oval([0.081, 1.318, 0], [0.042, 0.023, 0.063], -0.22, 15))
  jerry.add(ear, oval([0.097, 1.264, 0], [0.038, 0.016, 0.064], 0.15, 14))
  jerry.add(beard, oval([-0.273, 1.381, 0], [0.162, 0.148, 0.207], 0.09, 20))

  // The panel crown is cropped at the fitted band. The separate bill overhangs the glasses.
  jerry.add(cream, sculpt([
    [[-0.202, 1.509, 0], [0.248, 0.174, 0.233], 0.12],
    [[-0.09, 1.519, 0], [0.158, 0.143, 0.203], 0.07],
  ], 0.036, [[-0.52, 1.375, -0.295], [0.18, 1.74, 0.295]], 25, 1.461))
  jerry.add(visor, oval([-0.167, 1.466, 0], [0.249, 0.035, 0.222], 0.02, 21))
  jerry.add(visor, oval([0.091, 1.48, 0], [0.215, 0.029, 0.222], -0.085, 24))
  jerry.add(cream, oval([-0.214, 1.68, 0], [0.026, 0.012, 0.027], 0, 12))
  jerry.add(seam, line([[-0.451, 1.481, 0], [-0.42, 1.576, 0], [-0.32, 1.647, 0], [-0.214, 1.678, 0]], 0.0035))
  jerry.add(seam, oval([-0.44, 1.474, 0], [0.024, 0.018, 0.101], 0.02, 15))

  for (const side of [-1, 1]) {
    const p = (x, y, z) => [x, y, z * side]
    jerry.add(skin, oval(p(-0.267, 1.363, 0.199), [0.06, 0.078, 0.038], -0.29, 18))
    jerry.add(ear, oval(p(-0.251, 1.365, 0.226), [0.032, 0.048, 0.011], -0.28, 14))
    jerry.add(beard, oval(p(0.077, 1.29, 0.043), [0.039, 0.021, 0.060], 0.19, 15))
    for (let i = 0; i < 5; i++) {
      const z = 0.039 + i * 0.025
      jerry.add(hair, line([p(0.105 - i * 0.009, 1.236 + i * 0.008, z),
        p(0.089 - i * 0.011, 1.207 + i * 0.009, z + 0.007),
        p(0.061 - i * 0.012, 1.184 + i * 0.010, z + 0.009)], 0.0028, 6))
    }

    const yaw = side * 0.20
    jerry.add(frames, roundedLens(p(0.024, 1.407, 0.111), 0.174, 0.105, 0.021, 0.009, yaw))
    jerry.add(lenses, roundedLens(p(0.052, 1.405, 0.114), 0.148, 0.082, 0.007, 0.005, yaw))
    jerry.add(light, oval(p(0.058, 1.43, 0.124), [0.006, 0.006, 0.017], 0, 10))
    jerry.add(frames, line([p(-0.005, 1.434, 0.201), p(-0.112, 1.433, 0.228), p(-0.256, 1.413, 0.222)], 0.013))

    const shoulder = p(-0.295, 1.011, 0.251)
    const elbow = p(-0.153, 0.835, 0.335)
    const wrist = p(0.163, 0.762, 0.234)
    jerry.add(fleece, rotatedOvalBetween(shoulder, elbow, 0.129, 0.133))
    jerry.add(fleece, rotatedOvalBetween(elbow, wrist, 0.108, 0.107))
    jerry.add(ribs, rotatedOvalBetween(p(0.099, 0.775, 0.246), wrist, 0.085, 0.084, 15))
    jerry.add(skin, oval(p(0.203, 0.762, 0.228), [0.084, 0.064, 0.077], -0.44, 17))
    jerry.add(skin, oval(p(0.245, 0.783, 0.174), [0.047, 0.026, 0.030], -0.14, 11))
    for (let i = 0; i < 4; i++) {
      const x = 0.217 + i * 0.018
      jerry.add(skin, rotatedOvalBetween(p(x, 0.774 - i * 0.008, 0.253 - i * 0.005),
        p(x + 0.038, 0.728 - i * 0.010, 0.238 - i * 0.005), 0.017, 0.018, 10))
    }

    const hip = p(-0.348, 0.475, 0.183)
    const knee = p(-0.014, 0.398, 0.353)
    const ankle = p(0.119, 0.17, 0.384)
    jerry.add(pants, rotatedOvalBetween(hip, knee, 0.167, 0.159, 20))
    jerry.add(pants, rotatedOvalBetween(knee, ankle, 0.125, 0.106, 20))
    jerry.add(ribs, rotatedOvalBetween(p(0.09, 0.225, 0.38), ankle, 0.099, 0.093))
    jerry.add(cream, oval(p(0.132, 0.169, 0.385), [0.078, 0.057, 0.080], -0.28, 16))
    jerry.add(soles, oval(p(0.221, 0.078, 0.389), [0.156, 0.036, 0.092], -0.21, 19))
    jerry.add(seam, oval(p(0.222, 0.100, 0.389), [0.156, 0.044, 0.093], -0.21, 20))
    jerry.add(cream, oval(p(0.222, 0.129, 0.389), [0.149, 0.059, 0.089], -0.21, 22))
    jerry.add(seam, line([p(0.109, 0.137, 0.46), p(0.196, 0.135, 0.474), p(0.273, 0.126, 0.460)], 0.005))
    for (let i = 0; i < 3; i++) {
      const x = 0.167 + i * 0.033
      const y = 0.190 - i * 0.007
      jerry.add(cream, line([p(x, y - 0.01, 0.343), p(x + 0.009, y + 0.003, 0.387), p(x + 0.003, y - 0.01, 0.430)], 0.007, 7))
    }
  }
  jerry.add(frames, line([[0.044, 1.423, -0.04], [0.069, 1.427, 0], [0.044, 1.423, 0.04]], 0.014))
  jerry.add(ribs, line([[-0.44, 0.60, 0.286], [-0.327, 0.579, 0.318], [-0.17, 0.604, 0.245]], 0.014))
  jerry.add(ribs, line([[-0.44, 0.60, -0.286], [-0.327, 0.579, -0.318], [-0.17, 0.604, -0.245]], 0.014))
  jerry.anchor('Label', [-0.15, 1.94, 0])
  return jerry.finish()
}

const directory = new URL('../src/assets/', import.meta.url)
await mkdir(directory, { recursive: true })
const exporter = new GLTFExporter()
for (const [filename, model] of [['duck.glb', makeDuck()], ['jerry.glb', makeJerry()]]) {
  let triangles = 0
  let meshes = 0
  model.traverse(node => {
    if (node.isMesh) {
      triangles += node.geometry.index.count / 3
      meshes++
    }
  })
  const budget = filename === 'duck.glb' ? 8000 : 30000
  if (triangles > budget) throw new Error(filename + ' is over budget: ' + triangles + ' triangles')
  const binary = Buffer.from(await exporter.parseAsync(model, { binary: true, onlyVisible: true }))
  await writeFile(new URL(filename, directory), binary)
  console.log(filename + ': ' + triangles + ' triangles, ' + meshes + ' meshes, ' + binary.byteLength + ' bytes')
}
