import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  History,
  Minus,
  Trophy,
  Users,
} from 'lucide-react';
import type { ManagerData, ManagerLeague } from '../types';
import { formatNumber, formatPrice } from '../utils/format';

const CHIP_LABELS: Record<string, string> = {
  wildcard: 'Frikort',
  pdbus: 'Parkera bussen',
  uteam: 'Lånelaget',
  '2capt': 'Dubbla kaptener',
  bboost: 'Bänkboost',
  freehit: 'Fribyten',
  '3xc': 'Trippelkapten',
};

function getChipLabel(name: string): string {
  return CHIP_LABELS[name.toLowerCase()] ?? name;
}

function RankDelta({ rank, lastRank }: { rank: number | null; lastRank: number | null }) {
  if (rank === null || lastRank === null || lastRank === 0) {
    return <Minus className="h-3.5 w-3.5 text-slate-500" />;
  }
  const diff = lastRank - rank; // positive = moved UP in rank
  if (diff > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-400 tabular-nums">
        <ArrowUp className="h-3 w-3" />
        {diff}
      </span>
    );
  }
  if (diff < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-rose-400 tabular-nums">
        <ArrowDown className="h-3 w-3" />
        {Math.abs(diff)}
      </span>
    );
  }
  return <Minus className="h-3.5 w-3.5 text-slate-500" />;
}

interface LeaguesProps {
  manager: ManagerData;
}

export function ManagerLeaguesSection({ manager }: LeaguesProps) {
  const privateLeagues = useMemo(
    () =>
      manager.leagues
        .filter((l) => l.leagueType === 'x')
        .sort((a, b) => (a.rankCount ?? 999999) - (b.rankCount ?? 999999)),
    [manager.leagues],
  );

  const officialLeagues = useMemo(
    () => manager.leagues.filter((l) => l.leagueType !== 'x'),
    [manager.leagues],
  );

  const [expandedLeagueId, setExpandedLeagueId] = useState<number | null>(
    () => privateLeagues[0]?.id ?? null,
  );

  const toggleLeague = (id: number) => {
    setExpandedLeagueId((prev) => (prev === id ? null : id));
  };

  const renderLeagueTable = (league: ManagerLeague) => {
    if (league.standings.length === 0) {
      return (
        <div className="px-4 py-4 text-xs text-slate-400">
          Tabell saknas för denna liga i senaste synken.
        </div>
      );
    }

    const leaderPoints = league.standings[0]?.total ?? 0;

    return (
      <div className="overflow-x-auto border-t border-[#1b325c] bg-slate-950/60">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#1b325c]/80 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <th className="px-3 py-2 w-12 text-center">#</th>
              <th className="px-2 py-2">Lag &amp; Manager</th>
              <th className="px-2 py-2 text-right">Omg</th>
              <th className="px-2 py-2 text-right">Totalt</th>
              <th className="px-3 py-2 text-right">Diff</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {league.standings.map((row) => {
              const isMe = row.entryId === manager.id;
              const gap = row.total - leaderPoints;
              return (
                <tr
                  key={`${league.id}-${row.entryId}`}
                  className={
                    isMe
                      ? 'bg-emerald-500/15 text-white'
                      : 'hover:bg-slate-800/35 text-slate-200'
                  }
                >
                  <td className="px-3 py-2 text-center">
                    <div className="inline-flex items-center gap-1 font-bold tabular-nums">
                      <span>{row.rank}</span>
                      <RankDelta rank={row.rank} lastRank={row.lastRank} />
                    </div>
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className={`font-semibold ${isMe ? 'text-emerald-300' : 'text-white'}`}>
                        {row.entryName}
                      </span>
                      {isMe && (
                        <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                          Du
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">{row.playerName}</div>
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums text-slate-300">
                    {row.eventTotal}
                  </td>
                  <td className="px-2 py-2 text-right font-bold tabular-nums text-white">
                    {formatNumber(row.total)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-400">
                    {gap === 0 ? 'Ledare' : gap}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Private / Mini-leagues */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-bold text-white">
              Kompis- &amp; privata ligor ({privateLeagues.length})
            </h3>
          </div>
          <span className="text-xs text-slate-400">Klicka för att visa tabell</span>
        </div>

        {privateLeagues.length === 0 ? (
          <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-6 text-center text-sm text-slate-400">
            Inga privata ligor hittades för detta lag.
          </div>
        ) : (
          <div className="space-y-2.5">
            {privateLeagues.map((league) => {
              const isOpen = expandedLeagueId === league.id;
              const isTop3 = league.entryRank !== null && league.entryRank <= 3;
              return (
                <div
                  key={league.id}
                  className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleLeague(league.id)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-white truncate">
                          {league.name}
                        </span>
                        {isTop3 && (
                          <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                            Podium #{league.entryRank}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {league.rankCount
                          ? `${formatNumber(league.rankCount)} lag i ligan`
                          : 'Klassisk liga'}
                        {league.standings.length > 0 &&
                          ` • Visar topp ${league.standings.length}`}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="text-sm font-bold text-white tabular-nums">
                          #{league.entryRank !== null ? formatNumber(league.entryRank) : '–'}
                        </div>
                        <div className="flex justify-end">
                          <RankDelta rank={league.entryRank} lastRank={league.entryLastRank} />
                        </div>
                      </div>
                      {isOpen ? (
                        <ChevronUp className="h-4 w-4 text-slate-400" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {isOpen && renderLeagueTable(league)}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Official / Global leagues */}
      {officialLeagues.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-sky-400" />
            <h3 className="text-sm font-bold text-white">
              Officiella ligor ({officialLeagues.length})
            </h3>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {officialLeagues.map((league) => (
              <div
                key={league.id}
                className="rounded-xl border border-[#1b325c] bg-[#0e1f40] px-4 py-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-sm text-white truncate">{league.name}</div>
                  <div className="text-[11px] text-slate-400">
                    {league.rankCount ? `av ${formatNumber(league.rankCount)} lag` : 'Global liga'}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-bold text-emerald-300 tabular-nums">
                    #{league.entryRank !== null ? formatNumber(league.entryRank) : '–'}
                  </div>
                  <div className="flex justify-end">
                    <RankDelta rank={league.entryRank} lastRank={league.entryLastRank} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

interface HistoryProps {
  manager: ManagerData;
  onInspectEvent?: (event: number) => void;
}

export function ManagerHistorySection({ manager, onInspectEvent }: HistoryProps) {
  const history = manager.history;
  const chipByEvent = useMemo(() => {
    const map = new Map<number, string>();
    for (const c of manager.chips) {
      map.set(c.event, c.name);
    }
    return map;
  }, [manager.chips]);
  const rankPoints = useMemo(() => {
    const valid = history.filter((h) => h.overallRank !== null && h.overallRank > 0);
    if (valid.length < 2) return null;

    const ranks = valid.map((h) => h.overallRank as number);
    const minRank = Math.min(...ranks); // Best rank (top of chart)
    const maxRank = Math.max(...ranks); // Worst rank (bottom of chart)
    const span = Math.max(maxRank - minRank, 1);

    const width = 640;
    const height = 160;
    const padX = 16;
    const padY = 16;

    const coords = valid.map((h, idx) => {
      const x = padX + (idx / (valid.length - 1)) * (width - padX * 2);
      const y = padY + (((h.overallRank as number) - minRank) / span) * (height - padY * 2);
      return { x, y, event: h.event, rank: h.overallRank as number };
    });

    const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const area = `${padX},${height - padY} ${polyline} ${width - padX},${height - padY}`;
    const best = valid.reduce((b, cur) =>
      (cur.overallRank as number) < (b.overallRank as number) ? cur : b,
    );

    return { width, height, polyline, area, coords, best, latest: valid[valid.length - 1] };
  }, [history]);

  return (
    <div className="space-y-6">
      {/* Chips used */}
      {manager.chips.length > 0 && (
        <section className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-bold text-white">Använda chips ({manager.chips.length})</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {manager.chips.map((c, idx) => (
              <span
                key={`${c.name}-${c.event}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200"
              >
                <span>{getChipLabel(c.name)}</span>
                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                  Omg {c.event}
                </span>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Overall Rank Chart */}
      {rankPoints && (
        <section className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">Totalrank över säsongen</h3>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="text-slate-400">
                Bästa:{' '}
                <strong className="text-emerald-300">
                  #{formatNumber(rankPoints.best.overallRank ?? 0)}
                </strong>{' '}
                (Omg {rankPoints.best.event})
              </span>
              <span className="text-slate-400">
                Senaste:{' '}
                <strong className="text-white">
                  #{formatNumber(rankPoints.latest.overallRank ?? 0)}
                </strong>
              </span>
            </div>
          </div>

          <div className="w-full overflow-hidden rounded-xl bg-slate-950/70 border border-[#1b325c]/80 p-2">
            <svg
              viewBox={`0 0 ${rankPoints.width} ${rankPoints.height}`}
              className="w-full h-40"
              role="img"
              aria-label="Totalrank per omgång"
            >
              <defs>
                <linearGradient id="rankFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              <polygon points={rankPoints.area} fill="url(#rankFill)" />
              <polyline
                fill="none"
                stroke="#34d399"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={rankPoints.polyline}
              />
              {rankPoints.coords.map((pt) => (
                <circle
                  key={pt.event}
                  cx={pt.x}
                  cy={pt.y}
                  r="3"
                  fill="#10b981"
                  stroke="#0b1120"
                  strokeWidth="1.5"
                >
                  <title>{`Omg ${pt.event}: #${formatNumber(pt.rank)}`}</title>
                </circle>
              ))}
            </svg>
          </div>
        </section>
      )}

      {/* Gameweek-by-gameweek table */}
      <section className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] overflow-hidden">
        <div className="border-b border-[#1b325c] px-4 py-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">Omgång för omgång ({history.length})</h3>
          {onInspectEvent && (
            <span className="text-[11px] text-slate-400">Tryck på en omgång för att se laget</span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#1b325c] bg-slate-900/80 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-3.5 py-2.5">Omg</th>
                <th className="px-2.5 py-2.5 text-right">Poäng</th>
                <th className="px-2.5 py-2.5 text-right">Totalt</th>
                <th className="px-2.5 py-2.5 text-right">Totalrank</th>
                <th className="px-2.5 py-2.5 text-right">Bänk</th>
                <th className="px-2.5 py-2.5 text-right">Byten</th>
                <th className="px-3.5 py-2.5 text-right">Lagvärde</th>
                {onInspectEvent && <th className="px-2.5 py-2.5 text-right">Elva</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {[...history].reverse().map((row) => {
                const chip = chipByEvent.get(row.event);
                return (
                  <tr
                    key={row.event}
                    onClick={onInspectEvent ? () => onInspectEvent(row.event) : undefined}
                    className={
                      onInspectEvent
                        ? 'cursor-pointer hover:bg-[#132952]/70 transition-colors'
                        : 'hover:bg-slate-800/35'
                    }
                  >
                    <td className="px-3.5 py-2 font-semibold text-white whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span>Omg {row.event}</span>
                        {chip && (
                          <span className="rounded bg-amber-400/20 border border-amber-400/40 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                            {getChipLabel(chip)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2.5 py-2 text-right font-bold text-emerald-300 tabular-nums">
                      {row.points}
                    </td>
                    <td className="px-2.5 py-2 text-right font-semibold text-white tabular-nums">
                      {formatNumber(row.totalPoints)}
                    </td>
                    <td className="px-2.5 py-2 text-right text-slate-200 tabular-nums">
                      {row.overallRank ? `#${formatNumber(row.overallRank)}` : '–'}
                    </td>
                    <td className="px-2.5 py-2 text-right text-slate-400 tabular-nums">
                      {row.pointsOnBench}
                    </td>
                    <td className="px-2.5 py-2 text-right text-slate-300 tabular-nums">
                      {row.eventTransfers}
                      {row.eventTransfersCost > 0 && (
                        <span className="text-rose-400 ml-1">(-{row.eventTransfersCost})</span>
                      )}
                    </td>
                    <td className="px-3.5 py-2 text-right text-slate-300 tabular-nums">
                      {formatPrice(row.value)}
                    </td>
                    {onInspectEvent && (
                      <td className="px-2.5 py-2 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onInspectEvent(row.event);
                          }}
                          className="inline-flex items-center gap-0.5 rounded-lg border border-amber-400/35 bg-amber-400/10 px-2 py-1 text-[10px] font-bold text-amber-300 hover:bg-amber-400/20"
                        >
                          <span>Visa</span>
                          <ChevronRight className="h-3 w-3" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
