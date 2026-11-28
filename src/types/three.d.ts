declare module 'three' {
  export class Vector2 {
    x: number
    y: number
    constructor(x?: number, y?: number)
    set(x: number, y: number): this
  }

  export class Vector3 {
    x: number
    y: number
    z: number
    constructor(x?: number, y?: number, z?: number)
    set(x: number, y: number, z: number): this
  }

  export class Color {
    r: number
    g: number
    b: number
    constructor(color?: string | number)
    set(color: string | number): this
  }

  export class Matrix4 {
    compose(position: Vector3, quaternion: Quaternion, scale: Vector3): this
  }

  export class Euler {
    x: number
    y: number
    z: number
    constructor(x?: number, y?: number, z?: number, order?: string)
    set(x: number, y: number, z: number): this
  }

  export class Quaternion {
    setFromEuler(euler: Euler): this
  }

  export class Object3D {
    position: Vector3
    rotation: Euler
    scale: Vector3
    visible: boolean
    add(object: Object3D): this
  }

  export class Group extends Object3D {}

  export class OrthographicCamera {
    constructor(
      left: number,
      right: number,
      top: number,
      bottom: number,
      near?: number,
      far?: number,
    )
  }

  export class PerspectiveCamera extends Object3D {
    aspect: number
    constructor(fov?: number, aspect?: number, near?: number, far?: number)
    updateProjectionMatrix(): void
  }

  export class Scene extends Object3D {}

  export class BufferAttribute {
    array: ArrayLike<number>
    needsUpdate: boolean
    constructor(array: ArrayLike<number>, itemSize: number)
  }

  export class Float32BufferAttribute extends BufferAttribute {
    constructor(array: ArrayLike<number> | Iterable<number>, itemSize: number)
  }

  export class BufferGeometry {
    attributes: Record<string, BufferAttribute>
    setAttribute(name: string, attribute: BufferAttribute): this
    computeVertexNormals(): void
    dispose(): void
  }

  export class PlaneGeometry extends BufferGeometry {
    constructor(width?: number, height?: number)
  }

  export class CylinderGeometry extends BufferGeometry {
    constructor(
      radiusTop?: number,
      radiusBottom?: number,
      height?: number,
      radialSegments?: number,
      heightSegments?: number,
      openEnded?: boolean,
      thetaStart?: number,
      thetaLength?: number,
    )
  }

  export class IcosahedronGeometry extends BufferGeometry {
    constructor(radius?: number, detail?: number)
  }

  export class CanvasTexture {
    needsUpdate: boolean
    constructor(canvas: HTMLCanvasElement)
    dispose(): void
  }

  export interface ShaderMaterialParameters {
    uniforms?: Record<string, { value: unknown }>
    vertexShader?: string
    fragmentShader?: string
    depthWrite?: boolean
    depthTest?: boolean
    transparent?: boolean
  }

  export class ShaderMaterial {
    uniforms: Record<string, { value: unknown }>
    transparent: boolean
    constructor(parameters?: ShaderMaterialParameters)
    dispose(): void
  }

  export interface MeshStandardMaterialParameters {
    color?: string | number
    roughness?: number
    metalness?: number
    transparent?: boolean
    opacity?: number
  }

  export class MeshStandardMaterial {
    opacity: number
    transparent: boolean
    constructor(parameters?: MeshStandardMaterialParameters)
    dispose(): void
  }

  export class Mesh extends Object3D {
    geometry: BufferGeometry
    material: ShaderMaterial | MeshStandardMaterial
    constructor(geometry: BufferGeometry, material: ShaderMaterial | MeshStandardMaterial)
  }

  export class InstancedMesh extends Object3D {
    instanceMatrix: { needsUpdate: boolean }
    constructor(
      geometry: BufferGeometry,
      material: ShaderMaterial | MeshStandardMaterial,
      count: number,
    )
    setMatrixAt(index: number, matrix: Matrix4): void
    dispose(): void
  }

  export class DirectionalLight extends Object3D {
    constructor(color?: string | number, intensity?: number)
  }

  export class AmbientLight extends Object3D {
    constructor(color?: string | number, intensity?: number)
  }

  export interface WebGLRendererParameters {
    canvas?: HTMLCanvasElement
    antialias?: boolean
    alpha?: boolean
    powerPreference?: string
  }

  export class WebGLRenderer {
    domElement: HTMLCanvasElement
    constructor(parameters?: WebGLRendererParameters)
    setPixelRatio(value: number): void
    setSize(width: number, height: number, updateStyle?: boolean): void
    compile(scene: Scene, camera: OrthographicCamera | PerspectiveCamera): void
    render(scene: Scene, camera: OrthographicCamera | PerspectiveCamera): void
    dispose(): void
  }
}
