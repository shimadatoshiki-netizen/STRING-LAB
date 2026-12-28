import { useAudio } from '../audio/AudioProvider.tsx'
import { legacyPlayable, orderedMeasures, SECTION_PRESETS } from '../state/chart.ts'
import { useSession } from '../state/session.tsx'
import { beatCount, tickToBeat } from '../theory/ticks.ts'
import { diatonicChords, displayChordSymbol, romanForSymbol } from '../theory/music.ts'
import { cn } from './cn.ts'
import { CustomChordPicker } from './CustomChordPicker.tsx'
import { DiatonicChordPicker } from './DiatonicChordPicker.tsx'

export function ChartEditor() {
  const {
    session,
    chartPlayable,
    selectMeasure,
    selectChord,
    addChord,
    setChordTiming,
    addChartMeasure,
    duplicateChartMeasure,
    deleteChartMeasure,
    moveChartMeasure,
    renameChartSection,
    addChartSection,
    removeChord,
  } = useSession()
  const audio = useAudio()
  const measures = orderedMeasures(session.chart)
  const chords = diatonicChords(session.tonic, session.mode, session.minorVariant, session.sevenths)
  const playingMeasure = audio.playing && chartPlayable && audio.index != null ? measures[audio.index] : null
  const focusIndex = playingMeasure
    ? measures.findIndex((measure) => measure.id === playingMeasure.id)
    : Math.max(0, measures.findIndex((measure) => measure.id === session.selectedMeasureId))
  const currentChord = playingMeasure?.chords[0] ?? measures[focusIndex]?.chords.find((chord) => chord.id === session.selectedId) ?? measures[focusIndex]?.chords[0]
  const nextChord = (() => {
    const flat = measures.flatMap((measure) => measure.chords.map((chord) => ({ measure, chord })))
    const index = flat.findIndex((item) => item.chord.id === currentChord?.id)
    return index >= 0 ? flat[index + 1]?.chord ?? null : null
  })()
  const lookahead = measures.slice(focusIndex, focusIndex + 4)
  const selectedChord = measures.flatMap((measure) => measure.chords).find((chord) => chord.id === session.selectedId) ?? null
  const selectedMeasure = measures.find((measure) => measure.chords.some((chord) => chord.id === selectedChord?.id)) ?? null

  return (
    <div className="space-y-3" data-testid="chart-editor">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm font-medium">コード譜</p>
          <p className="text-xs text-muted">
            現在 {currentChord ? displayChordSymbol(currentChord.symbol) : '—'}
            {' · '}
            次 {nextChord ? displayChordSymbol(nextChord.symbol) : '—'}
          </p>
        </div>
        <p className="text-xs text-muted">
          {session.tonic}
          {session.mode === 'minor' ? 'm' : ''} · {session.timeSig} · {session.bpm} BPM
        </p>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1" aria-label="先の小節">
        {lookahead.map((measure, index) => (
          <span key={measure.id} className="shrink-0 rounded-full bg-white/6 px-3 py-1 text-xs text-paper">
            {index === 0 ? '今 ' : `${index}小節先 `}
            {measure.chords.map((chord) => displayChordSymbol(chord.symbol)).join(' / ') || '空'}
          </span>
        ))}
      </div>

      {!legacyPlayable(session.chart, session.timeSig) && session.progression.length > 0 && (
        <p className="text-xs text-dom">
          1小節に複数のコードがある配置などは、今の再生では鳴らせません。拍単位の再生は Phase 2 で対応します。
        </p>
      )}

      <div className="space-y-2">
        <p className="text-xs text-muted">
          選択中: {measures.findIndex((measure) => measure.id === session.selectedMeasureId) + 1}小節目 {session.selectedBeat + 1}拍目。コードを選ぶとここへ入ります。
        </p>
        <DiatonicChordPicker chords={chords} onPick={addChord} />
        <CustomChordPicker
          tonic={session.tonic}
          mode={session.mode}
          variant={session.minorVariant}
          sevenths={session.sevenths}
          onPick={addChord}
        />
      </div>

      {session.chart.sections.map((section) => (
        <div key={section.id} className="space-y-2">
          <label className="flex items-center gap-2 text-xs text-muted">
            セクション
            <select
              aria-label="セクション名"
              value={SECTION_PRESETS.includes(section.name as (typeof SECTION_PRESETS)[number]) ? section.name : 'custom'}
              onChange={(event) => {
                if (event.target.value !== 'custom') renameChartSection(section.id, event.target.value)
              }}
              className="h-8 rounded-full border border-line bg-ink px-2 text-paper"
            >
              {SECTION_PRESETS.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
              <option value="custom">{SECTION_PRESETS.includes(section.name as (typeof SECTION_PRESETS)[number]) ? 'その他' : section.name}</option>
            </select>
          </label>
          <div className="grid grid-cols-4 gap-1 md:gap-2">
            {section.measureIds.map((measureId) => {
              const measure = measures.find((item) => item.id === measureId)
              if (!measure) return null
              const number = measures.findIndex((item) => item.id === measure.id) + 1
              const beats = beatCount(measure.timeSig)
              const selected = session.selectedMeasureId === measure.id
              const current = playingMeasure?.id === measure.id
              return (
                <article
                  key={measure.id}
                  className={cn(
                    'min-w-0 rounded-xl border bg-panel p-1 md:rounded-2xl md:p-2',
                    current && 'border-tonic',
                    selected && !current && 'border-white/70',
                    !selected && !current && 'border-line',
                  )}
                >
                  <button
                    type="button"
                    className="mb-1 text-[10px] text-muted md:mb-2 md:text-xs"
                    onClick={() => selectMeasure(measure.id, 0)}
                  >
                    {number}
                  </button>
                  <div className="relative h-12 rounded-lg bg-ink/60 md:h-16 md:rounded-xl">
                    {Array.from({ length: beats }, (_, beat) => (
                      <div
                        key={beat}
                        aria-hidden="true"
                        className={cn(
                          'absolute top-0 h-full border-l border-white/10',
                          selected && session.selectedBeat === beat && 'bg-white/10',
                        )}
                        style={{ left: `${(beat / beats) * 100}%`, width: `${100 / beats}%` }}
                      />
                    ))}
                    {measure.chords.map((chord) => {
                      const start = tickToBeat(chord.startTick, measure.timeSig)
                      const span = tickToBeat(chord.durationTicks, measure.timeSig)
                      const roman = romanForSymbol(chord.symbol, chords)
                      return (
                        <button
                          key={chord.id}
                          type="button"
                          onClick={(event) => {
                            const track = event.currentTarget.parentElement
                            const rect = track?.getBoundingClientRect()
                            const beat = rect
                              ? Math.max(0, Math.min(beats - 1, Math.floor(((event.clientX - rect.left) / rect.width) * beats)))
                              : start
                            selectMeasure(measure.id, beat)
                            selectChord(chord.id)
                          }}
                          className={cn(
                            'absolute top-0.5 bottom-0.5 overflow-hidden rounded-md px-0.5 text-left md:top-1 md:bottom-1 md:rounded-lg md:px-1',
                            chord.id === session.selectedId ? 'bg-tonic text-ink' : 'bg-white/10 text-paper',
                          )}
                          style={{ left: `${(start / beats) * 100}%`, width: `${(span / beats) * 100}%` }}
                        >
                          <span className="block text-[9px] leading-none opacity-80 md:text-[10px]">{roman ?? ''}</span>
                          <span className="block font-display text-[11px] leading-tight font-semibold break-words md:text-sm">
                            {displayChordSymbol(chord.symbol)}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                  <div className="mt-1 flex gap-0.5">
                    {Array.from({ length: beats }, (_, beat) => (
                      <button
                        key={beat}
                        type="button"
                        aria-label={`${number}小節目 ${beat + 1}拍目`}
                        aria-pressed={selected && session.selectedBeat === beat}
                        onClick={() => selectMeasure(measure.id, beat)}
                        className={cn(
                          'h-6 min-w-0 flex-1 rounded-md text-[10px] md:h-7 md:text-[11px]',
                          selected && session.selectedBeat === beat ? 'bg-paper text-ink' : 'bg-white/6 text-muted',
                        )}
                      >
                        {beat + 1}
                      </button>
                    ))}
                  </div>
                  <div className="mt-1 grid grid-cols-2 gap-0.5 md:grid-cols-4 md:gap-1">
                    <button type="button" aria-label={`${number}小節目を前へ`} className="h-6 rounded-full bg-white/6 text-[10px] md:h-7 md:text-xs" onClick={() => moveChartMeasure(measure.id, -1)}>
                      ←
                    </button>
                    <button type="button" aria-label={`${number}小節目を後ろへ`} className="h-6 rounded-full bg-white/6 text-[10px] md:h-7 md:text-xs" onClick={() => moveChartMeasure(measure.id, 1)}>
                      →
                    </button>
                    <button type="button" aria-label={`${number}小節目を複製`} className="h-6 rounded-full bg-white/6 text-[10px] md:h-7 md:text-xs" onClick={() => duplicateChartMeasure(measure.id)}>
                      複製
                    </button>
                    <button type="button" aria-label={`${number}小節目を削除`} className="h-6 rounded-full bg-white/6 text-[10px] md:h-7 md:text-xs" onClick={() => deleteChartMeasure(measure.id)}>
                      削除
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      ))}

      {selectedChord && selectedMeasure && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>{displayChordSymbol(selectedChord.symbol)}</span>
          <label className="flex items-center gap-1">
            開始拍
            <input
              aria-label="開始拍"
              type="number"
              min={1}
              max={beatCount(selectedMeasure.timeSig)}
              value={tickToBeat(selectedChord.startTick, selectedMeasure.timeSig) + 1}
              onChange={(event) =>
                setChordTiming(
                  selectedChord.id,
                  Number(event.target.value) - 1,
                  tickToBeat(selectedChord.durationTicks, selectedMeasure.timeSig),
                )
              }
              className="h-8 w-14 rounded-full border border-line bg-ink px-2 text-paper"
            />
          </label>
          <label className="flex items-center gap-1">
            継続拍
            <input
              aria-label="継続拍"
              type="number"
              min={1}
              max={beatCount(selectedMeasure.timeSig)}
              value={tickToBeat(selectedChord.durationTicks, selectedMeasure.timeSig)}
              onChange={(event) =>
                setChordTiming(
                  selectedChord.id,
                  tickToBeat(selectedChord.startTick, selectedMeasure.timeSig),
                  Number(event.target.value),
                )
              }
              className="h-8 w-14 rounded-full border border-line bg-ink px-2 text-paper"
            />
          </label>
          <button type="button" className="h-8 rounded-full bg-white/6 px-3 text-paper" onClick={() => removeChord(selectedChord.id)}>
            コードを削除
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" className="h-9 rounded-full bg-white/6 px-3 text-sm" onClick={() => addChartMeasure()}>
          小節を追加
        </button>
        <button type="button" className="h-9 rounded-full bg-white/6 px-3 text-sm" onClick={() => addChartSection('Chorus')}>
          セクションを追加
        </button>
      </div>
    </div>
  )
}
