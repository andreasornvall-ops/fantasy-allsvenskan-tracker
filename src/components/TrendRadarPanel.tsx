import { useMemo } from 'react';
import { Flame, Loader2, Snowflake, TrendingDown, TrendingUp } from 'lucide-react';
import type { Player, PlayerGwData, Team } from '../types';
import {
  POSITION_BADGE_CLASS,
  POSITION_SHORT,
  formatNumber,
  formatPrice,
} from '../utils/format';
import { useLazyJson } from '../hooks/useLazyJson';
import { TrackActions } from './TrackActions';

interface Props {
  players: Player[];
  teams: Team[];
  playerGwPath?: string;
  squadIds: Set<number>;
  watchlistIds: Set<number>;
  onToggleSquad: (id: number) => void;
  onToggleWatchlist: (id: number) => void;
  onOpenPlayer: (id: number) => void;
}

interface TrendItem {
  player: Player;
  last3: number[];
  last3Avg: number;
  seasonAvg: number;
  delta: number;
}

export function TrendRadarPanel({
  players,
  teams,
  playerGwPath,
  squadIds,
  watchlistIds,
  onToggleSquad,
  onToggleWatchlist,
  onOpenPlayer,
}: Props) {
  const { data: gwData, loading } = useLazyJson<PlayerGwData>(playerGwPath);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const { rising, cooling, last3Events } = useMemo(() => {
    if (!gwData?.byEvent) return { rising: [] as TrendItem[], cooling: [] as TrendItem[], last3Events: [] as number[] };
    const evs = Object.keys(gwData.byEvent)
      .map(Number)
      .filter((n) => n > 0)
      .sort((a, b) => a - b);
    const last3Evs = evs.slice(-3);
    if (last3Evs.length < 3) return { rising: [] as TrendItem[], cooling: [] as TrendItem[], last3Events: last3Evs };

    const ptsByPlayer = new Map<number, number[]>();
    for (const ev of last3Evs) {
      const rows = gwData.byEvent[String(ev)] ?? [];
      const rowMap = new Map<number, number>();
      for (const r of rows) rowMap.set(r[0], r[1]);
      for (const p of players) {
        if (p.minutes < 450 || p.status !== 'a') continue;
        const arr = ptsByPlayer.get(p.id) ?? [];
        arr.push(rowMap.get(p.id) ?? 0);
        ptsByPlayer.set(p.id, arr);
      }
    }

    const items: TrendItem[] = [];
    for (const p of players) {
      const last3 = ptsByPlayer.get(p.id);
      if (!last3 || last3.length < 3) continue;
      const last3Avg = last3.reduce((s, x) => s + x, 0) / 3;
      const seasonAvg = p.pointsPerGame || 0;
      const delta = last3Avg - seasonAvg;
      items.push({ player: p, last3, last3Avg, seasonAvg, delta });
    }

    const risingList = [...items]
      .filter((x) => x.delta > 0.8 && x.last3Avg >= 5)
      .sort((a, b) => b.delta - a.delta)
      .slice(0, 10);
    const coolingList = [...items]
      .filter((x) => x.delta < -0.8 && x.seasonAvg >= 4)
      .sort((a, b) => a.delta - b.delta)
      .slice(0, 10);

    return { rising: risingList, cooling: coolingList, last3Events: last3Evs };
  }, [gwData, players]);

  const renderRow = (item: TrendItem, hot: boolean) => {
    const { player: p, last3, last3Avg, seasonAvg, delta } = item;
    const tm = teamById.get(p.teamId);
    return (
      <div
        key={p.id}
        className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-[#132952]/50"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`rounded border px-1 py-0.5 text-[9px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}>
              {POSITION_SHORT[p.position]}
            </span>
            <button
              type="button"
              onClick={() => onOpenPlayer(p.id)}
              className="font-bold text-white hover:text-amber-300 truncate"
            >
              {p.webName}
            </button>
            <span className="text-slate-400">{tm?.shortName}</span>
            <span className="text-slate-400 tabular-nums">{formatPrice(p.nowCost)}</span>
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-[10px] text-slate-400 tabular-nums">
            <span>
              Sen. 3: <strong className="text-white">{last3.join(' • ')}</strong> (
              {formatNumber(last3Avg, 1)} p/m)
            </span>
            <span>Snitt: {formatNumber(seasonAvg, 1)}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-0.5 rounded-lg px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${
              hot ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
            }`}
          >
            {hot ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
            {delta > 0 ? '+' : ''}
            {formatNumber(delta, 1)}
          </span>
          <TrackActions
            inSquad={squadIds.has(p.id)}
            inWatchlist={watchlistIds.has(p.id)}
            onToggleSquad={() => onToggleSquad(p.id)}
            onToggleWatchlist={() => onToggleWatchlist(p.id)}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-3.5 sm:p-4">
        <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
          <Flame className="h-4 w-4 text-amber-400" />
          Trendradar – Vaknar till liv vs Formsvacka
        </h3>
        <p className="text-xs text-slate-400 mt-0.5">
          Jämför poängsnittet de 3 senaste omgångarna
          {last3Events.length === 3 ? ` (Omg ${last3Events[0]}–${last3Events[2]})` : ''} mot spelarens
          säsongssnitt för att hitta köplägen innan priset sticker iväg.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs text-amber-300">
          <Loader2 className="h-4 w-4 animate-spin" /> Analyserar formtrender...
        </div>
      ) : rising.length === 0 && cooling.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#244075] p-8 text-center text-xs text-slate-400">
          Ingen omgångsdata tillgänglig för trendanalys (välj Säsong 2026).
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-2xl border border-emerald-500/30 bg-[#0e1f40] overflow-hidden">
            <div className="border-b border-[#1b325c] bg-emerald-500/10 px-4 py-2.5 text-xs font-bold text-emerald-300 flex items-center gap-1.5">
              <Flame className="h-3.5 w-3.5" />
              Heta just nu – Vaknar till liv ({rising.length})
            </div>
            <div className="divide-y divide-[#1b325c]/60">
              {rising.map((item) => renderRow(item, true))}
            </div>
          </section>

          <section className="rounded-2xl border border-rose-500/30 bg-[#0e1f40] overflow-hidden">
            <div className="border-b border-[#1b325c] bg-rose-500/10 px-4 py-2.5 text-xs font-bold text-rose-300 flex items-center gap-1.5">
              <Snowflake className="h-3.5 w-3.5" />
              Kalla just nu – Formsvacka ({cooling.length})
            </div>
            <div className="divide-y divide-[#1b325c]/60">
              {cooling.map((item) => renderRow(item, false))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
