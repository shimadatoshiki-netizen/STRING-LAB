import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ticksPerBeat } from '../theory/ticks.ts'
import { diatonicChords } from '../theory/music.ts'
import {
  addMeasure,
  addSection,
  appendMeasures,
  applyTimeSig,
  deleteMeasure,
  duplicateMeasure,
  legacyPlayable,
  moveChordInChart,
  moveMeasure,
  placeChord,
  removeChordFromChart,
  renameSection,
  slotsFromChart,
  updateChordTiming,
  type Chart,
} from './chart.ts'
import { familiarDegrees } from './active.ts'
import { cycleAccent, type MetronomeSettings } from '../theory/metronome.ts'
import {
  createId,
  loadLibrary,
  loadSession,
  saveLibrary,
  saveSession,
  type ChordSlot,
  type SavedSong,
  type SessionState,
} from './storage.ts'
import type {
  BoardMode,
  CircleKey,
  Instrument,
  LabelMode,
  MinorVariant,
  Mode,
  ScaleKind,
  Timbre,
  TimeSignature,
} from '../theory/music.ts'

interface SessionApi {
  session: SessionState
  library: SavedSong[]
  setTonic: (tonic: CircleKey) => void
  setMode: (mode: Mode) => void
  setMinorVariant: (variant: MinorVariant) => void
  setSevenths: (sevenths: boolean) => void
  addChord: (symbol: string) => void
  addFamiliar: () => void
  removeChord: (id: string) => void
  moveChord: (id: string, direction: -1 | 1) => void
  selectChord: (id: string) => void
  clearProgression: () => void
  selectMeasure: (measureId: string, beat: number) => void
  setChordTiming: (chordId: string, startBeat: number, durationBeats: number) => void
  addChartMeasure: () => void
  duplicateChartMeasure: (measureId: string) => void
  deleteChartMeasure: (measureId: string) => void
  moveChartMeasure: (measureId: string, direction: -1 | 1) => void
  renameChartSection: (sectionId: string, name: string) => void
  addChartSection: (name: string) => void
  chartPlayable: boolean
  setBpm: (bpm: number) => void
  setTimeSig: (timeSig: TimeSignature) => void
  setLoop: (loop: boolean) => void
  setMetronome: (metronome: boolean) => void
  patchClick: (partial: Partial<MetronomeSettings>) => void
  cycleAccent: (beat: number) => void
  setInstrument: (instrument: Instrument) => void
  setTimbre: (timbre: Timbre) => void
  setBoardMode: (boardMode: BoardMode) => void
  setScaleKind: (scaleKind: ScaleKind) => void
  setLabelMode: (labelMode: LabelMode) => void
  setBassPosition: (bassPosition: number | 'all') => void
  setGuitarShapeId: (guitarShapeId: string) => void
  setTab: (tab: SessionState['tab']) => void
  saveCurrent: (name: string) => void
  loadSong: (id: string) => void
  deleteSong: (id: string) => void
}

const SessionContext = createContext<SessionApi | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionState>(loadSession)
  const [library, setLibrary] = useState<SavedSong[]>(loadLibrary)

  useEffect(() => {
    saveSession(session)
  }, [session])

  useEffect(() => {
    saveLibrary(library)
  }, [library])

  const api = useMemo<SessionApi>(() => {
    const patch = (partial: Partial<SessionState>) => {
      setSession((current) => ({ ...current, ...partial }))
    }
    const withChart = (current: SessionState, chart: Chart, selectedId = current.selectedId): SessionState => {
      const progression = slotsFromChart(chart)
      const selectedMeasureId =
        current.selectedMeasureId && chart.measures.some((measure) => measure.id === current.selectedMeasureId)
          ? current.selectedMeasureId
          : (chart.measures[0]?.id ?? null)
      return {
        ...current,
        chart,
        progression,
        selectedMeasureId,
        selectedId: selectedId && progression.some((slot) => slot.id === selectedId) ? selectedId : (progression[0]?.id ?? null),
      }
    }
    return {
      session,
      library,
      chartPlayable: legacyPlayable(session.chart, session.timeSig),
      setTonic: (tonic) => patch({ tonic }),
      setMode: (mode) => patch({ mode }),
      setMinorVariant: (minorVariant) => patch({ minorVariant }),
      setSevenths: (sevenths) => patch({ sevenths }),
      addChord: (symbol) => {
        setSession((current) => {
          const measureId = current.selectedMeasureId ?? current.chart.measures[0]?.id
          if (!measureId) return current
          const chart = placeChord(current.chart, measureId, current.selectedBeat, symbol)
          const measure = chart.measures.find((item) => item.id === measureId)
          const placed = measure?.chords.find((chord) => chord.startTick === current.selectedBeat * ticksPerBeat(measure.timeSig))
          return withChart(current, chart, placed?.id ?? current.selectedId)
        })
      },
      addFamiliar: () => {
        setSession((current) => {
          const chords = diatonicChords(current.tonic, current.mode, current.minorVariant, current.sevenths)
          const symbols = familiarDegrees(current).flatMap((degree) => {
            const chord = chords[degree]
            return chord ? [chord.symbol] : []
          })
          const chart = appendMeasures(current.chart, symbols, current.timeSig)
          const added = slotsFromChart(chart).slice(-symbols.length)
          return withChart(current, chart, added[0]?.id ?? current.selectedId)
        })
      },
      removeChord: (id) => {
        setSession((current) => withChart(current, removeChordFromChart(current.chart, id)))
      },
      moveChord: (id, direction) => {
        setSession((current) => {
          const index = current.progression.findIndex((slot) => slot.id === id)
          const neighbor = current.progression[index + direction]
          const chart = moveChordInChart(current.chart, id, direction)
          return withChart(current, chart, neighbor?.id ?? id)
        })
      },
      selectChord: (selectedId) => patch({ selectedId }),
      clearProgression: () =>
        setSession((current) => {
          const chart = applyTimeSig({ sections: [], measures: [] }, current.timeSig)
          return { ...withChart(current, chart, null), selectedBeat: 0 }
        }),
      selectMeasure: (measureId, beat) => patch({ selectedMeasureId: measureId, selectedBeat: Math.max(0, beat) }),
      setChordTiming: (chordId, startBeat, durationBeats) => {
        setSession((current) => withChart(current, updateChordTiming(current.chart, chordId, startBeat, durationBeats), chordId))
      },
      addChartMeasure: () => {
        setSession((current) => {
          const chart = addMeasure(current.chart, current.timeSig)
          const measureId = chart.measures[chart.measures.length - 1]?.id ?? current.selectedMeasureId
          return { ...withChart(current, chart), selectedMeasureId: measureId, selectedBeat: 0 }
        })
      },
      duplicateChartMeasure: (measureId) => {
        setSession((current) => withChart(current, duplicateMeasure(current.chart, measureId)))
      },
      deleteChartMeasure: (measureId) => {
        setSession((current) => withChart(current, deleteMeasure(current.chart, measureId, current.timeSig)))
      },
      moveChartMeasure: (measureId, direction) => {
        setSession((current) => withChart(current, moveMeasure(current.chart, measureId, direction)))
      },
      renameChartSection: (sectionId, name) => {
        setSession((current) => withChart(current, renameSection(current.chart, sectionId, name)))
      },
      addChartSection: (name) => {
        setSession((current) => {
          const chart = addSection(current.chart, current.timeSig, name)
          const measureId = chart.measures[chart.measures.length - 1]?.id ?? null
          return { ...withChart(current, chart), selectedMeasureId: measureId, selectedBeat: 0 }
        })
      },
      setBpm: (bpm) => patch({ bpm: Math.min(220, Math.max(40, Math.round(bpm))) }),
      setTimeSig: (timeSig) => {
        setSession((current) => ({ ...withChart(current, applyTimeSig(current.chart, timeSig)), timeSig, selectedBeat: 0 }))
      },
      setLoop: (loop) => patch({ loop }),
      setMetronome: (metronome) => patch({ metronome }),
      patchClick: (partial) => {
        setSession((current) => ({ ...current, click: { ...current.click, ...partial } }))
      },
      cycleAccent: (beat) => {
        setSession((current) => {
          const accents = current.click.accents.slice()
          accents[beat] = cycleAccent(accents[beat] ?? 'normal')
          return { ...current, click: { ...current.click, accents } }
        })
      },
      setInstrument: (instrument) => patch({ instrument }),
      setTimbre: (timbre) => patch({ timbre }),
      setBoardMode: (boardMode) => patch({ boardMode }),
      setScaleKind: (scaleKind) => patch({ scaleKind }),
      setLabelMode: (labelMode) => patch({ labelMode }),
      setBassPosition: (bassPosition) => patch({ bassPosition }),
      setGuitarShapeId: (guitarShapeId) => patch({ guitarShapeId }),
      setTab: (tab) => patch({ tab }),
      saveCurrent: (name) => {
        const trimmed = name.trim()
        if (!trimmed || session.progression.length === 0) return
        const song: SavedSong = {
          id: createId(),
          name: trimmed.slice(0, 40),
          tonic: session.tonic,
          mode: session.mode,
          minorVariant: session.minorVariant,
          sevenths: session.sevenths,
          slots: session.progression.map((slot: ChordSlot) => ({ symbol: slot.symbol })),
          chart: session.chart,
          bpm: session.bpm,
          timeSig: session.timeSig,
          savedAt: Date.now(),
        }
        setLibrary((current) => [song, ...current].slice(0, 30))
      },
      loadSong: (id) => {
        const song = library.find((item) => item.id === id)
        if (!song) return
        const chart = song.chart.measures.length > 0 ? song.chart : applyTimeSig({ sections: [], measures: [] }, song.timeSig)
        const progression = slotsFromChart(chart)
        setSession((current) => ({
          ...current,
          tonic: song.tonic,
          mode: song.mode,
          minorVariant: song.minorVariant,
          sevenths: song.sevenths,
          progression,
          chart,
          selectedId: progression[0]?.id ?? null,
          selectedMeasureId: chart.measures[0]?.id ?? null,
          selectedBeat: 0,
          bpm: song.bpm,
          timeSig: song.timeSig,
          tab: 'fretboard',
        }))
      },
      deleteSong: (id) => {
        setLibrary((current) => current.filter((song) => song.id !== id))
      },
    }
  }, [library, session])

  return <SessionContext.Provider value={api}>{children}</SessionContext.Provider>
}

export function useSession() {
  const value = useContext(SessionContext)
  if (!value) throw new Error('SessionProvider の内側で使ってください')
  return value
}
