import { useMemo, useState } from 'react';
import { CalendarDays, ShieldCheck } from 'lucide-react';
import type { Fixture, Player, Team } from '../types';
import {
  buildUpcomingFixturesByTeam,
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

type Horizon = 3 | 5;

export function FixturesView({
  teams,
  fixtures,
  players,
  nextEvent,
  trackedIds,
}: Props) {
  const [horizon, setHorizon] = useState<Horizon>(5);
  const [onlyTrackedTeams, setOnlyTrackedTeams] = useState(false);

  const trackedTeamCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const p of players) {
      if (trackedIds.has(p.id)) {
        counts.set(p.teamId, (counts.get(p.teamId) ?? 0) + 1);
      }
    }
    return counts;
  }, [players, trackedIds]);

  const { events, byTeam, showingPastFixtures } = useMemo(
    () => buildUpcomingFixturesByTeam(teams, fixtures, nextEvent, 5),
    [teams, fixtures, nextEvent],
  );

  const activeTeamIds = useMemo(() => {
    const ids = new Set<number>();
    for (const f of fixtures) {
      ids.add(f.teamH);
      ids.add(f.teamA);
    }
    return ids;
  }, [fixtures]);

  const rows = useMemo(() => {
    return teams
      .filter((team) => activeTeamIds.size === 0 || activeTeamIds.has(team.id))
      .map((team) => {
        const list = byTeam.get(team.id) ?? [];
        const slice3 = list.slice(0, 3);
        const slice5 = list.slice(0, 5);
        const avg3 =
          slice3.length > 0
            ? slice3.reduce((s, f) => s + f.difficulty, 0) / slice3.length
            : 3;
        const avg5 =
          slice5.length > 0
            ? slice5.reduce((s, f) => s + f.difficulty, 0) / slice5.length
            : 3;
        const trackedCount = trackedTeamCounts.get(team.id) ?? 0;
        return { team, list, avg3, avg5, trackedCount };
      })
      .filter((r) => !onlyTrackedTeams || r.trackedCount > 0)
      .sort((a, b) => {
        const aScore = horizon === 3 ? a.avg3 : a.avg5;
        const bScore = horizon === 3 ? b.avg3 : b.avg5;
        return aScore - bScore || a.team.name.localeCompare(b.team.name, 'sv');
      });
  }, [teams, activeTeamIds, byTeam, horizon, onlyTrackedTeams, trackedTeamCounts]);

  return (
    <div className="space-y-4">
      {/* Controls & Legend */}
      <div className="rounded-2xl border border-slate-800 bg-[#111a2e] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-emerald-400" />
            <p className="text-sm font-medium text-slate-200">
              {showingPastFixtures
                ? 'Säsongen avslutad – visar senaste 5 omgångarna sorterade efter snittsvårighet'
                : 'Kommande 5 omgångar sorterade efter lättast schema'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setHorizon(3)}
                className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                  horizon === 3
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Lättast 3 matcher
              </button>
              <button
                type="button"
                onClick={() => setHorizon(5)}
                className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                  horizon === 5
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Lättast 5 matcher
              </button>
            </div>

            {trackedTeamCounts.size > 0 && (
              <button
                type="button"
                onClick={() => setOnlyTrackedTeams((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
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
        </div>

        {/* Difficulty Legend */}
        <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-400">
          <span>Svårighetsgrad (FDR):</span>
          {[1, 2, 3, 4, 5].map((d) => (
            <span
              key={d}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${getDifficultyBadgeClass(d)}`}
            >
              {d} – {getDifficultyLabel(d)}
            </span>
          ))}
          <span className="ml-auto hidden sm:inline">
            <strong className="text-slate-200">(H)</strong> Hemma •{' '}
            <strong className="text-slate-200">(B)</strong> Borta
          </span>
        </div>
      </div>

      {/* Fixture Matrix */}
      <div className="rounded-2xl border border-slate-800 bg-[#111a2e] overflow-hidden">
        {events.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            Inget kommande spelschema tillgängligt ännu.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-slate-900/80 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <th className="sticky left-0 z-10 bg-slate-900 px-3.5 py-3 min-w-[140px]">
                    Lag
                  </th>
                  <th className="px-2.5 py-3 text-center whitespace-nowrap">
                    Snitt ({horizon})
                  </th>
                  {events.map((ev, idx) => (
                    <th
                      key={ev}
                      className={`px-2 py-3 text-center min-w-[84px] ${
                        idx < horizon ? 'text-slate-200' : 'text-slate-500'
                      }`}
                    >
                      Omg {ev}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {rows.map(({ team, list, avg3, avg5, trackedCount }) => {
                  const activeAvg = horizon === 3 ? avg3 : avg5;
                  return (
                    <tr key={team.id} className="hover:bg-slate-800/35 transition-colors">
                      <td className="sticky left-0 z-10 bg-[#111a2e] px-3.5 py-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-sm text-white truncate">
                              {team.name}
                            </div>
                            <div className="text-[11px] text-slate-400">{team.shortName}</div>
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

                      <td className="px-2.5 py-2.5 text-center">
                        <span
                          className={`inline-block rounded-lg px-2 py-1 text-xs font-bold tabular-nums ${
                            activeAvg <= 2.3
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : activeAvg <= 3.1
                                ? 'bg-slate-800 text-slate-200'
                                : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {formatNumber(activeAvg, 2)}
                        </span>
                      </td>

                      {events.map((ev, idx) => {
                        const cellMatches = list.filter((f) => f.event === ev);
                        const dimmed = idx >= horizon;
                        return (
                          <td
                            key={ev}
                            className={`px-1.5 py-2 text-center ${dimmed ? 'opacity-55' : ''}`}
                          >
                            {cellMatches.length === 0 ? (
                              <span className="inline-block w-full rounded-lg border border-dashed border-slate-700 py-1.5 text-[11px] text-slate-500">
                                Blank
                              </span>
                            ) : (
                              <div className="flex flex-col gap-1">
                                {cellMatches.map((m) => (
                                  <div
                                    key={m.fixtureId}
                                    title={`${m.opponentName} (${m.isHome ? 'Hemma' : 'Borta'}) – FDR ${m.difficulty} (${getDifficultyLabel(m.difficulty)})`}
                                    className={`rounded-lg border px-2 py-1.5 text-xs font-bold leading-tight ${getDifficultyBadgeClass(m.difficulty)}`}
                                  >
                                    <span>{m.opponentShort}</span>{' '}
                                    <span className="text-[10px] font-semibold opacity-90">
                                      ({m.isHome ? 'H' : 'B'})
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
