import { useMemo, useState } from 'react';
import { GitCompare, Plus, Search, X } from 'lucide-react';
import type { Fixture, GameweekEvent, Player, Team } from '../types';
import {
  POSITION_BADGE_CLASS,
  POSITION_SHORT,
  formatNumber,
  formatPrice,
  getDifficultyBadgeClass,
} from '../utils/format';
import {
  buildFixtureIndex,
  expectedPointsOverEvents,
  getUpcomingEvents,
} from '../utils/analytics';
import { PlayerStatusBadge } from './PlayerStatusBadge';

interface Props {
  players: Player[];
  teams: Team[];
  fixtures: Fixture[];
  events: GameweekEvent[];
  nextEvent: number | null;
  compareIds: number[];
  onAddCompare: (id: number) => void;
  onRemoveCompare: (id: number) => void;
  onClearCompare: () => void;
  onOpenPlayer: (id: number) => void;
}

interface MetricRow {
  label: string;
  getValue: (p: Player) => number;
  format: (v: number) => string;
  lowerIsBetter?: boolean;
}

export function PlayerComparePanel({
  players,
  teams,
  fixtures,
  events,
  nextEvent,
  compareIds,
  onAddCompare,
  onRemoveCompare,
  onClearCompare,
  onOpenPlayer,
}: Props) {
  const [query, setQuery] = useState('');
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const index = useMemo(
    () => buildFixtureIndex(teams, fixtures, nextEvent),
    [teams, fixtures, nextEvent],
  );
  const upcoming5 = useMemo(
    () => getUpcomingEvents(index, events, nextEvent, 5),
    [index, events, nextEvent],
  );

  // If user hasn't picked anyone yet, show top 2 players as quick suggestion button
  const suggestedTop2 = useMemo(
    () =>
      [...players]
        .filter((p) => p.minutes >= 450)
        .sort((a, b) => b.totalPoints - a.totalPoints)
        .slice(0, 2),
    [players],
  );

  const selected = useMemo(
    () =>
      compareIds
        .map((id) => playerById.get(id))
        .filter((p): p is Player => Boolean(p))
        .slice(0, 3),
    [compareIds, playerById],
  );

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return players
      .filter((p) => !compareIds.includes(p.id))
      .filter((p) => {
        const tm = teamById.get(p.teamId);
        return `${p.webName} ${p.firstName} ${p.secondName} ${tm?.name ?? ''} ${tm?.shortName ?? ''}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => b.totalPoints - a.totalPoints)
      .slice(0, 6);
  }, [query, players, compareIds, teamById]);

  const metrics: MetricRow[] = useMemo(
    () => [
      { label: 'Pris', getValue: (p) => p.nowCost, format: (v) => formatPrice(v), lowerIsBetter: true },
      { label: 'Form', getValue: (p) => p.form, format: (v) => formatNumber(v, 1) },
      { label: 'Totalpoäng', getValue: (p) => p.totalPoints, format: (v) => `${v} p` },
      { label: 'Poäng / 90', getValue: (p) => p.pointsPer90 ?? (p.minutes >= 90 ? (p.totalPoints / p.minutes) * 90 : 0), format: (v) => formatNumber(v, 2) },
      { label: 'Poäng / Mkr', getValue: (p) => (p.nowCost > 0 ? p.totalPoints / (p.nowCost / 10) : 0), format: (v) => formatNumber(v, 1) },
      { label: 'Mål', getValue: (p) => p.goalsScored, format: (v) => String(v) },
      { label: 'Assist', getValue: (p) => p.assists, format: (v) => String(v) },
      { label: 'M+A / 90', getValue: (p) => p.giPer90 ?? (p.minutes >= 90 ? ((p.goalsScored + p.assists) / p.minutes) * 90 : 0), format: (v) => formatNumber(v, 2) },
      { label: 'Key passes', getValue: (p) => p.keyPasses ?? 0, format: (v) => String(v) },
      { label: 'CBI (def.)', getValue: (p) => p.cbi ?? 0, format: (v) => String(v) },
      { label: 'Off / Def Bonus', getValue: (p) => (p.attackingBonus ?? 0) + (p.defendingBonus ?? 0) + p.bonus, format: (v) => String(v) },
      { label: 'Minuter', getValue: (p) => p.minutes, format: (v) => formatNumber(v) },
      { label: 'Ägarskap %', getValue: (p) => p.selectedByPercent, format: (v) => `${formatNumber(v, 1)}%` },
      ...(upcoming5.length > 0
        ? [
            {
              label: `xP kommande ${upcoming5.length}`,
              getValue: (p: Player) => expectedPointsOverEvents(p, index, upcoming5),
              format: (v: number) => `${formatNumber(v, 1)} p`,
            },
          ]
        : []),
    ],
    [index, upcoming5],
  );

  return (
    <div className="space-y-4">
      {/* Search / Add bar */}
      <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-bold text-white">
              Spelarjämförelse ({selected.length}/3)
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {selected.length === 0 && suggestedTop2.length === 2 && (
              <button
                type="button"
                onClick={() => suggestedTop2.forEach((p) => onAddCompare(p.id))}
                className="rounded-lg border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-xs font-bold text-amber-300 hover:bg-amber-400/25"
              >
                Jämför {suggestedTop2[0].webName} vs {suggestedTop2[1].webName}
              </button>
            )}
            {selected.length > 0 && (
              <button
                type="button"
                onClick={onClearCompare}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
              >
                Rensa
              </button>
            )}
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={query}
            disabled={selected.length >= 3}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              selected.length >= 3
                ? 'Max 3 spelare valda – ta bort en för att lägga till ny'
                : 'Sök spelare att jämföra (t.ex. Besara, Hegland)...'
            }
            className="w-full rounded-xl border border-[#244075] bg-[#060f21] pl-9 pr-3 py-2 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none disabled:opacity-50"
          />
        </div>

        {searchResults.length > 0 && (
          <div className="divide-y divide-[#1b325c] rounded-xl border border-[#244075] bg-[#060f21] overflow-hidden">
            {searchResults.map((p) => {
              const tm = teamById.get(p.teamId);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onAddCompare(p.id);
                    setQuery('');
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-[#132952] transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}>
                      {POSITION_SHORT[p.position]}
                    </span>
                    <span className="font-bold text-white truncate">{p.webName}</span>
                    <span className="text-slate-400">{tm?.shortName}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className="text-slate-300">{formatPrice(p.nowCost)}</span>
                    <span className="font-bold text-emerald-300">{p.totalPoints} p</span>
                    <Plus className="h-3.5 w-3.5 text-amber-400" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Comparison Matrix */}
      {selected.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#244075] bg-[#0e1f40]/50 p-8 text-center space-y-2">
          <GitCompare className="mx-auto h-7 w-7 text-amber-400/70" />
          <p className="text-sm font-semibold text-white">Välj 2–3 spelare att jämföra sida vid sida</p>
          <p className="text-xs text-slate-400">
            Sök spelare ovan eller tryck på valfri spelare i Form &amp; Stats och klicka &quot;Jämför&quot;.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] overflow-hidden">
          <div className="overflow-x-auto" style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x pan-y' }}>
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#1b325c] bg-[#0a1730]">
                  <th className="px-3 py-3 text-left text-[11px] uppercase tracking-wider text-slate-400 min-w-[110px]">
                    Nyckeltal
                  </th>
                  {selected.map((p) => {
                    const tm = teamById.get(p.teamId);
                    return (
                      <th key={p.id} className="px-3 py-3 text-center min-w-[115px]">
                        <div className="flex flex-col items-center gap-1">
                          <div className="flex items-center gap-1">
                            <span className={`rounded border px-1 py-0.2 text-[9px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}>
                              {POSITION_SHORT[p.position]}
                            </span>
                            <button
                              type="button"
                              onClick={() => onOpenPlayer(p.id)}
                              className="font-extrabold text-white hover:text-amber-300 truncate max-w-[100px]"
                            >
                              {p.webName}
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveCompare(p.id)}
                              aria-label={`Ta bort ${p.webName}`}
                              className="text-slate-500 hover:text-rose-400"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="flex items-center gap-1 text-[10px] font-normal text-slate-400">
                            <span>{tm?.shortName}</span>
                            <PlayerStatusBadge player={p} compact />
                          </div>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1b325c]/60 tabular-nums">
                {metrics.map((m) => {
                  const vals = selected.map((p) => m.getValue(p));
                  const bestVal =
                    selected.length > 1
                      ? m.lowerIsBetter
                        ? Math.min(...vals)
                        : Math.max(...vals)
                      : null;
                  const allSame = vals.every((v) => v === vals[0]);

                  return (
                    <tr key={m.label} className="hover:bg-[#132952]/50">
                      <td className="px-3 py-2 font-medium text-slate-300">{m.label}</td>
                      {selected.map((p, idx) => {
                        const v = vals[idx];
                        const isBest = !allSame && bestVal !== null && v === bestVal;
                        return (
                          <td
                            key={p.id}
                            className={`px-3 py-2 text-center font-bold ${
                              isBest ? 'text-emerald-300 bg-emerald-500/10' : 'text-slate-200'
                            }`}
                          >
                            {m.format(v)}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}

                {/* Upcoming 5 fixtures row */}
                {upcoming5.length > 0 && (
                  <tr>
                    <td className="px-3 py-2.5 font-medium text-slate-300">Kommande {upcoming5.length}</td>
                    {selected.map((p) => (
                      <td key={p.id} className="px-2 py-2.5">
                        <div className="flex flex-wrap justify-center gap-1">
                          {upcoming5.map((ev) => {
                            const cells = index.byTeamEvent.get(p.teamId)?.get(ev) ?? [];
                            if (cells.length === 0) {
                              return (
                                <span
                                  key={ev}
                                  className="rounded border border-dashed border-slate-600 px-1.5 py-0.5 text-[9px] text-slate-400"
                                >
                                  O{ev}: –
                                </span>
                              );
                            }
                            return cells.map((c) => (
                              <span
                                key={c.fixtureId}
                                className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${getDifficultyBadgeClass(c.difficulty)}`}
                              >
                                {c.opponentShort}({c.isHome ? 'H' : 'B'})
                              </span>
                            ));
                          })}
                        </div>
                      </td>
                    ))}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
