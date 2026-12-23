import { useEffect, useMemo } from 'react';
import { Eye, GitCompare, Loader2, Shield, Tag, X } from 'lucide-react';
import type {
  Fixture,
  GameweekEvent,
  Player,
  PlayerGwData,
  PriceHistoryEntry,
  Team,
} from '../types';
import { PRESET_PLAYER_TAGS, type PlayerAnnotation, type PresetTagId } from '../hooks/usePlayerTags';
import {
  POSITION_BADGE_CLASS,
  POSITION_FULL,
  formatCostChange,
  formatDateShort,
  formatNumber,
  formatPrice,
  getDifficultyBadgeClass,
} from '../utils/format';
import {
  buildFixtureIndex,
  expectedPointsForEvent,
  getUpcomingEvents,
} from '../utils/analytics';
import { useLazyJson } from '../hooks/useLazyJson';
import { PlayerStatusBadge } from './PlayerStatusBadge';

interface Props {
  player: Player;
  teams: Team[];
  fixtures: Fixture[];
  events: GameweekEvent[];
  nextEvent: number | null;
  priceHistory: PriceHistoryEntry[];
  playerGwPath?: string;
  inSquad: boolean;
  inWatchlist: boolean;
  inCompare: boolean;
  compareFull: boolean;
  onToggleSquad: () => void;
  onToggleWatchlist: () => void;
  onToggleCompare: () => void;
  annotation?: PlayerAnnotation;
  onToggleTag?: (tag: PresetTagId) => void;
  onChangeNote?: (note: string) => void;
  onClose: () => void;
}

interface GwRow {
  event: number;
  points: number;
  minutes: number;
  goals: number;
  assists: number;
  cleanSheets: number;
  bonus: number;
}

export function PlayerDetailModal({
  player,
  teams,
  fixtures,
  events,
  nextEvent,
  priceHistory,
  playerGwPath,
  inSquad,
  inWatchlist,
  inCompare,
  compareFull,
  onToggleSquad,
  onToggleWatchlist,
  onToggleCompare,
  annotation,
  onToggleTag,
  onChangeNote,
  onClose,
}: Props) {
  const { data: gwData, loading } = useLazyJson<PlayerGwData>(playerGwPath);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const team = teamById.get(player.teamId);
  const index = useMemo(
    () => buildFixtureIndex(teams, fixtures, nextEvent),
    [teams, fixtures, nextEvent],
  );

  // Close on Escape & lock body scroll
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const gwRows = useMemo<GwRow[]>(() => {
    if (!gwData?.byEvent) return [];
    const rows: GwRow[] = [];
    for (const [ev, list] of Object.entries(gwData.byEvent)) {
      const r = list.find((x) => x[0] === player.id);
      rows.push({
        event: Number(ev),
        points: r?.[1] ?? 0,
        minutes: r?.[2] ?? 0,
        goals: r?.[3] ?? 0,
        assists: r?.[4] ?? 0,
        cleanSheets: r?.[5] ?? 0,
        bonus: r?.[6] ?? 0,
      });
    }
    return rows.sort((a, b) => a.event - b.event);
  }, [gwData, player.id]);

  const maxPts = Math.max(10, ...gwRows.map((r) => r.points));
  const last5 = gwRows.slice(-5);
  const last5Avg = last5.length > 0 ? last5.reduce((s, r) => s + r.points, 0) / last5.length : 0;
  const blanks = gwRows.filter((r) => r.minutes > 0 && r.points <= 2).length;
  const hauls = gwRows.filter((r) => r.points >= 10).length;

  const upcoming = useMemo(
    () => getUpcomingEvents(index, events, nextEvent, 5),
    [index, events, nextEvent],
  );

  const priceEntries = useMemo(
    () => priceHistory.filter((e) => e.playerId === player.id).slice(0, 8),
    [priceHistory, player.id],
  );

  const per90 = (v: number) => (player.minutes >= 90 ? (v / player.minutes) * 90 : 0);

  const kpis: { label: string; value: string; sub?: string }[] = [
    { label: 'Pris', value: formatPrice(player.nowCost), sub: player.costChangeStart !== 0 ? `${formatCostChange(player.costChangeStart)} i år` : 'Oförändrat' },
    { label: 'Form', value: formatNumber(player.form, 1), sub: `${formatNumber(player.pointsPerGame, 1)} p/match` },
    { label: 'Totalpoäng', value: String(player.totalPoints), sub: `${formatNumber(per90(player.totalPoints), 2)} p/90` },
    { label: 'Ägarskap', value: `${formatNumber(player.selectedByPercent, 1)}%`, sub: `${formatNumber(player.netTransfersEvent)} netto` },
    { label: 'Mål / Assist', value: `${player.goalsScored} / ${player.assists}`, sub: `${formatNumber(per90(player.goalsScored + player.assists), 2)} MI/90` },
    { label: 'Minuter', value: formatNumber(player.minutes), sub: `${player.cleanSheets} nollor` },
  ];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Spelarkort ${player.webName}`}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto overscroll-contain rounded-t-2xl sm:rounded-2xl border border-[#1b325c] bg-[#0a1730] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[#1b325c] bg-[#0a1730]/95 backdrop-blur px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${POSITION_BADGE_CLASS[player.position]}`}>
                {POSITION_FULL[player.position]}
              </span>
              <h3 className="text-base font-extrabold text-white truncate">
                {player.firstName} {player.secondName}
              </h3>
              <PlayerStatusBadge player={player} />
            </div>
            <p className="text-xs text-blue-200/70">{team?.name ?? 'Okänt lag'}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Stäng spelarkort"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#1b325c] bg-[#060f21] text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {player.news && (
            <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              {player.news}
            </p>
          )}

          {/* Actions */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onToggleSquad}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-bold transition-colors ${inSquad ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200' : 'border-[#244075] bg-[#0e1f40] text-slate-200 hover:border-emerald-500/40'}`}
            >
              <Shield className="h-3.5 w-3.5" />
              {inSquad ? 'I trupp' : '+ Trupp'}
            </button>
            <button
              type="button"
              onClick={onToggleWatchlist}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-bold transition-colors ${inWatchlist ? 'border-amber-400/60 bg-amber-500/20 text-amber-200' : 'border-[#244075] bg-[#0e1f40] text-slate-200 hover:border-amber-500/40'}`}
            >
              <Eye className="h-3.5 w-3.5" />
              {inWatchlist ? 'Bevakad' : '+ Bevaka'}
            </button>
            <button
              type="button"
              onClick={onToggleCompare}
              disabled={!inCompare && compareFull}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-bold transition-colors disabled:opacity-40 ${inCompare ? 'border-sky-400/60 bg-sky-500/20 text-sky-200' : 'border-[#244075] bg-[#0e1f40] text-slate-200 hover:border-sky-500/40'}`}
            >
              <GitCompare className="h-3.5 w-3.5" />
              {inCompare ? 'Jämförs' : 'Jämför'}
            </button>
          </div>

          {/* Personal Player Tags & Note */}
          {onToggleTag && onChangeNote && (
            <section className="rounded-xl border border-[#1b325c] bg-[#0e1f40] p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                <Tag className="h-3.5 w-3.5 text-amber-400" />
                <span>Egna taggar &amp; anteckning</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_PLAYER_TAGS.map((t) => {
                  const active = annotation?.tags.includes(t.id) ?? false;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onToggleTag(t.id)}
                      className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors ${
                        active
                          ? t.cls
                          : 'border-[#244075] bg-[#060f21] text-slate-400 hover:text-white'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}
                      {t.label}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={annotation?.note ?? ''}
                onChange={(e) => onChangeNote(e.target.value)}
                placeholder="Egen notering (t.ex. tar straffar, köp inför Omg 8)..."
                className="w-full rounded-lg border border-[#244075] bg-[#060f21] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </section>
          )}

          {/* KPIs */}
          <div className="grid grid-cols-3 gap-2 tabular-nums">
            {kpis.map((k) => (
              <div key={k.label} className="rounded-xl border border-[#1b325c] bg-[#0e1f40] p-2.5">
                <div className="text-[10px] text-slate-400">{k.label}</div>
                <div className="text-sm font-extrabold text-white">{k.value}</div>
                {k.sub && <div className="text-[10px] text-slate-400 truncate">{k.sub}</div>}
              </div>
            ))}
          </div>

          {/* Points per GW chart */}
          <section className="rounded-xl border border-[#1b325c] bg-[#0e1f40] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h4 className="text-xs font-bold text-white">Poäng per omgång</h4>
              {gwRows.length > 0 && (
                <span className="text-[10px] text-slate-400 tabular-nums">
                  Snitt sen. 5: <strong className="text-emerald-300">{formatNumber(last5Avg, 1)}</strong> • {hauls}× 10+ • {blanks}× ≤2 p
                </span>
              )}
            </div>
            {loading ? (
              <div className="flex items-center gap-2 text-xs text-amber-300 py-6 justify-center">
                <Loader2 className="h-4 w-4 animate-spin" /> Laddar omgångsdata...
              </div>
            ) : gwRows.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                Ingen omgångsdata tillgänglig för denna säsong.
              </p>
            ) : (
              <div className="flex items-end gap-[3px] h-28 pt-3">
                {gwRows.map((r) => {
                  const h = Math.max(3, (Math.max(0, r.points) / maxPts) * 100);
                  const color =
                    r.minutes === 0
                      ? 'bg-slate-700'
                      : r.points >= 10
                        ? 'bg-amber-400'
                        : r.points >= 5
                          ? 'bg-emerald-400'
                          : r.points >= 2
                            ? 'bg-emerald-700'
                            : 'bg-rose-500/80';
                  return (
                    <div
                      key={r.event}
                      className="flex-1 min-w-0 flex flex-col items-center justify-end h-full"
                      title={`Omg ${r.event}: ${r.points} p (${r.minutes} min)`}
                    >
                      <div className={`w-full rounded-t ${color}`} style={{ height: `${h}%` }} />
                    </div>
                  );
                })}
              </div>
            )}
            {gwRows.length > 0 && (
              <div className="flex justify-between text-[9px] text-slate-500 tabular-nums">
                <span>Omg {gwRows[0].event}</span>
                <span>Omg {gwRows[gwRows.length - 1].event}</span>
              </div>
            )}
          </section>

          {/* Upcoming fixtures */}
          <section className="rounded-xl border border-[#1b325c] bg-[#0e1f40] p-3 space-y-2">
            <h4 className="text-xs font-bold text-white">Kommande matcher &amp; förväntade poäng</h4>
            {upcoming.length === 0 ? (
              <p className="text-xs text-slate-400">Inga kommande omgångar (säsongen är avslutad).</p>
            ) : (
              <div className="grid grid-cols-5 gap-1.5">
                {upcoming.map((ev) => {
                  const cells = index.byTeamEvent.get(player.teamId)?.get(ev) ?? [];
                  const xp = expectedPointsForEvent(player, index, ev);
                  return (
                    <div key={ev} className="rounded-lg bg-[#060f21] p-1.5 text-center space-y-1">
                      <div className="text-[10px] text-slate-400">O{ev}</div>
                      {cells.length === 0 ? (
                        <div className="rounded border border-dashed border-slate-600 py-0.5 text-[10px] font-bold text-slate-400">BLANK</div>
                      ) : (
                        cells.map((c) => (
                          <div key={c.fixtureId} className={`rounded border px-0.5 py-0.5 text-[10px] font-bold ${getDifficultyBadgeClass(c.difficulty)}`}>
                            {c.opponentShort} ({c.isHome ? 'H' : 'B'})
                          </div>
                        ))
                      )}
                      <div className="text-[10px] font-bold text-emerald-300 tabular-nums">{formatNumber(xp, 1)} xP</div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Match by match table */}
          {gwRows.length > 0 && (
            <section className="rounded-xl border border-[#1b325c] bg-[#0e1f40] overflow-hidden">
              <h4 className="text-xs font-bold text-white px-3 py-2.5 border-b border-[#1b325c]">Match för match</h4>
              <div className="max-h-64 overflow-y-auto">
                <table className="w-full text-xs tabular-nums">
                  <thead className="sticky top-0 bg-[#0a1730] text-[10px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-3 py-2 text-left">Omg</th>
                      <th className="px-2 py-2 text-left">Mot</th>
                      <th className="px-2 py-2 text-right">Min</th>
                      <th className="px-2 py-2 text-right">M/A</th>
                      <th className="px-2 py-2 text-right">Bonus</th>
                      <th className="px-3 py-2 text-right">P</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {[...gwRows].reverse().map((r) => {
                      const cells = index.byTeamEvent.get(player.teamId)?.get(r.event) ?? [];
                      return (
                        <tr key={r.event}>
                          <td className="px-3 py-1.5 font-semibold text-white">{r.event}</td>
                          <td className="px-2 py-1.5 text-slate-300 whitespace-nowrap">
                            {cells.length === 0
                              ? '–'
                              : cells
                                  .map((c) => `${c.opponentShort} (${c.isHome ? 'H' : 'B'})${c.goalsFor !== null ? ` ${c.goalsFor}–${c.goalsAgainst}` : ''}`)
                                  .join(', ')}
                          </td>
                          <td className="px-2 py-1.5 text-right text-slate-300">{r.minutes}</td>
                          <td className="px-2 py-1.5 text-right text-slate-300">{r.goals}/{r.assists}</td>
                          <td className="px-2 py-1.5 text-right text-amber-300">{r.bonus || ''}</td>
                          <td className={`px-3 py-1.5 text-right font-extrabold ${r.points >= 10 ? 'text-amber-300' : r.points >= 5 ? 'text-emerald-300' : r.points <= 1 ? 'text-rose-300' : 'text-white'}`}>
                            {r.points}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Price changes */}
          {priceEntries.length > 0 && (
            <section className="rounded-xl border border-[#1b325c] bg-[#0e1f40] p-3 space-y-1.5">
              <h4 className="text-xs font-bold text-white">Prisändringar</h4>
              {priceEntries.map((e) => (
                <div key={e.id} className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-slate-400">{formatDateShort(e.date)}</span>
                  <span className={e.change > 0 ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
                    {formatPrice(e.oldCost)} → {formatPrice(e.newCost)} ({formatCostChange(e.change)})
                  </span>
                </div>
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
