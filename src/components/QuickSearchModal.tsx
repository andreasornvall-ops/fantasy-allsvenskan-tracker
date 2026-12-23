import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { Player, Team } from '../types';
import {
  POSITION_BADGE_CLASS,
  POSITION_SHORT,
  formatNumber,
  formatPrice,
} from '../utils/format';
import { PlayerStatusBadge } from './PlayerStatusBadge';

interface Props {
  players: Player[];
  teams: Team[];
  squadIds: Set<number>;
  watchlistIds: Set<number>;
  onSelectPlayer: (id: number) => void;
  onClose: () => void;
}

export function QuickSearchModal({
  players,
  teams,
  squadIds,
  watchlistIds,
  onSelectPlayer,
  onClose,
}: Props) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return [...players].sort((a, b) => b.totalPoints - a.totalPoints).slice(0, 8);
    }
    return players
      .filter((p) => {
        const tm = teamById.get(p.teamId);
        return `${p.webName} ${p.firstName} ${p.secondName} ${tm?.name ?? ''} ${tm?.shortName ?? ''}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => b.totalPoints - a.totalPoints)
      .slice(0, 12);
  }, [query, players, teamById]);

  return (
    <div
      className="fixed inset-0 z-[55] flex items-start justify-center bg-black/70 backdrop-blur-sm pt-12 sm:pt-20 px-3"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Snabbsök spelare"
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-[#244075] bg-[#0a1730] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-[#1b325c] px-3.5 py-2.5">
          <Search className="h-4 w-4 text-amber-400 shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Snabbsök spelare eller lag (t.ex. Hegland, Besara, DIF)..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Stäng snabbsök"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-[#132952] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto divide-y divide-[#1b325c]/60">
          {results.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              Inga spelare hittades för &quot;{query}&quot;.
            </div>
          ) : (
            results.map((p) => {
              const tm = teamById.get(p.teamId);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onSelectPlayer(p.id);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs hover:bg-[#132952] transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${POSITION_BADGE_CLASS[p.position]}`}
                    >
                      {POSITION_SHORT[p.position]}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-white truncate">{p.webName}</span>
                        <span className="text-slate-400">{tm?.shortName}</span>
                        <PlayerStatusBadge player={p} compact />
                        {squadIds.has(p.id) && (
                          <span className="rounded bg-emerald-500/20 px-1 py-0.2 text-[9px] font-bold text-emerald-300">
                            Trupp
                          </span>
                        )}
                        {!squadIds.has(p.id) && watchlistIds.has(p.id) && (
                          <span className="rounded bg-amber-400/20 px-1 py-0.2 text-[9px] font-bold text-amber-300">
                            Bevakad
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400 tabular-nums">
                        Form {formatNumber(p.form, 1)} • {formatNumber(p.selectedByPercent, 1)}% äg
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <div className="font-extrabold text-emerald-300">{p.totalPoints} p</div>
                    <div className="text-[10px] text-slate-400">{formatPrice(p.nowCost)}</div>
                  </div>
                </button>
              );
            })
          )}
        </div>
        <div className="border-t border-[#1b325c] bg-[#060f21]/80 px-3.5 py-1.5 text-[10px] text-slate-400 flex items-center justify-between">
          <span>Tryck på en spelare för komplett spelarkort</span>
          <span className="hidden sm:inline">Genväg: Ctrl+K eller /</span>
        </div>
      </div>
    </div>
  );
}
