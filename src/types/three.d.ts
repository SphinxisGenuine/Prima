declare module 'three' {
  export class Vector2 {
    x: number
    y: number
    constructor(x?: number, y?: number)
    set(x: number, y: number): this
  }

  export class Color {
    r: number
    g: number
    b: number
    constructor(color?: string | number)
    set(color: string | number): this
  }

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

  export class Scene {
    add(object: unknown): this
  }

  export class PlaneGeometry {
    constructor(width?: number, height?: number)
    dispose(): void
  }

  export interface ShaderMaterialParameters {
    uniforms?: Record<string, { value: unknown }>
    vertexShader?: string
    fragmentShader?: string
    depthWrite?: boolean
    depthTest?: boolean
  }

  export class ShaderMaterial {
    uniforms: Record<string, { value: unknown }>
    constructor(parameters?: ShaderMaterialParameters)
    dispose(): void
  }

  export class Mesh {
    constructor(geometry: PlaneGeometry, material: ShaderMaterial)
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
    render(scene: Scene, camera: OrthographicCamera): void
    dispose(): void
  }
}
