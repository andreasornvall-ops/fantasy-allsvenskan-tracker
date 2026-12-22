import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  Filter,
  Flame,
  Info,
  Snowflake,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type { DataMeta, Player, PredictionConfidence, PriceHistoryEntry, Team } from '../types';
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
  meta?: DataMeta | null;
  squadIds: Set<number>;
  watchlistIds: Set<number>;
  trackedIds: Set<number>;
  onToggleSquad: (id: number) => void;
  onToggleWatchlist: (id: number) => void;
}

const CONFIDENCE_LABEL: Record<PredictionConfidence, { label: string; cls: string }> = {
  high: { label: 'Hög säkerhet', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
  medium: { label: 'Medel', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  low: { label: 'Tidig signal', cls: 'bg-slate-800 text-slate-300 border-slate-700' },
};

export function PriceMovementsView({
  players,
  teams,
  priceHistory,
  meta,
  squadIds,
  watchlistIds,
  trackedIds,
  onToggleSquad,
  onToggleWatchlist,
}: Props) {
  const [onlyTracked, setOnlyTracked] = useState(false);
  const [onlyTonight, setOnlyTonight] = useState(false);
  const [showMethodInfo, setShowMethodInfo] = useState(false);
  const [mobilePredTab, setMobilePredTab] = useState<'rise' | 'fall'>('rise');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'rise' | 'fall'>('all');

  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);

  const scopedPlayers = useMemo(
    () => (onlyTracked ? players.filter((p) => trackedIds.has(p.id)) : players),
    [players, onlyTracked, trackedIds],
  );

  const hasActiveTransfers = useMemo(
    () => players.some((p) => p.netTransfersEvent !== 0),
    [players],
  );

  const nearRise = useMemo(
    () =>
      [...scopedPlayers]
        .filter((p) => {
          if (p.netTransfersEvent <= 0 && p.momentumScore <= 0) return false;
          if (onlyTonight && p.momentumProgress < 95) return false;
          return true;
        })
        .sort(
          (a, b) =>
            b.momentumProgress - a.momentumProgress ||
            b.netTransfersEvent - a.netTransfersEvent,
        )
        .slice(0, 12),
    [scopedPlayers, onlyTonight],
  );

  const nearFall = useMemo(
    () =>
      [...scopedPlayers]
        .filter((p) => {
          if (p.netTransfersEvent >= 0 && p.momentumScore >= 0) return false;
          if (onlyTonight && p.momentumProgress < 95) return false;
          return true;
        })
        .sort(
          (a, b) =>
            b.momentumProgress - a.momentumProgress ||
            a.netTransfersEvent - b.netTransfersEvent,
        )
        .slice(0, 12),
    [scopedPlayers, onlyTonight],
  );

  const riseTonightCount = useMemo(
    () =>
      scopedPlayers.filter(
        (p) =>
          p.predictedAction === 'rise_tonight' ||
          (p.momentumScore > 0 && p.momentumProgress >= 95),
      ).length,
    [scopedPlayers],
  );

  const fallTonightCount = useMemo(
    () =>
      scopedPlayers.filter(
        (p) =>
          p.predictedAction === 'fall_tonight' ||
          (p.momentumScore < 0 && p.momentumProgress >= 95),
      ).length,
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

  const renderPredictionRow = (p: Player, direction: 'rise' | 'fall') => {
    const team = teamById.get(p.teamId);
    const isRise = direction === 'rise';
    const progress = p.momentumProgress;
    const barPercent = Math.min(100, Math.round((progress / 125) * 100));
    const isTonight = progress >= 95;
    const isSoon = progress >= 60 && progress < 95;
    const predictedNewCost = isRise ? p.nowCost + 1 : Math.max(40, p.nowCost - 1);
    const conf = p.predictionConfidence ? CONFIDENCE_LABEL[p.predictionConfidence] : null;

    return (
      <div
        key={p.id}
        className="px-3.5 sm:px-4 py-3 hover:bg-slate-800/40 transition-colors space-y-2"
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-semibold text-sm text-white truncate">{p.webName}</span>
              <span className="text-xs text-slate-400">{team?.shortName}</span>
              <span
                className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}
              >
                {POSITION_SHORT[p.position]}
              </span>
              {isTonight && (
                <span
                  className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
                    isRise
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                      : 'border-rose-400/50 bg-rose-500/20 text-rose-200'
                  }`}
                >
                  <Zap className="h-2.5 w-2.5" />
                  {isRise ? 'Inatt +0,1' : 'Inatt -0,1'}
                </span>
              )}
              {isSoon && (
                <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                  1–2 d
                </span>
              )}
              <PlayerStatusBadge player={p} compact />
            </div>

            <p className="mt-1 text-[11px] text-slate-400 truncate">
              {p.predictionReason ||
                `${formatSignedInt(p.netTransfersEvent)} netto • ${formatNumber(p.selectedByPercent, 1)}% äg`}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="text-right tabular-nums">
              <div className="text-sm font-bold text-white">{formatPrice(p.nowCost)}</div>
              {(isTonight || isSoon) && (
                <div
                  className={`text-[11px] font-semibold ${
                    isRise ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  → {formatPrice(predictedNewCost)}
                </div>
              )}
            </div>
            <TrackActions
              inSquad={squadIds.has(p.id)}
              inWatchlist={watchlistIds.has(p.id)}
              onToggleSquad={() => onToggleSquad(p.id)}
              onToggleWatchlist={() => onToggleWatchlist(p.id)}
            />
          </div>
        </div>

        {/* Target Progress Bar with 100% threshold marker */}
        <div className="flex items-center gap-2">
          <div className="relative h-2 flex-1 rounded-full bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                isRise
                  ? isTonight
                    ? 'bg-gradient-to-r from-emerald-500 to-lime-300'
                    : 'bg-emerald-500/80'
                  : isTonight
                    ? 'bg-gradient-to-r from-orange-500 to-rose-400'
                    : 'bg-rose-500/80'
              }`}
              style={{ width: `${barPercent}%` }}
            />
            <span
              title="100% gräns för prisändring"
              className="absolute top-0 bottom-0 left-[80%] w-0.5 bg-white/70"
            />
          </div>
          <span
            className={`text-xs font-extrabold tabular-nums w-11 text-right ${
              isRise ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {isRise ? '+' : '-'}
            {progress}%
          </span>
          {conf && (isTonight || isSoon) && (
            <span
              className={`hidden sm:inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${conf.cls}`}
            >
              {conf.label}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Top Filter & Info Bar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center justify-between sm:justify-start gap-2">
          <p className="text-xs sm:text-sm text-slate-400">
            Ägarrelativ prisprognos (uppdateras nattetid)
          </p>
          <button
            type="button"
            onClick={() => setShowMethodInfo((v) => !v)}
            title="Hur fungerar prisprognosen?"
            aria-label="Hur fungerar prisprognosen?"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-slate-400 hover:text-white"
          >
            <Info className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyTonight((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              onlyTonight
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                : 'border-slate-700/80 bg-slate-900 text-slate-300 hover:border-slate-600'
            }`}
          >
            <Zap className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Inatt (≥95%)</span>
          </button>

          <button
            type="button"
            onClick={() => setOnlyTracked((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              onlyTracked
                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                : 'border-slate-700/80 bg-slate-900 text-slate-300 hover:border-slate-600'
            }`}
          >
            <Filter className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Min trupp</span>
            <span className="rounded-full bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200">
              {trackedIds.size}
            </span>
          </button>
        </div>
      </div>

      {/* Expandable Methodology & Fantasy Allsvenskan Rules Note */}
      {showMethodInfo && (
        <div className="rounded-2xl border border-slate-700/80 bg-slate-900/90 p-3.5 sm:p-4 text-xs text-slate-300 space-y-2.5">
          <h4 className="font-bold text-white">Så här räknar vi (simulering av prisalgoritmen)</h4>
          <p className="text-slate-400">
            Siffrorna är en simulering av Fantasy Allsvenskans hemliga prisalgoritm — priser
            uppdateras 1×/dygn (nattetid). Prisökningsdelen är mest tillförlitlig.
          </p>

          <div className="space-y-1">
            <p className="font-bold text-emerald-300">Prisökning</p>
            <ul className="list-disc pl-5 space-y-0.5 text-slate-400">
              <li>
                <strong>Tröskel (Estimat för ökning)</strong> beror på tidigare höjningar i år:{' '}
                <strong className="text-slate-200">900</strong> (0 höjn.),{' '}
                <strong className="text-slate-200">1 800</strong> (1 höjn.),{' '}
                <strong className="text-slate-200">2 700</strong> (2 höjn.) osv.
              </li>
              <li>
                <strong>Förbrukade övergångar</strong> nollställs automatiskt vid varje officiell
                prisändring så gamla köp inte räknas dubbelt.
              </li>
              <li>
                Statusändringar påverkar inte ökningströskeln.{' '}
                <strong>Framsteg</strong> = |Netto − nollövergångar| ÷ Estimat × 100 %.
              </li>
            </ul>
          </div>

          <div className="space-y-1">
            <p className="font-bold text-rose-300">Prissänkning</p>
            <ul className="list-disc pl-5 space-y-0.5 text-slate-400">
              <li>
                På eller under utgångspris beräknas tröskeln som % av ägare
                {meta?.totalManagers ? ` (${formatNumber(meta.totalManagers)} managers)` : ''}:{' '}
                <strong className="text-slate-200">−15%</strong> tillgänglig,{' '}
                <strong className="text-amber-300">−18%</strong> tveksam (gul),{' '}
                <strong className="text-rose-300">−30%</strong> skadad/avstängd/borta (röd).
              </li>
              <li>
                Har spelaren redan stigit minst en gång i år byter sänkningen till{' '}
                <strong className="text-slate-200">fast tröskel 900 övergångar</strong> (oberoende
                av status och ägarandel).
              </li>
              <li>
                <strong>Frikort &amp; Lånelaget</strong> dras bort som nollövergångar (och Frikort
                höjer effektiv sänkningströskel).
              </li>
            </ul>
          </div>

          <p className="text-[11px] text-slate-400 border-t border-slate-800 pt-2">
            <strong>50%-regeln:</strong> Vid försäljning behåller du 50% av vinsten (+0,2 Mkr upp
            ger +0,1 Mkr i säljpris). Följ exakt säljpris och skydd mot −0,1 under{' '}
            <em>Min Trupp</em>.
          </p>
        </div>
      )}

      {/* High Frikort / Lånelaget Chip Noise Warning */}
      {meta?.chipActivity?.highChipActivity && hasActiveTransfers && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-3 text-xs text-amber-200 flex items-start gap-2.5">
          <Info className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
          <p>
            <strong className="text-amber-300">Chip-varning (Frikort &amp; Lånelaget):</strong>{' '}
            {formatNumber(meta.chipActivity.chipNoisePercent, 1)}% av alla managers (
            {formatNumber(meta.chipActivity.wildcardCount)} Frikort +{' '}
            {formatNumber(meta.chipActivity.loanTeamCount)} Lånelaget) spelar byteschips denna
            omgång. Prognosen är därför något mer osäker.
          </p>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-emerald-500/25 bg-[#111a2e] p-3 sm:p-3.5">
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-400">
            <span>Troliga +0,1 inatt</span>
            <Flame className="h-4 w-4 text-emerald-400 shrink-0" />
          </div>
          <p className="mt-1 text-xl sm:text-2xl font-extrabold text-emerald-400 tabular-nums">
            {riseTonightCount}
          </p>
          <p className="text-[11px] text-slate-400">≥ 95% framsteg</p>
        </div>

        <div className="rounded-2xl border border-rose-500/25 bg-[#111a2e] p-3 sm:p-3.5">
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-400">
            <span>Troliga -0,1 inatt</span>
            <Snowflake className="h-4 w-4 text-rose-400 shrink-0" />
          </div>
          <p className="mt-1 text-xl sm:text-2xl font-extrabold text-rose-400 tabular-nums">
            {fallTonightCount}
          </p>
          <p className="text-[11px] text-slate-400">≥ 95% framsteg</p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#111a2e] p-3 sm:p-3.5">
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-400">
            <span>Höjningar</span>
            <ArrowUpRight className="h-4 w-4 text-emerald-400 shrink-0" />
          </div>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-white tabular-nums">{risesCount}</p>
          <p className="text-[11px] text-slate-400">
            {priceHistory.length > 0 ? 'Loggade' : 'Under säsongen'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#111a2e] p-3 sm:p-3.5">
          <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-400">
            <span>Sänkningar</span>
            <ArrowDownRight className="h-4 w-4 text-rose-400 shrink-0" />
          </div>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-white tabular-nums">{fallsCount}</p>
          <p className="text-[11px] text-slate-400">
            {priceHistory.length > 0 ? 'Loggade' : 'Under säsongen'}
          </p>
        </div>
      </div>

      {/* Mobile Segmented Switcher for Rise vs Fall Predictions */}
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-900/90 p-1 lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePredTab('rise')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors ${
            mobilePredTab === 'rise'
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              : 'text-slate-400'
          }`}
        >
          <TrendingUp className="h-3.5 w-3.5" />
          <span>Höjning ({nearRise.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePredTab('fall')}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors ${
            mobilePredTab === 'fall'
              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
              : 'text-slate-400'
          }`}
        >
          <TrendingDown className="h-3.5 w-3.5" />
          <span>Sänkning ({nearFall.length})</span>
        </button>
      </div>

      {/* Price Prediction Top Lists */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Predicted Rises */}
        <section
          className={`rounded-2xl border border-emerald-500/20 bg-[#111a2e] overflow-hidden ${
            mobilePredTab === 'rise' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3.5 sm:px-4 py-3">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                <TrendingUp className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white truncate">Prognos: Prishöjning (+0,1)</h3>
                <p className="text-[11px] text-slate-400 truncate">
                  Framsteg mot 100% (vit linje)
                </p>
              </div>
            </div>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
              {nearRise.length} st
            </span>
          </div>

          <div className="divide-y divide-slate-800/80">
            {nearRise.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-400">
                {onlyTonight
                  ? 'Inga spelare över 95%-gränsen för prishöjning just nu.'
                  : onlyTracked
                    ? 'Inga av dina valda spelare närmar sig prishöjning just nu.'
                    : 'Inga aktiva köprörelser just nu.'}
              </div>
            ) : (
              nearRise.map((p) => renderPredictionRow(p, 'rise'))
            )}
          </div>
        </section>

        {/* Predicted Falls */}
        <section
          className={`rounded-2xl border border-rose-500/20 bg-[#111a2e] overflow-hidden ${
            mobilePredTab === 'fall' ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-3.5 sm:px-4 py-3">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-500/15 text-rose-400">
                <TrendingDown className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white truncate">Prognos: Prissänkning (-0,1)</h3>
                <p className="text-[11px] text-slate-400 truncate">
                  Framsteg mot 100% (vit linje)
                </p>
              </div>
            </div>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
              {nearFall.length} st
            </span>
          </div>

          <div className="divide-y divide-slate-800/80">
            {nearFall.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-400">
                {onlyTonight
                  ? 'Inga spelare över 95%-gränsen för prissänkning just nu.'
                  : onlyTracked
                    ? 'Inga av dina valda spelare riskerar prissänkning just nu.'
                    : 'Inga aktiva säljtryck just nu.'}
              </div>
            ) : (
              nearFall.map((p) => renderPredictionRow(p, 'fall'))
            )}
          </div>
        </section>
      </div>

      {/* Confirmed Price Changes History */}
      <section className="rounded-2xl border border-slate-800 bg-[#111a2e] overflow-hidden">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800 px-3.5 sm:px-4 py-3.5">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-slate-400 shrink-0" />
            <div>
              <h3 className="text-sm font-bold text-white">Bekräftade prisändringar</h3>
              <p className="text-[11px] text-slate-400">
                Loggade i price-history.json
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:inline-flex rounded-xl border border-slate-800 bg-slate-900/90 p-0.5 text-xs">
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
                  className="flex items-center justify-between gap-2.5 px-3.5 sm:px-4 py-3 hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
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
                      <div className="flex items-center gap-1.5 flex-wrap">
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
                        {entry.event ? ` • Omg ${entry.event}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <div className="flex items-center justify-end gap-1 text-sm tabular-nums">
                        <span className="text-slate-400 line-through text-xs hidden sm:inline">
                          {formatPrice(entry.oldCost)}
                        </span>
                        <span className="font-bold text-white">{formatPrice(entry.newCost)}</span>
                      </div>
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                          isRise
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {formatCostChange(entry.change)}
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
              <div className="bg-slate-900/60 px-3.5 sm:px-4 py-2 text-[11px] text-slate-400">
                Säsongens största prisrörelser (dagliga ändringar loggas automatiskt under pågående
                säsong).
              </div>
              {seasonChangesFallback.map((p) => {
                const delta = p.costChangeEvent !== 0 ? p.costChangeEvent : p.costChangeStart;
                const isRise = delta > 0;
                const startCost = p.nowCost - delta;
                const team = teamById.get(p.teamId);
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2.5 px-3.5 sm:px-4 py-3 hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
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
                        <div className="flex items-center gap-1.5 flex-wrap">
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
                          {formatNumber(p.selectedByPercent, 1)}% äg
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="flex items-center justify-end gap-1 text-sm tabular-nums">
                          <span className="text-slate-400 line-through text-xs hidden sm:inline">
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
                          {formatCostChange(delta)}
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
