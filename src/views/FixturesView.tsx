import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Search, ShieldCheck } from 'lucide-react';
import type { Fixture, Player, Team } from '../types';
import {
  buildSeasonFixturesMatrix,
  formatNumber,
  getDifficultyBadgeClass,
  getDifficultyLabel,
} from '../utils/format';

interface Props {
  teams: Team[];
  fixtures: Fixture[];
  players: Player[];
  nextEvent: number | null;
  trackedIds: Set<number>;
}

type SortMode = 'easiest' | 'hardest' | 'alpha';

export function FixturesView({
  teams,
  fixtures,
  players,
  nextEvent,
  trackedIds,
}: Props) {
  const { allEvents, firstUnfinishedEvent, allFinished, byTeam } = useMemo(
    () => buildSeasonFixturesMatrix(teams, fixtures, nextEvent),
    [teams, fixtures, nextEvent],
  );

  const minEvent = allEvents[0] ?? 1;
  const maxEvent = allEvents[allEvents.length - 1] ?? 1;

  // Compute sensible default 5-gameweek window
  const defaultWindow = useMemo(() => {
    if (allEvents.length === 0) return { from: 1, to: 1 };
    if (allFinished) {
      const slice = allEvents.slice(-5);
      return { from: slice[0], to: slice[slice.length - 1] };
    }
    const start = firstUnfinishedEvent ?? allEvents[0];
    const slice = allEvents.filter((e) => e >= start).slice(0, 5);
    return { from: slice[0] ?? minEvent, to: slice[slice.length - 1] ?? maxEvent };
  }, [allEvents, allFinished, firstUnfinishedEvent, minEvent, maxEvent]);

  const [fromEvent, setFromEvent] = useState<number>(defaultWindow.from);
  const [toEvent, setToEvent] = useState<number>(defaultWindow.to);
  const [sortMode, setSortMode] = useState<SortMode>('easiest');
  const [onlyTrackedTeams, setOnlyTrackedTeams] = useState(false);
  const [teamSearch, setTeamSearch] = useState('');

  // Reset range cleanly when switching season
  useEffect(() => {
    setFromEvent(defaultWindow.from);
    setToEvent(defaultWindow.to);
  }, [defaultWindow.from, defaultWindow.to]);

  const applyPreset = (kind: 3 | 5 | 8 | 'all') => {
    if (allEvents.length === 0) return;
    if (kind === 'all') {
      setFromEvent(minEvent);
      setToEvent(maxEvent);
      return;
    }
    if (allFinished) {
      const slice = allEvents.slice(-kind);
      setFromEvent(slice[0]);
      setToEvent(slice[slice.length - 1]);
      return;
    }
    const start = firstUnfinishedEvent ?? minEvent;
    const slice = allEvents.filter((e) => e >= start).slice(0, kind);
    if (slice.length > 0) {
      setFromEvent(slice[0]);
      setToEvent(slice[slice.length - 1]);
    }
  };

  const handleFromChange = (nextFrom: number) => {
    setFromEvent(nextFrom);
    if (nextFrom > toEvent) {
      setToEvent(nextFrom);
    }
  };

  const handleToChange = (nextTo: number) => {
    setToEvent(nextTo);
    if (nextTo < fromEvent) {
      setFromEvent(nextTo);
    }
  };

  const selectedEvents = useMemo(
    () => allEvents.filter((e) => e >= fromEvent && e <= toEvent),
    [allEvents, fromEvent, toEvent],
  );

  const trackedTeamCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const p of players) {
      if (trackedIds.has(p.id)) {
        counts.set(p.teamId, (counts.get(p.teamId) ?? 0) + 1);
      }
    }
    return counts;
  }, [players, trackedIds]);

  const activeTeamIds = useMemo(() => {
    const ids = new Set<number>();
    for (const f of fixtures) {
      ids.add(f.teamH);
      ids.add(f.teamA);
    }
    return ids;
  }, [fixtures]);

  const rows = useMemo(() => {
    const eventSet = new Set(selectedEvents);
    const q = teamSearch.trim().toLowerCase();

    return teams
      .filter((team) => activeTeamIds.size === 0 || activeTeamIds.has(team.id))
      .filter((team) => {
        if (!q) return true;
        return (
          team.name.toLowerCase().includes(q) || team.shortName.toLowerCase().includes(q)
        );
      })
      .map((team) => {
        const list = (byTeam.get(team.id) ?? []).filter((c) => eventSet.has(c.event));
        const avg =
          list.length > 0
            ? list.reduce((s, f) => s + f.difficulty, 0) / list.length
            : 3;
        const trackedCount = trackedTeamCounts.get(team.id) ?? 0;
        return { team, list, avg, trackedCount };
      })
      .filter((r) => !onlyTrackedTeams || r.trackedCount > 0)
      .sort((a, b) => {
        if (sortMode === 'alpha') {
          return a.team.name.localeCompare(b.team.name, 'sv');
        }
        if (sortMode === 'hardest') {
          return b.avg - a.avg || a.team.name.localeCompare(b.team.name, 'sv');
        }
        return a.avg - b.avg || a.team.name.localeCompare(b.team.name, 'sv');
      });
  }, [
    teams,
    activeTeamIds,
    byTeam,
    selectedEvents,
    onlyTrackedTeams,
    trackedTeamCounts,
    sortMode,
    teamSearch,
  ]);

  const isPresetActive = (kind: 3 | 5 | 8 | 'all'): boolean => {
    if (allEvents.length === 0) return false;
    if (kind === 'all') return fromEvent === minEvent && toEvent === maxEvent;
    const expected = allFinished
      ? allEvents.slice(-kind)
      : allEvents.filter((e) => e >= (firstUnfinishedEvent ?? minEvent)).slice(0, kind);
    return (
      expected.length > 0 &&
      fromEvent === expected[0] &&
      toEvent === expected[expected.length - 1]
    );
  };

  return (
    <div className="space-y-4">
      {/* Controls & Range Filter */}
      <div className="rounded-2xl border border-slate-800 bg-[#111a2e] p-3.5 sm:p-4 space-y-3.5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-emerald-400 shrink-0" />
            <p className="text-sm font-medium text-slate-200">
              Visar{' '}
              <strong className="text-white">
                Omg {fromEvent}–{toEvent}
              </strong>{' '}
              ({selectedEvents.length}{' '}
              {selectedEvents.length === 1 ? 'omgång' : 'omgångar'})
              {allFinished && (
                <span className="ml-1.5 text-xs text-slate-400">• Inkl. resultat</span>
              )}
            </p>
          </div>

          {/* Quick Range Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                [3, allFinished ? 'Senaste 3' : 'Kommande 3'],
                [5, allFinished ? 'Senaste 5' : 'Kommande 5'],
                ...(allEvents.length > 5
                  ? ([[8, allFinished ? 'Senaste 8' : 'Kommande 8']] as const)
                  : []),
                ['all', `Hela säsongen (${minEvent}–${maxEvent})`],
              ] as const
            ).map(([preset, label]) => (
              <button
                key={String(preset)}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  isPresetActive(preset)
                    ? 'bg-emerald-500 text-slate-950'
                    : 'border border-slate-700/80 bg-slate-900 text-slate-300 hover:border-slate-600 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Exact Gameweek From/To Range + Sort + Search */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-slate-800/80">
          <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs">
            <span className="text-slate-400">Från:</span>
            <select
              aria-label="Från omgång"
              value={fromEvent}
              onChange={(e) => handleFromChange(Number(e.target.value))}
              className="bg-transparent font-bold text-white focus:outline-none cursor-pointer"
            >
              {allEvents.map((ev) => (
                <option key={ev} value={ev} className="bg-slate-900">
                  Omg {ev}
                </option>
              ))}
            </select>
            <span className="text-slate-500 px-0.5">→</span>
            <span className="text-slate-400">Till:</span>
            <select
              aria-label="Till omgång"
              value={toEvent}
              onChange={(e) => handleToChange(Number(e.target.value))}
              className="bg-transparent font-bold text-white focus:outline-none cursor-pointer"
            >
              {allEvents.map((ev) => (
                <option key={ev} value={ev} className="bg-slate-900">
                  Omg {ev}
                </option>
              ))}
            </select>
          </div>

          <select
            aria-label="Sortering"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            <option value="easiest">Lättast i urvalet</option>
            <option value="hardest">Svårast i urvalet</option>
            <option value="alpha">Lagnamn (A–Ö)</option>
          </select>

          <div className="relative flex-1 min-w-[140px] max-w-[220px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={teamSearch}
              onChange={(e) => setTeamSearch(e.target.value)}
              placeholder="Filtrera lag..."
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900 pl-8 pr-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {trackedTeamCounts.size > 0 && (
            <button
              type="button"
              onClick={() => setOnlyTrackedTeams((v) => !v)}
              className={`ml-auto inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                onlyTrackedTeams
                  ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Mina lag ({trackedTeamCounts.size})</span>
            </button>
          )}
        </div>

        {/* Difficulty Legend */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] text-slate-400">
          <span>FDR:</span>
          {[1, 2, 3, 4, 5].map((d) => (
            <span
              key={d}
              title={getDifficultyLabel(d)}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${getDifficultyBadgeClass(d)}`}
            >
              <span>{d}</span>
              <span className="hidden sm:inline">– {getDifficultyLabel(d)}</span>
            </span>
          ))}
          <span className="ml-auto text-[10px] sm:text-[11px]">
            <strong className="text-slate-200">(H)</strong> Hemma •{' '}
            <strong className="text-slate-200">(B)</strong> Borta
          </span>
        </div>
      </div>

      {/* Fixture Matrix */}
      <div className="rounded-2xl border border-slate-800 bg-[#111a2e] overflow-hidden">
        {selectedEvents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            Inget spelschema tillgängligt för valt omgångsintervall.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/80 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <th className="sticky left-0 z-20 bg-slate-900 px-2.5 sm:px-3.5 py-2.5 sm:py-3 min-w-[68px] sm:min-w-[140px] shadow-[2px_0_6px_rgba(0,0,0,0.3)]">
                    Lag
                  </th>
                  <th className="px-1.5 sm:px-2.5 py-2.5 sm:py-3 text-center whitespace-nowrap">
                    Snitt ({selectedEvents.length})
                  </th>
                  {selectedEvents.map((ev) => (
                    <th
                      key={ev}
                      className="px-1 sm:px-1.5 py-2.5 sm:py-3 text-center min-w-[58px] sm:min-w-[78px] text-slate-200"
                    >
                      O{ev}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {rows.map(({ team, list, avg, trackedCount }) => (
                  <tr key={team.id} className="hover:bg-slate-800/35 transition-colors">
                    <td className="sticky left-0 z-10 bg-[#111a2e] px-2.5 sm:px-3.5 py-2 sm:py-2.5 shadow-[2px_0_6px_rgba(0,0,0,0.25)]">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="min-w-0">
                          <div className="font-bold text-xs sm:text-sm text-white truncate sm:hidden">
                            {team.shortName}
                          </div>
                          <div className="hidden sm:block font-semibold text-sm text-white truncate">
                            {team.name}
                          </div>
                          <div className="hidden sm:block text-[11px] text-slate-400">
                            {team.shortName}
                          </div>
                        </div>
                        {trackedCount > 0 && (
                          <span
                            title={`${trackedCount} spelare i din trupp/bevakning`}
                            className="shrink-0 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300"
                          >
                            {trackedCount}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-1.5 sm:px-2.5 py-2 text-center">
                      <span
                        className={`inline-block rounded-lg px-1.5 sm:px-2 py-1 text-[11px] sm:text-xs font-bold tabular-nums ${
                          avg <= 2.3
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : avg <= 3.1
                              ? 'bg-slate-800 text-slate-200'
                              : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {formatNumber(avg, 2)}
                      </span>
                    </td>

                    {selectedEvents.map((ev) => {
                      const cellMatches = list.filter((f) => f.event === ev);
                      return (
                        <td key={ev} className="px-0.5 sm:px-1 py-1.5 sm:py-2 text-center">
                          {cellMatches.length === 0 ? (
                            <span className="inline-block w-full rounded-lg border border-dashed border-slate-700 py-1.5 text-[10px] text-slate-500">
                              –
                            </span>
                          ) : (
                            <div className="flex flex-col gap-1">
                              {cellMatches.map((m) => {
                                const hasScore =
                                  m.finished && m.goalsFor !== null && m.goalsAgainst !== null;
                                const outcome = hasScore
                                  ? (m.goalsFor as number) > (m.goalsAgainst as number)
                                    ? 'V'
                                    : (m.goalsFor as number) < (m.goalsAgainst as number)
                                      ? 'F'
                                      : 'O'
                                  : null;
                                return (
                                  <div
                                    key={m.fixtureId}
                                    title={`${m.opponentName} (${m.isHome ? 'Hemma' : 'Borta'}) – FDR ${m.difficulty} (${getDifficultyLabel(m.difficulty)})${hasScore ? ` • Resultat: ${m.goalsFor}–${m.goalsAgainst} (${outcome})` : ''}`}
                                    className={`rounded-lg border px-1 sm:px-1.5 py-1 text-[11px] sm:text-xs font-bold leading-tight ${getDifficultyBadgeClass(m.difficulty)}`}
                                  >
                                    <div className="whitespace-nowrap">
                                      <span>{m.opponentShort}</span>{' '}
                                      <span className="text-[9px] sm:text-[10px] font-semibold opacity-90">
                                        ({m.isHome ? 'H' : 'B'})
                                      </span>
                                    </div>
                                    {hasScore && (
                                      <div className="mt-0.5 text-[9px] sm:text-[10px] font-semibold opacity-90 tabular-nums">
                                        {m.goalsFor}–{m.goalsAgainst}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
