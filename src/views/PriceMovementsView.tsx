import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  Filter,
  Flame,
  Snowflake,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { Player, PriceHistoryEntry, Team } from '../types';
import {
  POSITION_BADGE_CLASS,
  POSITION_SHORT,
  formatCostChange,
  formatDateShort,
  formatNumber,
  formatPrice,
  formatSignedInt,
} from '../utils/format';
import { PlayerStatusBadge } from '../components/PlayerStatusBadge';
import { TrackActions } from '../components/TrackActions';

interface Props {
  players: Player[];
  teams: Team[];
  priceHistory: PriceHistoryEntry[];
  squadIds: Set<number>;
  watchlistIds: Set<number>;
  trackedIds: Set<number>;
  onToggleSquad: (id: number) => void;
  onToggleWatchlist: (id: number) => void;
}

export function PriceMovementsView({
  players,
  teams,
  priceHistory,
  squadIds,
  watchlistIds,
  trackedIds,
  onToggleSquad,
  onToggleWatchlist,
}: Props) {
  const [onlyTracked, setOnlyTracked] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'rise' | 'fall'>('all');

  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);

  const scopedPlayers = useMemo(
    () => (onlyTracked ? players.filter((p) => trackedIds.has(p.id)) : players),
    [players, onlyTracked, trackedIds],
  );

  const nearRise = useMemo(
    () =>
      [...scopedPlayers]
        .filter((p) => p.momentumScore > 0 || p.netTransfersEvent > 0)
        .sort((a, b) => b.momentumScore - a.momentumScore || b.netTransfersEvent - a.netTransfersEvent)
        .slice(0, 10),
    [scopedPlayers],
  );

  const nearFall = useMemo(
    () =>
      [...scopedPlayers]
        .filter((p) => p.momentumScore < 0 || p.netTransfersEvent < 0)
        .sort((a, b) => a.momentumScore - b.momentumScore || a.netTransfersEvent - b.netTransfersEvent)
        .slice(0, 10),
    [scopedPlayers],
  );

  const filteredHistory = useMemo(() => {
    return priceHistory.filter((entry) => {
      if (onlyTracked && !trackedIds.has(entry.playerId)) return false;
      if (historyFilter === 'rise' && entry.change <= 0) return false;
      if (historyFilter === 'fall' && entry.change >= 0) return false;
      return true;
    });
  }, [priceHistory, onlyTracked, trackedIds, historyFilter]);

  // Supplement when live history hasn't accumulated diffs yet (e.g. first fetch or off-season)
  const seasonChangesFallback = useMemo(() => {
    if (priceHistory.length > 0) return [];
    const list = scopedPlayers.filter((p) => {
      const delta = p.costChangeEvent !== 0 ? p.costChangeEvent : p.costChangeStart;
      if (delta === 0) return false;
      if (historyFilter === 'rise' && delta <= 0) return false;
      if (historyFilter === 'fall' && delta >= 0) return false;
      return true;
    });
    return list
      .sort((a, b) => {
        const da = a.costChangeEvent !== 0 ? a.costChangeEvent : a.costChangeStart;
        const db = b.costChangeEvent !== 0 ? b.costChangeEvent : b.costChangeStart;
        return Math.abs(db) - Math.abs(da) || b.selectedByPercent - a.selectedByPercent;
      })
      .slice(0, 20);
  }, [priceHistory.length, scopedPlayers, historyFilter]);

  const risesCount =
    priceHistory.length > 0
      ? priceHistory.filter((e) => e.change > 0).length
      : players.filter((p) => p.costChangeStart > 0).length;
  const fallsCount =
    priceHistory.length > 0
      ? priceHistory.filter((e) => e.change < 0).length
      : players.filter((p) => p.costChangeStart < 0).length;
  const hottest = nearRise[0] ?? null;
  const coldest = nearFall[0] ?? null;

  return (
    <div className="space-y-6">
      {/* Top Filter & KPI Strip */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-400">
          Följ bekräftade prisändringar och vilka spelare som närmar sig höjning eller sänkning.
        </p>

        <button
          type="button"
          onClick={() => setOnlyTracked((v) => !v)}
          className={`inline-flex items-center gap-2 self-start sm:self-auto rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
            onlyTracked
              ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
              : 'border-slate-700/80 bg-slate-900 text-slate-300 hover:border-slate-600'
          }`}
        >
          <Filter className="h-3.5 w-3.5" />
          <span>Endast min trupp &amp; bevakning</span>
          <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200">
            {trackedIds.size}
          </span>
        </button>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-[#111a2e] p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Prishöjningar</span>
            <ArrowUpRight className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-emerald-400">{risesCount}</p>
          <p className="text-[11px] text-slate-400">Loggade i historiken</p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#111a2e] p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Prissänkningar</span>
            <ArrowDownRight className="h-4 w-4 text-rose-400" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-rose-400">{fallsCount}</p>
          <p className="text-[11px] text-slate-400">Loggade i historiken</p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#111a2e] p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Hetast uppgång</span>
            <Flame className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-1.5 text-base font-bold text-white truncate">
            {hottest ? hottest.webName : '–'}
          </p>
          <p className="text-[11px] text-emerald-400">
            {hottest
              ? `${formatSignedInt(hottest.netTransfersEvent)} netto • ${hottest.momentumProgress}%`
              : 'Ingen data'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#111a2e] p-3.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Störst säljtryck</span>
            <Snowflake className="h-4 w-4 text-rose-400" />
          </div>
          <p className="mt-1.5 text-base font-bold text-white truncate">
            {coldest ? coldest.webName : '–'}
          </p>
          <p className="text-[11px] text-rose-400">
            {coldest
              ? `${formatSignedInt(coldest.netTransfersEvent)} netto • -${coldest.momentumProgress}%`
              : 'Ingen data'}
          </p>
        </div>
      </div>

      {/* Momentum Top Lists: Near Rise & Near Fall */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Near Rise */}
        <section className="rounded-2xl border border-emerald-500/20 bg-[#111a2e] overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3.5">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                <TrendingUp className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Nära prishöjning</h3>
                <p className="text-[11px] text-slate-400">
                  Nettoövergångar i relation till ägarskap %
                </p>
              </div>
            </div>
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
              Topp {nearRise.length}
            </span>
          </div>

          <div className="divide-y divide-slate-800/80">
            {nearRise.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-400">
                {onlyTracked
                  ? 'Inga av dina valda spelare har positivt prismomentum just nu.'
                  : 'Inga spelare med positivt prismomentum just nu.'}
              </div>
            ) : (
              nearRise.map((p) => {
                const team = teamById.get(p.teamId);
                const pct = Math.min(100, p.momentumProgress);
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-white truncate">
                          {p.webName}
                        </span>
                        <span className="text-xs text-slate-400">{team?.shortName}</span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}
                        >
                          {POSITION_SHORT[p.position]}
                        </span>
                        <PlayerStatusBadge player={p} compact />
                      </div>

                      <div className="mt-1.5 flex items-center gap-2.5">
                        <div className="h-1.5 flex-1 max-w-[160px] rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-lime-400"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-xs font-bold text-emerald-400 tabular-nums">
                          {p.momentumProgress}%
                        </span>
                        <span className="text-[11px] text-slate-400 tabular-nums hidden sm:inline">
                          {formatSignedInt(p.netTransfersEvent)} netto • {formatNumber(p.selectedByPercent, 1)}% äg
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <div className="text-right">
                        <div className="text-sm font-bold text-white tabular-nums">
                          {formatPrice(p.nowCost)}
                        </div>
                        <div className="text-[11px] text-emerald-400 sm:hidden tabular-nums">
                          {formatSignedInt(p.netTransfersEvent)}
                        </div>
                      </div>
                      <TrackActions
                        inSquad={squadIds.has(p.id)}
                        inWatchlist={watchlistIds.has(p.id)}
                        onToggleSquad={() => onToggleSquad(p.id)}
                        onToggleWatchlist={() => onToggleWatchlist(p.id)}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Near Fall */}
        <section className="rounded-2xl border border-rose-500/20 bg-[#111a2e] overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3.5">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-500/15 text-rose-400">
                <TrendingDown className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Nära prissänkning</h3>
                <p className="text-[11px] text-slate-400">
                  Högst säljtryck – risk för -0,1 Mkr
                </p>
              </div>
            </div>
            <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
              Topp {nearFall.length}
            </span>
          </div>

          <div className="divide-y divide-slate-800/80">
            {nearFall.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-400">
                {onlyTracked
                  ? 'Inga av dina valda spelare riskerar prissänkning just nu.'
                  : 'Inga spelare med negativt prismomentum just nu.'}
              </div>
            ) : (
              nearFall.map((p) => {
                const team = teamById.get(p.teamId);
                const pct = Math.min(100, p.momentumProgress);
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-white truncate">
                          {p.webName}
                        </span>
                        <span className="text-xs text-slate-400">{team?.shortName}</span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}
                        >
                          {POSITION_SHORT[p.position]}
                        </span>
                        <PlayerStatusBadge player={p} compact />
                      </div>

                      <div className="mt-1.5 flex items-center gap-2.5">
                        <div className="h-1.5 flex-1 max-w-[160px] rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-orange-500 to-rose-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-xs font-bold text-rose-400 tabular-nums">
                          -{p.momentumProgress}%
                        </span>
                        <span className="text-[11px] text-slate-400 tabular-nums hidden sm:inline">
                          {formatSignedInt(p.netTransfersEvent)} netto • {formatNumber(p.selectedByPercent, 1)}% äg
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      <div className="text-right">
                        <div className="text-sm font-bold text-white tabular-nums">
                          {formatPrice(p.nowCost)}
                        </div>
                        <div className="text-[11px] text-rose-400 sm:hidden tabular-nums">
                          {formatSignedInt(p.netTransfersEvent)}
                        </div>
                      </div>
                      <TrackActions
                        inSquad={squadIds.has(p.id)}
                        inWatchlist={watchlistIds.has(p.id)}
                        onToggleSquad={() => onToggleSquad(p.id)}
                        onToggleWatchlist={() => onToggleWatchlist(p.id)}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Confirmed Price Changes History */}
      <section className="rounded-2xl border border-slate-800 bg-[#111a2e] overflow-hidden">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-slate-400" />
            <div>
              <h3 className="text-sm font-bold text-white">Senaste bekräftade prisändringar</h3>
              <p className="text-[11px] text-slate-400">
                Loggade automatiskt via prisjämförelse i price-history.json
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900/90 p-0.5 text-xs">
            {(
              [
                ['all', 'Alla'],
                ['rise', 'Höjningar'],
                ['fall', 'Sänkningar'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setHistoryFilter(val)}
                className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                  historyFilter === val
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-slate-800/80">
          {filteredHistory.length > 0 ? (
            filteredHistory.map((entry) => {
              const isRise = entry.change > 0;
              const currentPlayer = playerById.get(entry.playerId);
              return (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                        isRise
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                          : 'border-rose-500/40 bg-rose-500/15 text-rose-400'
                      }`}
                    >
                      {isRise ? (
                        <ArrowUpRight className="h-4 w-4" />
                      ) : (
                        <ArrowDownRight className="h-4 w-4" />
                      )}
                    </span>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-white truncate">
                          {entry.webName}
                        </span>
                        <span className="text-xs text-slate-400">{entry.teamShortName}</span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${POSITION_BADGE_CLASS[entry.position]}`}
                        >
                          {POSITION_SHORT[entry.position]}
                        </span>
                        {currentPlayer && <PlayerStatusBadge player={currentPlayer} compact />}
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {formatDateShort(entry.date)}
                        {entry.event ? ` • Omgång ${entry.event}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <div className="flex items-center justify-end gap-1.5 text-sm tabular-nums">
                        <span className="text-slate-400 line-through text-xs">
                          {formatPrice(entry.oldCost)}
                        </span>
                        <span className="font-bold text-white">
                          {formatPrice(entry.newCost)}
                        </span>
                      </div>
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                          isRise
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {formatCostChange(entry.change)} Mkr
                      </span>
                    </div>

                    <TrackActions
                      inSquad={squadIds.has(entry.playerId)}
                      inWatchlist={watchlistIds.has(entry.playerId)}
                      onToggleSquad={() => onToggleSquad(entry.playerId)}
                      onToggleWatchlist={() => onToggleWatchlist(entry.playerId)}
                    />
                  </div>
                </div>
              );
            })
          ) : seasonChangesFallback.length > 0 ? (
            <>
              <div className="bg-slate-900/60 px-4 py-2 text-[11px] text-slate-400">
                Visar säsongens största prisändringar tills nästa automatiska diff-körning loggar
                dagliga förändringar i <code className="text-slate-300">price-history.json</code>.
              </div>
              {seasonChangesFallback.map((p) => {
                const delta = p.costChangeEvent !== 0 ? p.costChangeEvent : p.costChangeStart;
                const isRise = delta > 0;
                const startCost = p.nowCost - delta;
                const team = teamById.get(p.teamId);
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                          isRise
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                            : 'border-rose-500/40 bg-rose-500/15 text-rose-400'
                        }`}
                      >
                        {isRise ? (
                          <ArrowUpRight className="h-4 w-4" />
                        ) : (
                          <ArrowDownRight className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-sm text-white truncate">
                            {p.webName}
                          </span>
                          <span className="text-xs text-slate-400">{team?.shortName}</span>
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}
                          >
                            {POSITION_SHORT[p.position]}
                          </span>
                          <PlayerStatusBadge player={p} compact />
                        </div>
                        <p className="text-[11px] text-slate-400">
                          {p.costChangeEvent !== 0 ? 'Denna omgång' : 'Totalt under säsongen'} •{' '}
                          {formatNumber(p.selectedByPercent, 1)}% äg
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="flex items-center justify-end gap-1.5 text-sm tabular-nums">
                          <span className="text-slate-400 line-through text-xs">
                            {formatPrice(startCost)}
                          </span>
                          <span className="font-bold text-white">{formatPrice(p.nowCost)}</span>
                        </div>
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                            isRise
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {formatCostChange(delta)} Mkr
                        </span>
                      </div>
                      <TrackActions
                        inSquad={squadIds.has(p.id)}
                        inWatchlist={watchlistIds.has(p.id)}
                        onToggleSquad={() => onToggleSquad(p.id)}
                        onToggleWatchlist={() => onToggleWatchlist(p.id)}
                      />
                    </div>
                  </div>
                );
              })}
            </>
          ) : (
            <div className="p-6 text-center text-sm text-slate-400">
              {onlyTracked
                ? 'Inga loggade prisändringar för dina bevakade spelare ännu.'
                : 'Inga bekräftade prisändringar matchar valt filter.'}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
