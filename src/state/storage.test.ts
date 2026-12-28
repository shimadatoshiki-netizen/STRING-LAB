import { beforeEach, describe, expect, it } from 'vitest'
import { chartFromSlots, placeChord, slotsFromChart } from './chart.ts'
import { loadLibrary, loadSession, saveLibrary, saveSession, type SavedSong, type SessionState } from './storage.ts'

const store = new Map<string, string>()

beforeEach(() => {
  store.clear()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value)
      },
      removeItem: (key: string) => {
        store.delete(key)
      },
    },
  })
})

describe('legacy storage migration', () => {
  it('keeps progression, BPM, meter, and key from session v1', () => {
    const v1 = {
      tonic: 'G',
      mode: 'minor',
      minorVariant: 'harmonic',
      sevenths: true,
      progression: [
        { id: 'g1', symbol: 'Gm' },
        { id: 'g2', symbol: 'Eb' },
        { id: 'g3', symbol: 'F' },
      ],
      selectedId: 'g2',
      bpm: 96,
      timeSig: '6/8',
      loop: false,
      metronome: true,
      instrument: 'guitar',
      tab: 'fretboard',
    }
    localStorage.setItem('tonara.session.v1', JSON.stringify(v1))

    const loaded = loadSession()

    expect(loaded.tonic).toBe('G')
    expect(loaded.mode).toBe('minor')
    expect(loaded.minorVariant).toBe('harmonic')
    expect(loaded.bpm).toBe(96)
    expect(loaded.timeSig).toBe('6/8')
    expect(loaded.scaleKind).toBe('auto')
    expect(loaded.progression.map((slot) => slot.symbol)).toEqual(['Gm', 'Eb', 'F'])
    expect(loaded.chart.measures).toHaveLength(3)
    expect(loaded.chart.measures.every((measure) => measure.timeSig === '6/8')).toBe(true)
    expect(loaded.chart.measures[0]?.chords[0]?.durationTicks).toBe(1440)
    expect(localStorage.getItem('tonara.session.v1')).toBe(JSON.stringify(v1))
    expect(localStorage.getItem('tonara.library.v1')).toBeNull()
  })

  it('keeps saved songs from library v1', () => {
    const v1 = [
      {
        id: 'song-1',
        name: '夜の進行',
        tonic: 'A',
        mode: 'major',
        minorVariant: 'natural',
        sevenths: false,
        slots: [{ symbol: 'A' }, { symbol: 'F#m' }, { symbol: 'D' }, { symbol: 'E' }],
        bpm: 88,
        timeSig: '3/4',
        savedAt: 1,
      },
    ]
    localStorage.setItem('tonara.library.v1', JSON.stringify(v1))

    const songs = loadLibrary()

    expect(songs).toHaveLength(1)
    expect(songs[0]?.name).toBe('夜の進行')
    expect(songs[0]?.tonic).toBe('A')
    expect(songs[0]?.bpm).toBe(88)
    expect(songs[0]?.timeSig).toBe('3/4')
    expect(songs[0]?.slots.map((slot) => slot.symbol)).toEqual(['A', 'F#m', 'D', 'E'])
    expect(songs[0]?.chart.measures).toHaveLength(4)
    expect(localStorage.getItem('tonara.library.v1')).toBe(JSON.stringify(v1))
  })
})

describe('v2 save and reload', () => {
  it('round-trips a split chart without changing timing, key, BPM, or meter', () => {
    const session = loadSession()
    const base = chartFromSlots([{ id: 'c1', symbol: 'C' }], '6/8')
    const chart = placeChord(base, base.measures[0]!.id, 3, 'G')
    const next: SessionState = {
      ...session,
      tonic: 'C',
      mode: 'major',
      bpm: 104,
      timeSig: '6/8',
      scaleKind: 'dorian',
      chart,
      progression: slotsFromChart(chart),
      selectedId: chart.measures[0]?.chords[0]?.id ?? null,
      selectedMeasureId: chart.measures[0]?.id ?? null,
      selectedBeat: 3,
    }

    saveSession(next)
    const restored = loadSession()

    expect(localStorage.getItem('tonara.session.v2')).toBeTruthy()
    expect(restored.tonic).toBe('C')
    expect(restored.bpm).toBe(104)
    expect(restored.timeSig).toBe('6/8')
    expect(restored.scaleKind).toBe('dorian')
    expect(restored.selectedBeat).toBe(3)
    expect(restored.chart.measures[0]?.chords.map((chord) => [chord.symbol, chord.startTick, chord.durationTicks])).toEqual(
      chart.measures[0]?.chords.map((chord) => [chord.symbol, chord.startTick, chord.durationTicks]),
    )

    const song: SavedSong = {
      id: 'song-2',
      name: '分割小節',
      tonic: 'C',
      mode: 'major',
      minorVariant: 'natural',
      sevenths: false,
      slots: restored.progression.map((slot) => ({ symbol: slot.symbol })),
      chart: restored.chart,
      bpm: restored.bpm,
      timeSig: restored.timeSig,
      savedAt: 2,
    }
    saveLibrary([song])
    const library = loadLibrary()
    expect(library[0]?.chart.measures[0]?.chords.map((chord) => chord.symbol)).toEqual(['C', 'G'])
    expect(library[0]?.bpm).toBe(104)
    expect(library[0]?.timeSig).toBe('6/8')
    expect(localStorage.getItem('tonara.library.v2')).toBeTruthy()
  })
})
