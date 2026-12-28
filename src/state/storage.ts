import { Chord } from 'tonal'
import { defaultMetronome, readMetronome, type MetronomeSettings } from '../theory/metronome.ts'
import {
  isCircleKey,
  isScaleKind,
  type BoardMode,
  type CircleKey,
  type Instrument,
  type LabelMode,
  type MinorVariant,
  type Mode,
  type ScaleKind,
  type Timbre,
  type TimeSignature,
} from '../theory/music.ts'
import { chartFromSlots, emptyChart, normalizeChart, slotsFromChart, type Chart, type DrumHit, type NoteEvent } from './chart.ts'

const SESSION_KEY = 'tonara.session.v1'
const LIBRARY_KEY = 'tonara.library.v1'
const SESSION_KEY_V2 = 'tonara.session.v2'
const LIBRARY_KEY_V2 = 'tonara.library.v2'
const TIME_SIGNATURES: TimeSignature[] = ['4/4', '3/4', '6/8', '5/8']

export interface ChordSlot {
  id: string
  symbol: string
}

export interface SessionState {
  tonic: CircleKey
  mode: Mode
  minorVariant: MinorVariant
  sevenths: boolean
  progression: ChordSlot[]
  chart: Chart
  selectedMeasureId: string | null
  selectedBeat: number
  selectedId: string | null
  bpm: number
  timeSig: TimeSignature
  loop: boolean
  metronome: boolean
  click: MetronomeSettings
  instrument: Instrument
  timbre: Timbre
  boardMode: BoardMode
  scaleKind: ScaleKind
  labelMode: LabelMode
  bassPosition: number | 'all'
  guitarShapeId: string
  tab: 'circle' | 'progression' | 'fretboard'
}

export interface SavedSong {
  id: string
  name: string
  tonic: CircleKey
  mode: Mode
  minorVariant: MinorVariant
  sevenths: boolean
  slots: { symbol: string }[]
  chart: Chart
  bpm: number
  timeSig: TimeSignature
  savedAt: number
}

export function createId(): string {
  return crypto.randomUUID()
}

export function defaultSession(): SessionState {
  const progression: ChordSlot[] = [
    { id: 'seed-c', symbol: 'C' },
    { id: 'seed-am', symbol: 'Am' },
    { id: 'seed-f', symbol: 'F' },
    { id: 'seed-g', symbol: 'G' },
  ]
  const chart = chartFromSlots(progression, '4/4')
  return {
    tonic: 'C',
    mode: 'major',
    minorVariant: 'natural',
    sevenths: false,
    progression,
    chart,
    selectedMeasureId: chart.measures[0]?.id ?? null,
    selectedBeat: 0,
    selectedId: progression[0]?.id ?? null,
    bpm: 120,
    timeSig: '4/4',
    loop: true,
    metronome: false,
    click: defaultMetronome(),
    instrument: 'bass',
    timbre: 'clean',
    boardMode: 'chord',
    scaleKind: 'auto',
    labelMode: 'name',
    bassPosition: 0,
    guitarShapeId: 'all',
    tab: 'circle',
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function readChord(value: unknown): ChordSlot | null {
  if (!isRecord(value) || typeof value.symbol !== 'string' || typeof value.id !== 'string') return null
  if (!Chord.get(value.symbol).tonic) return null
  return { id: value.id, symbol: value.symbol }
}

function readChart(value: unknown, timeSig: TimeSignature, slots: ChordSlot[]): Chart {
  if (!isRecord(value) || !Array.isArray(value.measures) || !Array.isArray(value.sections)) {
    return slots.length > 0 ? chartFromSlots(slots, timeSig) : emptyChart(timeSig)
  }
  const measures = value.measures.flatMap((item) => {
    if (!isRecord(item) || typeof item.id !== 'string') return []
    const measureSig = TIME_SIGNATURES.find((signature) => signature === item.timeSig) ?? timeSig
    const chords = Array.isArray(item.chords)
      ? item.chords.flatMap((chord) => {
          if (!isRecord(chord) || typeof chord.id !== 'string' || typeof chord.symbol !== 'string') return []
          if (!Chord.get(chord.symbol).tonic) return []
          if (typeof chord.startTick !== 'number' || typeof chord.durationTicks !== 'number') return []
          return [{ id: chord.id, symbol: chord.symbol, startTick: chord.startTick, durationTicks: chord.durationTicks }]
        })
      : []
    const drums: DrumHit[] = Array.isArray(item.drums)
      ? item.drums.flatMap((hit) => {
          if (!isRecord(hit) || typeof hit.tick !== 'number') return []
          if (hit.voice !== 'kick' && hit.voice !== 'snare' && hit.voice !== 'hat') return []
          return [{
            tick: hit.tick,
            voice: hit.voice,
            velocity: typeof hit.velocity === 'number' ? hit.velocity : 0.8,
            accent: hit.accent === true,
          }]
        })
      : []
    const bass: NoteEvent[] = Array.isArray(item.bass)
      ? item.bass.flatMap((note) => {
          if (!isRecord(note) || typeof note.id !== 'string' || typeof note.midi !== 'number') return []
          if (typeof note.startTick !== 'number' || typeof note.durationTicks !== 'number') return []
          const position =
            isRecord(note.position) && typeof note.position.string === 'number' && typeof note.position.fret === 'number'
              ? { string: note.position.string, fret: note.position.fret }
              : null
          return [{
            id: note.id,
            midi: note.midi,
            startTick: note.startTick,
            durationTicks: note.durationTicks,
            velocity: typeof note.velocity === 'number' ? note.velocity : 0.8,
            pitchMode: note.pitchMode === 'degree' ? 'degree' as const : 'absolute' as const,
            degree: typeof note.degree === 'string' ? note.degree : null,
            position,
          }]
        })
      : []
    return [{ id: item.id, timeSig: measureSig, chords, drums, bass }]
  })
  const sections = value.sections.flatMap((item) => {
    if (!isRecord(item) || typeof item.id !== 'string' || typeof item.name !== 'string' || !Array.isArray(item.measureIds)) {
      return []
    }
    return [{ id: item.id, name: item.name, measureIds: item.measureIds.filter((id): id is string => typeof id === 'string') }]
  })
  if (measures.length === 0) return slots.length > 0 ? chartFromSlots(slots, timeSig) : emptyChart(timeSig)
  return normalizeChart({ measures, sections }, timeSig)
}

export function loadSession(): SessionState {
  const fallback = defaultSession()
  try {
    const rawV2 = localStorage.getItem(SESSION_KEY_V2)
    const raw = rawV2 ?? localStorage.getItem(SESSION_KEY)
    if (!raw) return fallback
    const data = JSON.parse(raw) as unknown
    if (!isRecord(data)) return fallback
    const storedSlots = Array.isArray(data.progression)
      ? data.progression.map(readChord).filter((slot): slot is ChordSlot => slot !== null)
      : fallback.progression
    const tonic = typeof data.tonic === 'string' && isCircleKey(data.tonic) ? data.tonic : fallback.tonic
    const mode = data.mode === 'minor' ? 'minor' : 'major'
    const minorVariant = data.minorVariant === 'harmonic' ? 'harmonic' : 'natural'
    const timeSig = TIME_SIGNATURES.find((signature) => signature === data.timeSig) ?? '4/4'
    const bpm = typeof data.bpm === 'number' ? Math.min(220, Math.max(40, Math.round(data.bpm))) : 120
    const chart = readChart(data.chart, timeSig, storedSlots)
    const progression = slotsFromChart(chart)
    const selectedId =
      typeof data.selectedId === 'string' && progression.some((slot) => slot.id === data.selectedId)
        ? data.selectedId
        : (progression[0]?.id ?? null)
    const selectedMeasureId =
      typeof data.selectedMeasureId === 'string' && chart.measures.some((measure) => measure.id === data.selectedMeasureId)
        ? data.selectedMeasureId
        : (chart.measures[0]?.id ?? null)
    const selectedBeat =
      typeof data.selectedBeat === 'number' && data.selectedBeat >= 0 ? Math.floor(data.selectedBeat) : 0
    const bassPosition =
      data.bassPosition === 'all' || (typeof data.bassPosition === 'number' && data.bassPosition >= 0 && data.bassPosition <= 20)
        ? data.bassPosition
        : 0
    return {
      tonic,
      mode,
      minorVariant,
      sevenths: data.sevenths === true,
      progression,
      chart,
      selectedMeasureId,
      selectedBeat,
      selectedId,
      bpm,
      timeSig,
      loop: data.loop !== false,
      metronome: data.metronome === true,
      click: readMetronome(data.click),
      instrument: data.instrument === 'guitar' ? 'guitar' : 'bass',
      timbre: data.timbre === 'warm' || data.timbre === 'slap' ? data.timbre : 'clean',
      boardMode: data.boardMode === 'scale' ? 'scale' : 'chord',
      scaleKind: isScaleKind(data.scaleKind) ? data.scaleKind : 'auto',
      labelMode: data.labelMode === 'degree' ? 'degree' : 'name',
      bassPosition,
      guitarShapeId: typeof data.guitarShapeId === 'string' ? data.guitarShapeId : 'all',
      tab: data.tab === 'progression' || data.tab === 'fretboard' ? data.tab : 'circle',
    }
  } catch {
    return fallback
  }
}

export function saveSession(session: SessionState) {
  localStorage.setItem(SESSION_KEY_V2, JSON.stringify(session))
}

export function loadLibrary(): SavedSong[] {
  try {
    const raw = localStorage.getItem(LIBRARY_KEY_V2) ?? localStorage.getItem(LIBRARY_KEY)
    if (!raw) return []
    const data = JSON.parse(raw) as unknown
    if (!Array.isArray(data)) return []
    return data.flatMap((item) => {
      if (!isRecord(item) || typeof item.name !== 'string' || typeof item.id !== 'string') return []
      if (typeof item.tonic !== 'string' || !isCircleKey(item.tonic)) return []
      const slots = Array.isArray(item.slots)
        ? item.slots.flatMap((slot) => {
            if (!isRecord(slot) || typeof slot.symbol !== 'string' || !Chord.get(slot.symbol).tonic) return []
            return [{ symbol: slot.symbol }]
          })
        : []
      const timeSig = TIME_SIGNATURES.find((signature) => signature === item.timeSig) ?? '4/4'
      const chart = readChart(item.chart, timeSig, slots.map((slot, index) => ({ id: `${item.id}-${index}`, symbol: slot.symbol })))
      const chartSlots = slotsFromChart(chart)
      if (chartSlots.length === 0 && slots.length === 0) return []
      const song: SavedSong = {
        id: item.id,
        name: item.name.slice(0, 40),
        tonic: item.tonic,
        mode: item.mode === 'minor' ? 'minor' : 'major',
        minorVariant: item.minorVariant === 'harmonic' ? 'harmonic' : 'natural',
        sevenths: item.sevenths === true,
        slots: chartSlots.length > 0 ? chartSlots.map((slot) => ({ symbol: slot.symbol })) : slots,
        chart,
        bpm: typeof item.bpm === 'number' ? Math.min(220, Math.max(40, Math.round(item.bpm))) : 120,
        timeSig,
        savedAt: typeof item.savedAt === 'number' ? item.savedAt : Date.now(),
      }
      return [song]
    })
  } catch {
    return []
  }
}

export function saveLibrary(songs: SavedSong[]) {
  localStorage.setItem(LIBRARY_KEY_V2, JSON.stringify(songs.slice(0, 30)))
}
