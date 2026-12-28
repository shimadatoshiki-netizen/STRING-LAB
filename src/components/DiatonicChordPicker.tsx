import { displayChordSymbol, functionLabel, type DiatonicChord, type HarmonicFunction } from '../theory/music.ts'
import { cn } from './cn.ts'

const FUNCTION_NODE: Record<HarmonicFunction, string> = {
  tonic: 'border-tonic bg-tonic/15 text-tonic',
  subdominant: 'border-sub bg-sub/15 text-sub',
  dominant: 'border-dom bg-dom/20 text-dom',
}

export function DiatonicChordPicker({
  chords,
  onPick,
}: {
  chords: DiatonicChord[]
  onPick: (symbol: string) => void
}) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {chords.map((chord) => (
        <button
          key={chord.roman}
          type="button"
          data-testid={`diatonic-${chord.roman}`}
          onClick={() => onPick(chord.symbol)}
          className={cn(
            'min-w-[5.4rem] shrink-0 rounded-2xl border px-3 py-3 text-left',
            FUNCTION_NODE[chord.fn],
          )}
        >
          <span className="block text-[11px] opacity-80">{chord.roman}</span>
          <span className="font-display text-xl leading-none font-semibold">
            {displayChordSymbol(chord.symbol)}
          </span>
          <span className="mt-1 block text-[10px] opacity-75">{functionLabel(chord.fn)}</span>
        </button>
      ))}
    </div>
  )
}
