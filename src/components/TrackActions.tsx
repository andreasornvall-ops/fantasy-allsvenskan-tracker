import { Eye, ShieldCheck } from 'lucide-react';

interface Props {
  inSquad: boolean;
  inWatchlist: boolean;
  onToggleSquad: () => void;
  onToggleWatchlist: () => void;
  size?: 'sm' | 'md';
}

export function TrackActions({
  inSquad,
  inWatchlist,
  onToggleSquad,
  onToggleWatchlist,
  size = 'sm',
}: Props) {
  const btnBase =
    size === 'sm'
      ? 'h-8 w-8 rounded-lg active:scale-95'
      : 'h-9 px-3 rounded-lg text-xs font-medium gap-1.5 active:scale-95';

  return (
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleSquad();
        }}
        title={inSquad ? 'Ta bort från Min trupp' : 'Lägg till i Min trupp'}
        aria-label={inSquad ? 'Ta bort från Min trupp' : 'Lägg till i Min trupp'}
        aria-pressed={inSquad}
        className={`inline-flex items-center justify-center border transition-colors ${btnBase} ${
          inSquad
            ? 'border-amber-400/70 bg-amber-400/20 text-amber-300'
            : 'border-[#244075] bg-[#132952] text-blue-200/70 hover:border-blue-400/50 hover:text-white'
        }`}
      >
        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
        {size === 'md' && <span>Trupp</span>}
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleWatchlist();
        }}
        title={inWatchlist ? 'Ta bort från bevakning' : 'Lägg till i bevakningslista'}
        aria-label={inWatchlist ? 'Ta bort från bevakning' : 'Lägg till i bevakningslista'}
        aria-pressed={inWatchlist}
        className={`inline-flex items-center justify-center border transition-colors ${btnBase} ${
          inWatchlist
            ? 'border-sky-400/70 bg-sky-500/20 text-sky-300'
            : 'border-[#244075] bg-[#132952] text-blue-200/70 hover:border-blue-400/50 hover:text-white'
        }`}
      >
        <Eye className="h-3.5 w-3.5 shrink-0" />
        {size === 'md' && <span>Bevaka</span>}
      </button>
    </div>
  );
}
