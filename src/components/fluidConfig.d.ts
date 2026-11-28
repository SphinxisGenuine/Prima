export interface FluidConfig {
  palette: {
    crimson: string
    maroon: string
    nearBlack: string
    gold: string
    cream: string
  }
  flowSpeed: number
  rippleStrength: number
  rippleDuration: number
  grainAmount: number
  distortionAmount: number
  vignetteStrength: number
  pointerSwirl: number
  contrast: number
}

export const fluidConfig: FluidConfig
