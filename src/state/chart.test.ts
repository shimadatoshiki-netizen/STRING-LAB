import { describe, expect, it } from 'vitest'
import { beatToTick, ticksPerBeat, ticksPerMeasure } from '../theory/ticks.ts'
import {
  chartFromSlots,
  legacyPlayable,
  normalizeChart,
  placeChord,
  slotsFromChart,
} from './chart.ts'

describe('tick grid', () => {
  it('uses 480 ticks per quarter and fits compound meters', () => {
    expect(ticksPerBeat('4/4')).toBe(480)
    expect(ticksPerMeasure('4/4')).toBe(1920)
    expect(ticksPerBeat('6/8')).toBe(240)
    expect(ticksPerMeasure('6/8')).toBe(1440)
    expect(ticksPerMeasure('5/8')).toBe(1200)
    expect(beatToTick(2, '3/4')).toBe(960)
  })
})

describe('legacy chart migration', () => {
  it('keeps progression, and a full-bar chart stays playable', () => {
    const slots = [
      { id: 'a', symbol: 'C' },
      { id: 'b', symbol: 'Am' },
      { id: 'c', symbol: 'F' },
      { id: 'd', symbol: 'G' },
    ]
    const chart = chartFromSlots(slots, '4/4')
    expect(slotsFromChart(chart).map((slot) => slot.symbol)).toEqual(['C', 'Am', 'F', 'G'])
    expect(chart.measures).toHaveLength(4)
    expect(chart.measures[0]?.chords[0]?.durationTicks).toBe(1920)
    expect(legacyPlayable(chart, '4/4')).toBe(true)
  })

  it('round-trips a saved chart without changing symbols or timing', () => {
    const base = chartFromSlots([{ id: 'a', symbol: 'C' }], '6/8')
    const chart = placeChord(base, base.measures[0]!.id, 3, 'G')
    const restored = normalizeChart(JSON.parse(JSON.stringify(chart)) as typeof chart, '6/8')
    expect(slotsFromChart(restored).map((slot) => slot.symbol)).toEqual(slotsFromChart(chart).map((slot) => slot.symbol))
    expect(restored.measures[0]?.chords.map((chord) => [chord.symbol, chord.startTick, chord.durationTicks])).toEqual(
      chart.measures[0]?.chords.map((chord) => [chord.symbol, chord.startTick, chord.durationTicks]),
    )
    expect(legacyPlayable(restored, '6/8')).toBe(false)
  })
})
