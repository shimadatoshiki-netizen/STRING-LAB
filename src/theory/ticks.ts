import { meterOf, type TimeSignature } from './music.ts'

/** Quarter note. Shared by chords, and later by drums, bass, and TAB. */
export const PPQ = 480

export function ticksPerBeat(timeSig: TimeSignature): number {
  return meterOf(timeSig).unit === '8n' ? PPQ / 2 : PPQ
}

export function ticksPerMeasure(timeSig: TimeSignature): number {
  return meterOf(timeSig).beats * ticksPerBeat(timeSig)
}

export function beatCount(timeSig: TimeSignature): number {
  return meterOf(timeSig).beats
}

export function tickToBeat(tick: number, timeSig: TimeSignature): number {
  return tick / ticksPerBeat(timeSig)
}

export function beatToTick(beat: number, timeSig: TimeSignature): number {
  return Math.round(beat) * ticksPerBeat(timeSig)
}
