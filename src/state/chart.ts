import { Chord } from 'tonal'
import { beatCount, beatToTick, ticksPerBeat, ticksPerMeasure } from '../theory/ticks.ts'
import type { TimeSignature } from '../theory/music.ts'
import type { ChordSlot } from './storage.ts'

export const SECTION_PRESETS = ['Intro', 'Verse', 'Chorus', 'Bridge', 'Outro'] as const

export interface ChordEvent {
  id: string
  symbol: string
  startTick: number
  durationTicks: number
}

/** Reserved for later bass and TAB editing. Pitch and fingering stay separate. */
export interface NoteEvent {
  id: string
  midi: number
  startTick: number
  durationTicks: number
  velocity: number
  pitchMode: 'absolute' | 'degree'
  degree: string | null
  position: { string: number; fret: number } | null
}

export interface DrumHit {
  tick: number
  voice: 'kick' | 'snare' | 'hat'
  velocity: number
  accent: boolean
}

export interface Measure {
  id: string
  timeSig: TimeSignature
  chords: ChordEvent[]
  drums: DrumHit[]
  bass: NoteEvent[]
}

export interface Section {
  id: string
  name: string
  measureIds: string[]
}

export interface Chart {
  sections: Section[]
  measures: Measure[]
}

export interface ChartCursor {
  measureId: string | null
  beat: number
}

function newId(): string {
  return crypto.randomUUID()
}

export function emptyMeasure(timeSig: TimeSignature, id = newId()): Measure {
  return { id, timeSig, chords: [], drums: [], bass: [] }
}

export function emptyChart(timeSig: TimeSignature): Chart {
  const measure = emptyMeasure(timeSig)
  return {
    sections: [{ id: newId(), name: 'Verse', measureIds: [measure.id] }],
    measures: [measure],
  }
}

export function chartFromSlots(slots: { id?: string; symbol: string }[], timeSig: TimeSignature): Chart {
  if (slots.length === 0) return emptyChart(timeSig)
  const measures = slots.map((slot) => {
    const measure = emptyMeasure(timeSig)
    measure.chords = [
      {
        id: slot.id ?? newId(),
        symbol: slot.symbol,
        startTick: 0,
        durationTicks: ticksPerMeasure(timeSig),
      },
    ]
    return measure
  })
  return {
    sections: [{ id: newId(), name: 'Verse', measureIds: measures.map((measure) => measure.id) }],
    measures,
  }
}

export function orderedMeasures(chart: Chart): Measure[] {
  const byId = new Map(chart.measures.map((measure) => [measure.id, measure]))
  return chart.sections.flatMap((section) =>
    section.measureIds.flatMap((id) => {
      const measure = byId.get(id)
      return measure ? [measure] : []
    }),
  )
}

export function slotsFromChart(chart: Chart): ChordSlot[] {
  return orderedMeasures(chart).flatMap((measure) =>
    [...measure.chords]
      .sort((a, b) => a.startTick - b.startTick)
      .map((chord) => ({ id: chord.id, symbol: chord.symbol })),
  )
}

/** Current playback sounds one chord for a whole bar, in order. */
export function legacyPlayable(chart: Chart, timeSig: TimeSignature): boolean {
  const measures = orderedMeasures(chart)
  if (measures.length === 0) return false
  return measures.every((measure) => {
    if (measure.timeSig !== timeSig || measure.chords.length !== 1) return false
    const chord = measure.chords[0]
    return Boolean(chord && chord.startTick === 0 && chord.durationTicks === ticksPerMeasure(measure.timeSig))
  })
}

export function findChord(chart: Chart, chordId: string): { measure: Measure; chord: ChordEvent } | null {
  for (const measure of chart.measures) {
    const chord = measure.chords.find((item) => item.id === chordId)
    if (chord) return { measure, chord }
  }
  return null
}

function sortChords(chords: ChordEvent[]): ChordEvent[] {
  return [...chords].sort((a, b) => a.startTick - b.startTick)
}

function clampChord(chord: ChordEvent, timeSig: TimeSignature): ChordEvent | null {
  const length = ticksPerMeasure(timeSig)
  const step = ticksPerBeat(timeSig)
  const startTick = Math.min(length - step, Math.max(0, Math.round(chord.startTick / step) * step))
  const durationTicks = Math.min(length - startTick, Math.max(step, Math.round(chord.durationTicks / step) * step))
  if (durationTicks < step) return null
  return { ...chord, startTick, durationTicks }
}

export function normalizeChart(chart: Chart, fallbackSig: TimeSignature): Chart {
  const measures = chart.measures.map((measure) => {
    const timeSig = measure.timeSig || fallbackSig
    const chords = sortChords(measure.chords.flatMap((chord) => {
      if (!Chord.get(chord.symbol).tonic) return []
      const clamped = clampChord(chord, timeSig)
      return clamped ? [clamped] : []
    }))
    const kept: ChordEvent[] = []
    for (const chord of chords) {
      const previous = kept[kept.length - 1]
      if (previous && chord.startTick < previous.startTick + previous.durationTicks) {
        previous.durationTicks = chord.startTick - previous.startTick
        if (previous.durationTicks < ticksPerBeat(timeSig)) kept.pop()
      }
      kept.push(chord)
    }
    return { ...measure, timeSig, chords: kept, drums: measure.drums ?? [], bass: measure.bass ?? [] }
  })
  const known = new Set(measures.map((measure) => measure.id))
  const sections = chart.sections
    .map((section) => ({
      ...section,
      name: section.name.trim().slice(0, 24) || 'Section',
      measureIds: section.measureIds.filter((id) => known.has(id)),
    }))
    .filter((section) => section.measureIds.length > 0)
  const placed = new Set(sections.flatMap((section) => section.measureIds))
  const missing = measures.filter((measure) => !placed.has(measure.id)).map((measure) => measure.id)
  if (missing.length > 0) {
    if (sections.length === 0) sections.push({ id: newId(), name: 'Verse', measureIds: missing })
    else sections[sections.length - 1]?.measureIds.push(...missing)
  }
  if (measures.length === 0) return emptyChart(fallbackSig)
  return { sections, measures }
}

export function placeChord(chart: Chart, measureId: string, beat: number, symbol: string, chordId = newId()): Chart {
  if (!Chord.get(symbol).tonic) return chart
  return {
    ...chart,
    measures: chart.measures.map((measure) => {
      if (measure.id !== measureId) return measure
      const startTick = beatToTick(Math.max(0, Math.min(beatCount(measure.timeSig) - 1, beat)), measure.timeSig)
      const step = ticksPerBeat(measure.timeSig)
      const existing = measure.chords.find((chord) => chord.startTick === startTick)
      if (existing) {
        return {
          ...measure,
          chords: measure.chords.map((chord) => (chord.id === existing.id ? { ...chord, symbol } : chord)),
        }
      }
      const next = sortChords(measure.chords).find((chord) => chord.startTick > startTick)
      const end = next ? next.startTick : ticksPerMeasure(measure.timeSig)
      const chords = measure.chords.map((chord) => {
        const chordEnd = chord.startTick + chord.durationTicks
        if (chord.startTick < startTick && chordEnd > startTick) {
          return { ...chord, durationTicks: startTick - chord.startTick }
        }
        return chord
      })
      chords.push({ id: chordId, symbol, startTick, durationTicks: Math.max(step, end - startTick) })
      return { ...measure, chords: sortChords(chords) }
    }),
  }
}

export function updateChordTiming(
  chart: Chart,
  chordId: string,
  startBeat: number,
  durationBeats: number,
): Chart {
  const found = findChord(chart, chordId)
  if (!found) return chart
  const { measure } = found
  const beats = beatCount(measure.timeSig)
  const start = Math.max(0, Math.min(beats - 1, Math.round(startBeat)))
  const duration = Math.max(1, Math.min(beats - start, Math.round(durationBeats)))
  const startTick = beatToTick(start, measure.timeSig)
  const endTick = beatToTick(start + duration, measure.timeSig)
  const others = measure.chords.filter((chord) => chord.id !== chordId)
  if (others.some((chord) => chord.startTick === startTick)) return chart
  const next = sortChords(others).find((chord) => chord.startTick > startTick)
  const limit = next ? next.startTick : ticksPerMeasure(measure.timeSig)
  const durationTicks = Math.min(endTick, limit) - startTick
  if (durationTicks < ticksPerBeat(measure.timeSig)) return chart
  return {
    ...chart,
    measures: chart.measures.map((item) => {
      if (item.id !== measure.id) return item
      const chords = item.chords.map((chord) => {
        if (chord.id === chordId) return { ...chord, startTick, durationTicks }
        const chordEnd = chord.startTick + chord.durationTicks
        if (chord.startTick < startTick && chordEnd > startTick) {
          return { ...chord, durationTicks: startTick - chord.startTick }
        }
        return chord
      })
      return { ...item, chords: sortChords(chords) }
    }),
  }
}

export function removeChordFromChart(chart: Chart, chordId: string): Chart {
  return {
    ...chart,
    measures: chart.measures.map((measure) => ({
      ...measure,
      chords: measure.chords.filter((chord) => chord.id !== chordId),
    })),
  }
}

export function appendMeasures(chart: Chart, symbols: string[], timeSig: TimeSignature): Chart {
  if (symbols.length === 0) return chart
  const added = symbols.map((symbol) => {
    const measure = emptyMeasure(timeSig)
    measure.chords = [{ id: newId(), symbol, startTick: 0, durationTicks: ticksPerMeasure(timeSig) }]
    return measure
  })
  const sections = chart.sections.map((section) => ({ ...section, measureIds: [...section.measureIds] }))
  const last = sections[sections.length - 1]
  if (!last) {
    return {
      sections: [{ id: newId(), name: 'Verse', measureIds: added.map((measure) => measure.id) }],
      measures: [...chart.measures, ...added],
    }
  }
  last.measureIds.push(...added.map((measure) => measure.id))
  return { sections, measures: [...chart.measures, ...added] }
}

export function addMeasure(chart: Chart, timeSig: TimeSignature, sectionId?: string): Chart {
  const measure = emptyMeasure(timeSig)
  const sections = chart.sections.map((section) => ({ ...section, measureIds: [...section.measureIds] }))
  const target = sections.find((section) => section.id === sectionId) ?? sections[sections.length - 1]
  if (!target) {
    return { sections: [{ id: newId(), name: 'Verse', measureIds: [measure.id] }], measures: [measure] }
  }
  target.measureIds.push(measure.id)
  return { sections, measures: [...chart.measures, measure] }
}

export function duplicateMeasure(chart: Chart, measureId: string): Chart {
  const source = chart.measures.find((measure) => measure.id === measureId)
  if (!source) return chart
  const copy: Measure = {
    ...source,
    id: newId(),
    chords: source.chords.map((chord) => ({ ...chord, id: newId() })),
    drums: source.drums.map((hit) => ({ ...hit })),
    bass: source.bass.map((note) => ({ ...note, id: newId(), position: note.position ? { ...note.position } : null })),
  }
  const sections = chart.sections.map((section) => {
    const index = section.measureIds.indexOf(measureId)
    if (index < 0) return { ...section, measureIds: [...section.measureIds] }
    const measureIds = [...section.measureIds]
    measureIds.splice(index + 1, 0, copy.id)
    return { ...section, measureIds }
  })
  return { sections, measures: [...chart.measures, copy] }
}

export function deleteMeasure(chart: Chart, measureId: string, timeSig: TimeSignature): Chart {
  const measures = chart.measures.filter((measure) => measure.id !== measureId)
  const sections = chart.sections
    .map((section) => ({ ...section, measureIds: section.measureIds.filter((id) => id !== measureId) }))
    .filter((section) => section.measureIds.length > 0)
  if (measures.length === 0) return emptyChart(timeSig)
  return { sections, measures }
}

export function moveMeasure(chart: Chart, measureId: string, direction: -1 | 1): Chart {
  const order = orderedMeasures(chart).map((measure) => measure.id)
  const index = order.indexOf(measureId)
  const next = index + direction
  if (index < 0 || next < 0 || next >= order.length) return chart
  const swapped = order.slice()
  const current = swapped[index]
  const other = swapped[next]
  if (!current || !other) return chart
  swapped[index] = other
  swapped[next] = current
  const sections = chart.sections.map((section) => ({ ...section, measureIds: [] as string[] }))
  let cursor = 0
  for (const section of chart.sections) {
    const target = sections.find((item) => item.id === section.id)
    if (!target) continue
    target.measureIds = swapped.slice(cursor, cursor + section.measureIds.length)
    cursor += section.measureIds.length
  }
  return { ...chart, sections }
}

export function renameSection(chart: Chart, sectionId: string, name: string): Chart {
  return {
    ...chart,
    sections: chart.sections.map((section) =>
      section.id === sectionId ? { ...section, name: name.trim().slice(0, 24) || section.name } : section,
    ),
  }
}

export function addSection(chart: Chart, timeSig: TimeSignature, name: string): Chart {
  const measure = emptyMeasure(timeSig)
  return {
    measures: [...chart.measures, measure],
    sections: [...chart.sections, { id: newId(), name: name.trim().slice(0, 24) || 'Section', measureIds: [measure.id] }],
  }
}

export function applyTimeSig(chart: Chart, timeSig: TimeSignature): Chart {
  return normalizeChart(
    {
      ...chart,
      measures: chart.measures.map((measure) => ({ ...measure, timeSig })),
    },
    timeSig,
  )
}

export function moveChordInChart(chart: Chart, chordId: string, direction: -1 | 1): Chart {
  const slots = slotsFromChart(chart)
  const index = slots.findIndex((slot) => slot.id === chordId)
  const next = index + direction
  if (index < 0 || next < 0 || next >= slots.length) return chart
  const current = findChord(chart, chordId)
  const neighborId = slots[next]?.id
  const neighbor = neighborId ? findChord(chart, neighborId) : null
  if (!current || !neighbor) return chart
  return {
    ...chart,
    measures: chart.measures.map((measure) => ({
      ...measure,
      chords: measure.chords.map((chord) => {
        if (chord.id === current.chord.id) return { ...chord, symbol: neighbor.chord.symbol }
        if (chord.id === neighbor.chord.id) return { ...chord, symbol: current.chord.symbol }
        return chord
      }),
    })),
  }
}
