import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Award,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  GitCompare,
  History,
  Minus,
  Shield,
  TrendingUp,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { ManagerData, ManagerLeague, Player, PositionId, RivalsData, Team } from '../types';
import { POSITION_BADGE_CLASS, POSITION_SHORT, formatNumber, formatPrice } from '../utils/format';
import { useLazyJson } from '../hooks/useLazyJson';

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
  players?: Player[];
  teams?: Team[];
  rivalsPath?: string;
  onOpenPlayer?: (id: number) => void;
}

export function ManagerLeaguesSection({
  manager,
  players = [],
  teams = [],
  rivalsPath,
  onOpenPlayer,
}: LeaguesProps) {
  const { data: rivalsData } = useLazyJson<RivalsData>(rivalsPath, manager.updatedAt);
  const [selectedRivalId, setSelectedRivalId] = useState<number | null>(null);
  const [rivalViewMode, setRivalViewMode] = useState<'vs' | 'pitch'>('vs');
  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  // Kompisliga-graf (Toppstriden omgång för omgång)
  const raceChart = useMemo(() => {
    const race = rivalsData?.leagueRace;
    if (!race || race.series.length < 2) return null;
    const allEvs = Array.from(
      new Set(race.series.flatMap((s) => s.pointsByEvent.map((p) => p[0]))),
    ).sort((a, b) => a - b);
    if (allEvs.length < 2) return null;
    const allPts = race.series.flatMap((s) => s.pointsByEvent.map((p) => p[1]));
    const minP = Math.min(...allPts);
    const maxP = Math.max(...allPts);
    const span = Math.max(1, maxP - minP);
    const width = 640;
    const height = 185;
    const padX = 24;
    const padY = 18;
    const palette = ['#fbbf24', '#34d399', '#38bdf8', '#fb7185', '#c084fc'];
    const lines = race.series.map((s, idx) => {
      const ptsMap = new Map(s.pointsByEvent);
      const coords = allEvs
        .filter((ev) => ptsMap.has(ev))
        .map((ev) => {
          const x = padX + ((ev - allEvs[0]) / Math.max(1, allEvs[allEvs.length - 1] - allEvs[0])) * (width - padX * 2);
          const y = padY + (1 - ((ptsMap.get(ev)! - minP) / span)) * (height - padY * 2);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
      const lastPts = s.pointsByEvent[s.pointsByEvent.length - 1]?.[1] ?? 0;
      return {
        ...s,
        color: s.isMe ? '#fbbf24' : palette[(idx % (palette.length - 1)) + 1],
        polyline: coords,
        lastPts,
      };
    });
    return { leagueName: race.leagueName, width, height, lines, firstEv: allEvs[0], lastEv: allEvs[allEvs.length - 1] };
  }, [rivalsData]);

  const rivalEntries = useMemo(
    () =>
      rivalsData?.entries
        ? Object.values(rivalsData.entries).sort((a, b) => b.total - a.total)
        : [],
    [rivalsData],
  );

  // League Template (EO% across fetched rivals)
  const templatePlayers = useMemo(() => {
    if (rivalEntries.length < 3 || players.length === 0) return [];
    const counts = new Map<number, { owned: number; captained: number }>();
    for (const r of rivalEntries) {
      for (const pk of r.picks) {
        const pid = pk[0];
        const mult = pk[1];
        const cur = counts.get(pid) ?? { owned: 0, captained: 0 };
        cur.owned += 1;
        if (mult > 1) cur.captained += 1;
        counts.set(pid, cur);
      }
    }
    const n = rivalEntries.length;
    return Array.from(counts.entries())
      .map(([id, c]) => ({
        player: playerById.get(id),
        pct: (c.owned / n) * 100,
        capPct: (c.captained / n) * 100,
      }))
      .filter((x): x is { player: Player; pct: number; capPct: number } => Boolean(x.player))
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 8);
  }, [rivalEntries, players.length, playerById]);

  const activeRival = useMemo(
    () =>
      selectedRivalId && rivalsData?.entries
        ? (rivalsData.entries[String(selectedRivalId)] ?? null)
        : null,
    [selectedRivalId, rivalsData],
  );

  const rivalComparison = useMemo(() => {
    if (!activeRival) return null;
    const myStarterIds = new Set(manager.picks.filter((p) => p.role === 'starter').map((p) => p.playerId));
    const myAllIds = new Set(manager.picks.map((p) => p.playerId));
    const rivalStarterIds = new Set(activeRival.picks.filter((pk) => pk[2] <= 11).map((pk) => pk[0]));
    const rivalAllIds = new Set(activeRival.picks.map((pk) => pk[0]));

    const shared = [...myAllIds].filter((id) => rivalAllIds.has(id));
    const onlyMine = [...myStarterIds].filter((id) => !rivalStarterIds.has(id));
    const onlyRival = [...rivalStarterIds].filter((id) => !myStarterIds.has(id));
    const myCap = manager.picks.find((p) => p.isCaptain)?.playerId ?? null;
    const rivalCap = activeRival.picks.find((pk) => pk[3] === 1)?.[0] ?? null;

    return { shared, onlyMine, onlyRival, myCap, rivalCap };
  }, [activeRival, manager.picks]);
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
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <span>{gap === 0 ? 'Ledare' : gap}</span>
                      {!isMe && rivalsData?.entries?.[String(row.entryId)] && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRivalId(row.entryId);
                              setRivalViewMode('vs');
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            title={`Jämför ditt lag mot ${row.entryName}`}
                            className="rounded-md border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 hover:bg-amber-400/25"
                          >
                            VS
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRivalId(row.entryId);
                              setRivalViewMode('pitch');
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            title={`Visa fotbollsplanen för ${row.entryName}`}
                            className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                          >
                            Elva
                          </button>
                        </>
                      )}
                    </div>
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
      {/* Rival Comparison + Mini-League Template */}
      {rivalEntries.length > 0 && (
        <section className="rounded-2xl border border-amber-400/30 bg-[#0e1f40] p-4 space-y-3.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <GitCompare className="h-4 w-4 text-amber-400" />
              <h3 className="text-sm font-extrabold text-white">
                Rival-koll (Omg {rivalsData?.event})
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Välj rival att jämföra med"
                value={selectedRivalId ?? ''}
                onChange={(e) => setSelectedRivalId(e.target.value ? Number(e.target.value) : null)}
                className="flex-1 sm:w-64 h-9 rounded-xl border border-[#244075] bg-[#060f21] px-2.5 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none"
              >
                <option value="">Välj rival från dina kompisligor ({rivalEntries.length})...</option>
                {rivalEntries.map((r) => (
                  <option key={r.entryId} value={r.entryId}>
                    {r.entryName} ({r.playerName}) • {formatNumber(r.total)} p
                  </option>
                ))}
              </select>
              {activeRival && (
                <button
                  type="button"
                  onClick={() => setSelectedRivalId(null)}
                  aria-label="Stäng rivaljämförelse"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#244075] bg-[#060f21] text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {activeRival && rivalComparison ? (
            <div className="space-y-3 pt-1">
              {/* Toggle VS vs Rival's Full Pitch */}
              <div className="inline-flex rounded-xl border border-[#244075] bg-[#060f21] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setRivalViewMode('vs')}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 font-bold transition-colors ${
                    rivalViewMode === 'vs' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <GitCompare className="h-3 w-3" /> Jämför (VS)
                </button>
                <button
                  type="button"
                  onClick={() => setRivalViewMode('pitch')}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 font-bold transition-colors ${
                    rivalViewMode === 'pitch' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Shield className="h-3 w-3" /> {activeRival.entryName}s elva
                </button>
              </div>

              {rivalViewMode === 'pitch' ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-extrabold text-white">
                      {activeRival.entryName}{' '}
                      <span className="font-normal text-slate-400">({activeRival.playerName})</span>
                    </span>
                    <div className="flex items-center gap-2 tabular-nums">
                      <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 font-bold text-emerald-300">
                        Omg {rivalsData?.event}: {activeRival.eventPoints} p
                      </span>
                      <span className="text-slate-300 font-semibold">
                        Totalt: {formatNumber(activeRival.total)} p
                      </span>
                      {activeRival.activeChip && (
                        <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                          {getChipLabel(activeRival.activeChip)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Rival Tactical Pitch */}
                  <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-b from-emerald-950/85 via-[#0d2d22] to-emerald-950/85 p-3 space-y-3">
                    {([1, 2, 3, 4] as PositionId[]).map((pos) => {
                      const row = activeRival.picks
                        .filter((pk) => pk[2] <= 11)
                        .map((pk) => ({ pk, player: playerById.get(pk[0]) }))
                        .filter((x): x is { pk: number[]; player: Player } => Boolean(x.player) && x.player!.position === pos);
                      if (row.length === 0) return null;
                      return (
                        <div key={pos} className="flex justify-center gap-1.5 sm:gap-2.5 flex-wrap">
                          {row.map(({ pk, player }) => {
                            const isCap = pk[3] === 1;
                            const isVc = pk[4] === 1;
                            const mult = pk[1] || 1;
                            return (
                              <button
                                key={player.id}
                                type="button"
                                onClick={() => onOpenPlayer?.(player.id)}
                                className={`relative flex flex-col items-center rounded-xl border p-1.5 w-[74px] sm:w-[104px] text-center bg-slate-950/85 hover:border-amber-400 transition-colors ${
                                  isCap ? 'border-amber-400' : 'border-emerald-500/30'
                                }`}
                              >
                                {isCap && (
                                  <span className="absolute -top-1.5 -right-1.5 flex h-4 px-1 items-center justify-center rounded-full bg-amber-400 text-[9px] font-black text-slate-950">
                                    C{mult > 2 ? `×${mult}` : ''}
                                  </span>
                                )}
                                {isVc && !isCap && (
                                  <span className="absolute -top-1.5 -right-1.5 flex h-4 px-1 items-center justify-center rounded-full bg-slate-300 text-[8px] font-black text-slate-950">
                                    VC
                                  </span>
                                )}
                                <span className="text-[9px] font-bold text-emerald-300/80">
                                  {teamById.get(player.teamId)?.shortName}
                                </span>
                                <span className="w-full truncate text-[11px] font-bold text-white">
                                  {player.webName}
                                </span>
                                <span className="mt-0.5 rounded bg-slate-800 px-1.5 py-0.2 text-[10px] font-extrabold text-emerald-300 tabular-nums">
                                  {player.eventPoints * mult} p
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>

                  {/* Rival Bench */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {activeRival.picks
                      .filter((pk) => pk[2] > 11)
                      .map((pk) => {
                        const p = playerById.get(pk[0]);
                        if (!p) return null;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => onOpenPlayer?.(p.id)}
                            className="rounded-xl border border-slate-800 bg-slate-950/70 p-1.5 text-center hover:border-amber-400/50"
                          >
                            <div className="text-[9px] text-slate-400">
                              {POSITION_SHORT[p.position]} • {teamById.get(p.teamId)?.shortName}
                            </div>
                            <div className="text-[11px] font-semibold text-slate-200 truncate">
                              {p.webName}
                            </div>
                            <div className="text-[10px] font-bold text-slate-300 tabular-nums">
                              {p.eventPoints} p
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </div>
              ) : (
                <>
              <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                  <div className="font-extrabold text-emerald-300 truncate">{manager.teamName} (Du)</div>
                  <div className="mt-1 text-base font-black text-white">
                    {formatNumber(manager.overallPoints)} p{' '}
                    <span className="text-xs font-semibold text-emerald-300">
                      (Omg: {manager.eventPoints} p)
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    Kapten: <strong>{rivalComparison.myCap ? playerById.get(rivalComparison.myCap)?.webName : '–'}</strong>
                  </div>
                </div>
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3">
                  <div className="font-extrabold text-rose-300 truncate">{activeRival.entryName}</div>
                  <div className="mt-1 text-base font-black text-white">
                    {formatNumber(activeRival.total)} p{' '}
                    <span className="text-xs font-semibold text-rose-300">
                      (Omg: {activeRival.eventPoints} p)
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    Kapten: <strong>{rivalComparison.rivalCap ? playerById.get(rivalComparison.rivalCap)?.webName : '–'}</strong>
                    {activeRival.activeChip ? ` • ${getChipLabel(activeRival.activeChip)}` : ''}
                  </div>
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
                <div className="rounded-xl border border-emerald-500/25 bg-[#060f21]/80 p-3 space-y-2">
                  <div className="font-bold text-emerald-300">
                    Dina differentials ({rivalComparison.onlyMine.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {rivalComparison.onlyMine.map((id) => {
                      const p = playerById.get(id);
                      if (!p) return null;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onOpenPlayer?.(id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-white hover:border-amber-400"
                        >
                          <span className={`rounded px-1 text-[9px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}>
                            {POSITION_SHORT[p.position]}
                          </span>
                          <span>{p.webName}</span>
                          <span className="text-slate-400">{teamById.get(p.teamId)?.shortName}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-rose-500/25 bg-[#060f21]/80 p-3 space-y-2">
                  <div className="font-bold text-rose-300">
                    Rivalens differentials ({rivalComparison.onlyRival.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {rivalComparison.onlyRival.map((id) => {
                      const p = playerById.get(id);
                      if (!p) return null;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onOpenPlayer?.(id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-white hover:border-amber-400"
                        >
                          <span className={`rounded px-1 text-[9px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}>
                            {POSITION_SHORT[p.position]}
                          </span>
                          <span>{p.webName}</span>
                          <span className="text-slate-400">{teamById.get(p.teamId)?.shortName}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="text-[11px] text-slate-400">
                Gemensamma spelare ({rivalComparison.shared.length}):{' '}
                <span className="text-slate-200">
                  {rivalComparison.shared.map((id) => playerById.get(id)?.webName ?? `#${id}`).join(', ')}
                </span>
              </div>
                </>
              )}
            </div>
          ) : (
            templatePlayers.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-400">
                  Mest ägda i dina kompisligor (Template, {rivalEntries.length} lag):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {templatePlayers.map(({ player: p, pct, capPct }) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onOpenPlayer?.(p.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#1b325c] bg-[#060f21]/80 px-2.5 py-1 text-[11px] text-slate-200 hover:border-amber-400/50 tabular-nums"
                    >
                      <span className="font-bold text-white">{p.webName}</span>
                      <span className="text-emerald-300 font-bold">{formatNumber(pct, 0)}%</span>
                      {capPct >= 5 && (
                        <span className="text-amber-300 text-[10px]">({formatNumber(capPct, 0)}% C)</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )
          )}
        </section>
      )}

      {/* Kompisliga-graf (Toppstriden omgång för omgång) */}
      {raceChart && (
        <section className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-amber-400" />
              <h3 className="text-sm font-bold text-white">
                Toppstriden i {raceChart.leagueName} (Omg {raceChart.firstEv}–{raceChart.lastEv})
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums">
              {raceChart.lines.map((l) => (
                <span key={l.entryId} className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: l.color }} />
                  <span className={l.isMe ? 'font-extrabold text-amber-300' : 'text-slate-300'}>
                    {l.entryName} ({formatNumber(l.lastPts)})
                  </span>
                </span>
              ))}
            </div>
          </div>

          <div className="w-full overflow-hidden rounded-xl bg-slate-950/70 border border-[#1b325c]/80 p-2">
            <svg
              viewBox={`0 0 ${raceChart.width} ${raceChart.height}`}
              className="w-full h-44"
              role="img"
              aria-label={`Poängutveckling i ${raceChart.leagueName}`}
            >
              {raceChart.lines.map((l) => (
                <polyline
                  key={l.entryId}
                  fill="none"
                  stroke={l.color}
                  strokeWidth={l.isMe ? '3.2' : '2'}
                  strokeOpacity={l.isMe ? '1' : '0.8'}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={l.polyline}
                />
              ))}
            </svg>
          </div>
        </section>
      )}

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
  players?: Player[];
  teams?: Team[];
  onInspectEvent?: (event: number) => void;
  onOpenPlayer?: (id: number) => void;
}

export function ManagerHistorySection({
  manager,
  players = [],
  teams = [],
  onInspectEvent,
  onOpenPlayer,
}: HistoryProps) {
  const history = manager.history;
  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const transferStats = useMemo(() => {
    const list = manager.transfers ?? [];
    if (list.length === 0) return null;
    const withDiff = list.filter((t) => typeof t.netDiff3 === 'number');
    const best =
      withDiff.length > 0
        ? withDiff.reduce((b, c) => ((c.netDiff3 ?? -999) > (b.netDiff3 ?? -999) ? c : b), withDiff[0])
        : null;
    const worst =
      withDiff.length > 0
        ? withDiff.reduce((w, c) => ((c.netDiff3 ?? 999) < (w.netDiff3 ?? 999) ? c : w), withDiff[0])
        : null;
    const totalNet3 = withDiff.reduce((s, t) => s + (t.netDiff3 ?? 0), 0);
    return { list, best, worst, totalNet3 };
  }, [manager.transfers]);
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

      {/* Bytesfacit – Säsongens genidrag & tyngsta byte */}
      {transferStats && (
        <section className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4 text-amber-400" />
              <h3 className="text-sm font-bold text-white">
                Bytesfacit ({transferStats.list.length} byten • 3 omg efter byte)
              </h3>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold tabular-nums ${
                transferStats.totalNet3 >= 0
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-rose-500/20 text-rose-300'
              }`}
            >
              Netto: {transferStats.totalNet3 >= 0 ? '+' : ''}
              {transferStats.totalNet3} p
            </span>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
            {transferStats.best && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                <div className="text-[10px] font-bold uppercase text-emerald-300">
                  Säsongens genidrag (Omg {transferStats.best.event})
                </div>
                <div className="mt-1 font-extrabold text-white">
                  {playerById.get(transferStats.best.elementOut)?.webName ?? `#${transferStats.best.elementOut}`}{' '}
                  →{' '}
                  <span className="text-emerald-300">
                    {playerById.get(transferStats.best.elementIn)?.webName ?? `#${transferStats.best.elementIn}`}
                  </span>
                </div>
                <div className="text-[11px] text-slate-300 tabular-nums mt-0.5">
                  In: <strong>{transferStats.best.inPoints3} p</strong> vs Ut:{' '}
                  <strong>{transferStats.best.outPoints3} p</strong> →{' '}
                  <strong className="text-emerald-300">+{transferStats.best.netDiff3} p</strong>
                </div>
              </div>
            )}
            {transferStats.worst && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3">
                <div className="text-[10px] font-bold uppercase text-rose-300">
                  Dyraste bytet (Omg {transferStats.worst.event})
                </div>
                <div className="mt-1 font-extrabold text-white">
                  {playerById.get(transferStats.worst.elementOut)?.webName ?? `#${transferStats.worst.elementOut}`}{' '}
                  →{' '}
                  <span className="text-rose-300">
                    {playerById.get(transferStats.worst.elementIn)?.webName ?? `#${transferStats.worst.elementIn}`}
                  </span>
                </div>
                <div className="text-[11px] text-slate-300 tabular-nums mt-0.5">
                  In: <strong>{transferStats.worst.inPoints3} p</strong> vs Ut:{' '}
                  <strong>{transferStats.worst.outPoints3} p</strong> →{' '}
                  <strong className="text-rose-300">{transferStats.worst.netDiff3} p</strong>
                </div>
              </div>
            )}
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-[#1b325c]/60 rounded-xl border border-[#1b325c] bg-[#060f21]/70">
            {transferStats.list.slice(0, 30).map((t, idx) => {
              const pIn = playerById.get(t.elementIn);
              const pOut = playerById.get(t.elementOut);
              const diff = t.netDiff3 ?? 0;
              return (
                <div
                  key={`${t.event}-${t.elementIn}-${t.elementOut}-${idx}`}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs tabular-nums"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="rounded bg-[#0e1f40] px-1.5 py-0.5 text-[10px] font-bold text-slate-300 shrink-0">
                      O{t.event}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenPlayer?.(t.elementOut)}
                      className="text-rose-300 hover:underline truncate"
                    >
                      {pOut?.webName ?? `#${t.elementOut}`}
                    </button>
                    <span className="text-slate-500">→</span>
                    <button
                      type="button"
                      onClick={() => onOpenPlayer?.(t.elementIn)}
                      className="font-bold text-emerald-300 hover:underline truncate"
                    >
                      {pIn?.webName ?? `#${t.elementIn}`}
                    </button>
                    <span className="hidden sm:inline text-[10px] text-slate-500">
                      ({teamById.get(pIn?.teamId ?? 0)?.shortName})
                    </span>
                  </div>
                  <div className="shrink-0 flex items-center gap-2">
                    <span className="text-[10px] text-slate-400">
                      {t.inPoints3 ?? 0} vs {t.outPoints3 ?? 0}
                    </span>
                    <span
                      className={`font-extrabold w-10 text-right ${
                        diff > 0 ? 'text-emerald-400' : diff < 0 ? 'text-rose-400' : 'text-slate-400'
                      }`}
                    >
                      {diff > 0 ? `+${diff}` : diff}
                    </span>
                  </div>
                </div>
              );
            })}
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
