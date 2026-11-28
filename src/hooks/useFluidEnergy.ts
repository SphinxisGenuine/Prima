import { useSyncExternalStore } from 'react'

let currentFluidEnergy = 0
const energyListeners = new Set<() => void>()

export function publishFluidEnergy(value: number) {
  const clamped = Math.max(0, Math.min(1, value))
  currentFluidEnergy = clamped
  ;(window as Window & { fluidEnergy?: number }).fluidEnergy = clamped
  energyListeners.forEach((cb) => cb())
}

function subscribeFluidEnergy(cb: () => void) {
  energyListeners.add(cb)
  return () => {
    energyListeners.delete(cb)
  }
}

function getFluidEnergySnapshot() {
  return currentFluidEnergy
}

/**
 * Subscribe to the current fluid interaction energy (0 to 1),
 * derived from pointer velocity and active ripples.
 */
export function useFluidEnergy(): number {
  return useSyncExternalStore(subscribeFluidEnergy, getFluidEnergySnapshot, () => 0)
}
