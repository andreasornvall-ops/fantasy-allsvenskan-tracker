import { useMemo, useState } from 'react';
import { Coins } from 'lucide-react';
import type { Player, PositionId, Team } from '../types';
import {
  POSITION_BADGE_CLASS,
  POSITION_FULL,
  POSITION_SHORT,
  formatNumber,
  formatPrice,
} from '../utils/format';
import { TrackActions } from './TrackActions';

const DEFAULT_MAX_BY_POS: Record<PositionId, number> = {
  1: 48, // ≤ 4.8 Mkr GK
  2: 50, // ≤ 5.0 Mkr DEF
  3: 65, // ≤ 6.5 Mkr MID
  4: 65, // ≤ 6.5 Mkr FWD
};

interface Props {
  players: Player[];
  teams: Team[];
  squadIds: Set<number>;
  watchlistIds: Set<number>;
  onToggleSquad: (id: number) => void;
  onToggleWatchlist: (id: number) => void;
  onOpenPlayer: (id: number) => void;
}

export function BudgetEnablersPanel({
  players,
  teams,
  squadIds,
  watchlistIds,
  onToggleSquad,
  onToggleWatchlist,
  onOpenPlayer,
}: Props) {
  const [minMinutes, setMinMinutes] = useState<number>(450);
  const [sortMetric, setSortMetric] = useState<'ppm' | 'p90' | 'form'>('ppm');
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const byPosition = useMemo(() => {
    return ([1, 2, 3, 4] as PositionId[]).map((pos) => {
      const cap = DEFAULT_MAX_BY_POS[pos];
      const list = players
        .filter((p) => p.position === pos && p.nowCost <= cap && p.minutes >= minMinutes && p.status !== 'u')
        .map((p) => {
          const ppm = p.nowCost > 0 ? p.totalPoints / (p.nowCost / 10) : 0;
          const p90 = p.pointsPer90 ?? (p.minutes >= 90 ? (p.totalPoints / p.minutes) * 90 : 0);
          return { player: p, ppm, p90 };
        })
        .sort((a, b) => {
          if (sortMetric === 'p90') return b.p90 - a.p90;
          if (sortMetric === 'form') return b.player.form - a.player.form;
          return b.ppm - a.ppm;
        })
        .slice(0, 6);
      return { pos, cap, list };
    });
  }, [players, minMinutes, sortMetric]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div>
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Coins className="h-4 w-4 text-amber-400" />
            Budget-enablers &amp; Prisvärde per position
          </h3>
          <p className="text-xs text-slate-400">
            Billiga startspelare som frigör budget till dina premium-spelare.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Minsta minuter"
            value={minMinutes}
            onChange={(e) => setMinMinutes(Number(e.target.value))}
            className="h-8 rounded-lg border border-[#244075] bg-[#060f21] px-2 text-xs font-semibold text-white"
          >
            <option value={180}>≥ 180 min</option>
            <option value={450}>≥ 450 min</option>
            <option value={900}>≥ 900 min</option>
          </select>

          <select
            aria-label="Sortera budgetspelare"
            value={sortMetric}
            onChange={(e) => setSortMetric(e.target.value as 'ppm' | 'p90' | 'form')}
            className="h-8 rounded-lg border border-[#244075] bg-[#060f21] px-2 text-xs font-semibold text-white"
          >
            <option value="ppm">Poäng / Mkr</option>
            <option value="p90">Poäng / 90</option>
            <option value="form">Form</option>
          </select>
        </div>
      </div>

      <div className="grid gap-3.5 lg:grid-cols-2">
        {byPosition.map(({ pos, cap, list }) => (
          <section
            key={pos}
            className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] overflow-hidden"
          >
            <div className="border-b border-[#1b325c] bg-[#0a1730] px-3.5 py-2.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 font-bold text-white">
                <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${POSITION_BADGE_CLASS[pos]}`}>
                  {POSITION_SHORT[pos]}
                </span>
                <span>{pos === 1 ? 'Målvakter' : POSITION_FULL[pos]}</span>
              </div>
              <span className="text-[11px] font-semibold text-amber-300 tabular-nums">
                ≤ {formatPrice(cap)}
              </span>
            </div>

            <div className="divide-y divide-[#1b325c]/60">
              {list.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-400">
                  Inga spelare matchade minutkravet – sänk min-filtret ovan.
                </div>
              ) : (
                list.map(({ player: p, ppm, p90 }) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs hover:bg-[#132952]/50"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenPlayer(p.id)}
                          className="font-bold text-white hover:text-amber-300 truncate"
                        >
                          {p.webName}
                        </button>
                        <span className="text-slate-400">{teamById.get(p.teamId)?.shortName}</span>
                        <span className="font-bold text-amber-300 tabular-nums">
                          {formatPrice(p.nowCost)}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 tabular-nums">
                        <strong className="text-emerald-300">{formatNumber(ppm, 1)} p/Mkr</strong> •{' '}
                        {p.totalPoints} p • {formatNumber(p90, 1)} p/90 • {formatNumber(p.minutes)} min
                      </div>
                    </div>
                    <TrackActions
                      inSquad={squadIds.has(p.id)}
                      inWatchlist={watchlistIds.has(p.id)}
                      onToggleSquad={() => onToggleSquad(p.id)}
                      onToggleWatchlist={() => onToggleWatchlist(p.id)}
                    />
                  </div>
                ))
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
