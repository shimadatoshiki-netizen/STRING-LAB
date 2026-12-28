import { useMemo, useState } from 'react'
import {
  CHORD_EXTENSION_OPTIONS,
  CHORD_QUALITY_OPTIONS,
  chordSymbolFor,
  chromaticRoots,
  displayChordSymbol,
  prettifyAccidentals,
  type ChordExtension,
  type ChordQuality,
  type MinorVariant,
  type Mode,
} from '../theory/music.ts'
import { cn } from './cn.ts'
import { Segmented } from './ui.tsx'

export function CustomChordPicker({
  tonic,
  mode,
  variant,
  sevenths,
  onPick,
}: {
  tonic: string
  mode: Mode
  variant: MinorVariant
  sevenths: boolean
  onPick: (symbol: string) => void
}) {
  const roots = useMemo(() => chromaticRoots(tonic, mode, variant), [tonic, mode, variant])
  const [root, setRoot] = useState(roots[0] ?? 'C')
  const [quality, setQuality] = useState<ChordQuality>('minor')
  const [extension, setExtension] = useState<ChordExtension>(sevenths ? 'seventh' : 'triad')
  const selectedRoot = roots.includes(root) ? root : (roots[0] ?? 'C')
  const symbol = chordSymbolFor(selectedRoot, quality, extension)

  return (
    <div className="space-y-2 rounded-3xl border border-line bg-panel p-3">
      <p className="text-xs text-muted">キー外のコード</p>
      <div className="flex gap-1 overflow-x-auto pb-1" role="listbox" aria-label="コードのルート">
        {roots.map((note) => {
          const selected = note === selectedRoot
          return (
            <button
              key={note}
              type="button"
              role="option"
              aria-selected={selected}
              onClick={() => setRoot(note)}
              className={cn(
                'h-9 min-w-9 shrink-0 rounded-full px-2 font-display text-sm font-semibold',
                selected ? 'bg-paper text-ink' : 'bg-white/6 text-paper',
              )}
            >
              {prettifyAccidentals(note)}
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <Segmented label="コードの種類" value={quality} onChange={setQuality} options={CHORD_QUALITY_OPTIONS} />
        <Segmented label="コードの和音" value={extension} onChange={setExtension} options={CHORD_EXTENSION_OPTIONS} />
      </div>
      <button
        type="button"
        onClick={() => onPick(symbol)}
        className="h-11 rounded-full bg-tonic px-4 text-sm font-semibold text-ink"
      >
        {displayChordSymbol(symbol)} を入れる
      </button>
    </div>
  )
}
