import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  BarChart3,
  Crown,
  Share2,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Users,
} from 'lucide-react';
import type { PositionId, SeasonMilestone, SeasonReviewSummary } from '../types';
import { POSITION_BADGE_CLASS, POSITION_FULL, POSITION_SHORT, formatNumber } from '../utils/format';
import { exportSeasonSummaryAsPng } from '../utils/shareImage';

const CHIP_LABELS: Record<string, string> = {
  wildcard: 'Frikort',
  pdbus: 'Parkera bussen',
  uteam: 'Lånelaget',
  '2capt': 'Dubbla kaptener',
  bboost: 'Bänkboost',
  freehit: 'Fribyten',
  '3xc': 'Trippelkapten',
};

const POS_BAR_COLOR: Record<PositionId, string> = {
  1: 'bg-amber-400',
  2: 'bg-sky-400',
  3: 'bg-emerald-400',
  4: 'bg-rose-400',
};

function getChipLabel(name: string): string {
  return CHIP_LABELS[name.toLowerCase()] ?? name;
}

interface StatBullet {
  label: string;
  value: string;
  detail: string;
}

interface Props {
  season: SeasonMilestone;
  summary: SeasonReviewSummary;
}

export function SeasonReviewCard({ season, summary }: Props) {
  const { arrows, halves, captaincy, bench, transfers, chips, topContributors, positionBreakdown } =
    summary;

  const bestChip =
    chips.length > 0
      ? chips.reduce((best, cur) => (cur.points > best.points ? cur : best), chips[0])
      : null;
  const weakestChip =
    chips.length > 1
      ? chips.reduce((worst, cur) => (cur.points < worst.points ? cur : worst), chips[0])
      : null;

  const mvp = topContributors[0] ?? null;
  const halvesDiff = Number((halves.firstHalfAvg - halves.secondHalfAvg).toFixed(1));
  const strongPos =
    positionBreakdown.length > 0
      ? positionBreakdown.reduce((b, c) => (c.points > b.points ? c : b), positionBreakdown[0])
      : null;

  // Build "Det som gick bra" stats list
  const positives: StatBullet[] = [];

  if (mvp) {
    positives.push({
      label: 'Säsongens MVP i ditt lag',
      value: `${mvp.webName} (${mvp.teamShort}) • ${mvp.points} p`,
      detail: `${mvp.starts} starter${mvp.captainStarts > 0 ? ` • ${mvp.captainStarts}× kapten` : ''}`,
    });
  }

  if (season.bestEventPoints !== null && season.bestEvent !== null) {
    positives.push({
      label: 'Bästa omgången',
      value: `${season.bestEventPoints} p (Omg ${season.bestEvent})`,
      detail: season.avgEventPoints
        ? `+${formatNumber(season.bestEventPoints - season.avgEventPoints, 1)} p över ditt säsongssnitt`
        : 'Säsongshögsta poängskörd',
    });
  }

  if (captaincy?.bestCaptain) {
    positives.push({
      label: 'Bästa kaptenvalet',
      value: `${captaincy.bestCaptain.webName} • ${captaincy.bestCaptain.points} p`,
      detail: `Omg ${captaincy.bestCaptain.event} • ${captaincy.hitsCount} fullträffar (≥12 p) under säsongen`,
    });
  }

  if (bestChip) {
    positives.push({
      label: 'Bästa chip-utdelning',
      value: `${getChipLabel(bestChip.name)} • ${bestChip.points} p`,
      detail: `Omg ${bestChip.event}${bestChip.eventRank ? ` • Omg.rank #${formatNumber(bestChip.eventRank)}` : ''}${bestChip.rankDelta && bestChip.rankDelta > 0 ? ` • +${formatNumber(bestChip.rankDelta)} platser` : ''}`,
    });
  }

  if (arrows.biggestClimb) {
    positives.push({
      label: 'Största gröna pilen',
      value: `+${formatNumber(arrows.biggestClimb.delta)} platser`,
      detail: `Omg ${arrows.biggestClimb.event}: #${formatNumber(arrows.biggestClimb.fromRank)} → #${formatNumber(arrows.biggestClimb.toRank)}`,
    });
  }

  if (arrows.bestGreenStreak && arrows.bestGreenStreak.count >= 2) {
    positives.push({
      label: 'Bästa formsviten',
      value: `${arrows.bestGreenStreak.count} gröna pilar i rad`,
      detail: `Omg ${arrows.bestGreenStreak.fromEvent}–${arrows.bestGreenStreak.toEvent}`,
    });
  }

  if (Math.abs(halvesDiff) >= 1.5) {
    const springStronger = halvesDiff > 0;
    positives.push({
      label: springStronger ? 'Stark vårsäsong' : 'Stark avslutning (höst)',
      value: `${formatNumber(springStronger ? halves.firstHalfAvg : halves.secondHalfAvg, 1)} p/omg`,
      detail: `+${formatNumber(Math.abs(halvesDiff), 1)} p/omg bättre än ${springStronger ? 'hösten' : 'våren'}`,
    });
  }

  if (transfers.hitRoundsCount <= 2) {
    positives.push({
      label: 'Bytedisciplin',
      value:
        transfers.totalHits === 0
          ? '0 minuspoäng'
          : `Endast ${transfers.hitRoundsCount} minusomgång (−${transfers.totalHits} p)`,
      detail: `${transfers.total} byten totalt • ${transfers.zeroTransferRounds} omgångar utan byte`,
    });
  } else if (bench.autoSubsPoints > 0) {
    positives.push({
      label: 'Räddad av auto-byten',
      value: `+${bench.autoSubsPoints} p`,
      detail: `Från ${bench.autoSubsCount} automatiska inhopp under säsongen`,
    });
  }

  // Build "Det som gick mindre bra" stats list
  const negatives: StatBullet[] = [];

  if (season.worstEventPoints !== null && season.worstEvent !== null) {
    negatives.push({
      label: 'Tyngsta omgången',
      value: `${season.worstEventPoints} p (Omg ${season.worstEvent})`,
      detail: season.avgEventPoints
        ? `${formatNumber(season.worstEventPoints - season.avgEventPoints, 1)} p under ditt säsongssnitt`
        : 'Säsongslägsta poängskörd',
    });
  }

  if (bench.totalPoints > 0) {
    negatives.push({
      label: 'Poäng kvar på bänken',
      value: `${bench.totalPoints} p (${formatNumber(bench.avgPoints, 1)} p/omg)`,
      detail: bench.worstRound
        ? `${bench.over10Rounds} omg med ≥10 p • Värst Omg ${bench.worstRound.event} (${bench.worstRound.points} p${bench.worstRound.topPlayerName ? `, ${bench.worstRound.topPlayerName} ${bench.worstRound.topPlayerPoints} p` : ''})`
        : `${bench.over10Rounds} omgångar med ≥10 bänkpoäng`,
    });
  }

  if (captaincy && captaincy.blanksCount > 0) {
    negatives.push({
      label: 'Kaptens-floppar (≤4 p)',
      value: `${captaincy.blanksCount} av ${summary.eventsAnalyzed} omgångar`,
      detail: captaincy.worstCaptain
        ? `Sämst: ${captaincy.worstCaptain.webName} (${captaincy.worstCaptain.points} p i Omg ${captaincy.worstCaptain.event})`
        : 'Omgångar där kaptenen stannade på ≤4 p',
    });
  }

  if (captaincy?.biggestMiss) {
    negatives.push({
      label: 'Största kaptensmissen (egen elva)',
      value: `−${captaincy.biggestMiss.diff} p i Omg ${captaincy.biggestMiss.event}`,
      detail: `Valde ${captaincy.biggestMiss.chosenName} (${captaincy.biggestMiss.chosenPts} p) före ${captaincy.biggestMiss.bestName} (${captaincy.biggestMiss.bestPts} p) • Totalt ${captaincy.missedPoints} p missat`,
    });
  }

  if (arrows.biggestDrop) {
    negatives.push({
      label: 'Största röda pilen',
      value: `−${formatNumber(arrows.biggestDrop.delta)} platser`,
      detail: `Omg ${arrows.biggestDrop.event}: #${formatNumber(arrows.biggestDrop.fromRank)} → #${formatNumber(arrows.biggestDrop.toRank)}`,
    });
  }

  if (arrows.worstRedStreak && arrows.worstRedStreak.count >= 2) {
    negatives.push({
      label: 'Tyngsta formsvackan',
      value: `${arrows.worstRedStreak.count} röda pilar i rad`,
      detail: `Omg ${arrows.worstRedStreak.fromEvent}–${arrows.worstRedStreak.toEvent} • Totalt ${arrows.red} röda mot ${arrows.green} gröna pilar`,
    });
  }

  if (Math.abs(halvesDiff) >= 1.5) {
    const autumnWeaker = halvesDiff > 0;
    negatives.push({
      label: autumnWeaker ? 'Tappade fart på hösten' : 'Trögare start på våren',
      value: `${formatNumber(autumnWeaker ? halves.secondHalfAvg : halves.firstHalfAvg, 1)} p/omg`,
      detail: `−${formatNumber(Math.abs(halvesDiff), 1)} p/omg jämfört med ${autumnWeaker ? 'vårsäsongen' : 'höstsäsongen'}`,
    });
  }

  if (weakestChip && bestChip && weakestChip.event !== bestChip.event) {
    negatives.push({
      label: 'Svagaste chip-omgången',
      value: `${getChipLabel(weakestChip.name)} • ${weakestChip.points} p`,
      detail: `Omg ${weakestChip.event}${weakestChip.eventRank ? ` • Omg.rank #${formatNumber(weakestChip.eventRank)}` : ''}`,
    });
  }

  return (
    <div className="rounded-2xl border border-amber-400/30 bg-gradient-to-br from-[#0e1f40] via-[#0a1730] to-[#0e1f40] p-3.5 sm:p-4 space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-[#1b325c] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/20 border border-amber-400/40 text-amber-300">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-sm sm:text-base font-extrabold text-white">
              Säsongssummering {season.season}
            </h4>
            <p className="text-[11px] text-blue-200/70">
              Vad som gick bra &amp; vad som gick mindre bra • {summary.eventsAnalyzed} omgångar
              analyserade
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => void exportSeasonSummaryAsPng(season, summary)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#244075] bg-[#060f21] px-2.5 py-1 text-[10px] font-bold text-slate-200 hover:border-amber-400/50 hover:text-amber-300 transition-colors"
          >
            <Share2 className="h-3 w-3" />
            <span>Dela bild</span>
          </button>
          <span className="rounded-full bg-amber-400/15 border border-amber-400/35 px-2.5 py-1 text-[10px] font-bold text-amber-300">
            {season.finished ? 'Slutsummering' : 'Pågående säsong'}
          </span>
        </div>
      </div>

      {/* 4 Headline KPI Pills */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 tabular-nums">
        {captaincy && (
          <div className="rounded-xl border border-[#1b325c] bg-[#060f21]/80 p-2.5">
            <div className="text-[10px] text-slate-400 flex items-center gap-1">
              <Crown className="h-3 w-3 text-amber-400" />
              <span>Kaptenspoäng</span>
            </div>
            <div className="mt-0.5 text-base font-extrabold text-amber-300">
              {formatNumber(captaincy.totalPoints)} p
            </div>
            <div className="text-[10px] text-slate-400">
              {formatNumber(captaincy.sharePercent, 1)}% av totalen •{' '}
              {formatNumber(captaincy.avgPoints, 1)} p/omg
            </div>
          </div>
        )}

        <div className="rounded-xl border border-[#1b325c] bg-[#060f21]/80 p-2.5">
          <div className="text-[10px] text-slate-400">Gröna / Röda pilar</div>
          <div className="mt-0.5 text-base font-extrabold flex items-center gap-1.5">
            <span className="text-emerald-400 inline-flex items-center">
              {arrows.green}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </span>
            <span className="text-slate-600 text-xs">/</span>
            <span className="text-rose-400 inline-flex items-center">
              {arrows.red}
              <ArrowDownRight className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="text-[10px] text-slate-400">
            {arrows.bestGreenStreak
              ? `Bästa svit: ${arrows.bestGreenStreak.count} gröna`
              : 'Rankutveckling'}
          </div>
        </div>

        <div className="rounded-xl border border-[#1b325c] bg-[#060f21]/80 p-2.5">
          <div className="text-[10px] text-slate-400">Vår vs Höst (snitt)</div>
          <div className="mt-0.5 text-base font-extrabold text-white">
            {formatNumber(halves.firstHalfAvg, 1)}{' '}
            <span className="text-xs font-normal text-slate-500">vs</span>{' '}
            {formatNumber(halves.secondHalfAvg, 1)}
          </div>
          <div className="text-[10px] text-slate-400">
            Omg 1–{halves.firstHalfEvents} / {halves.firstHalfEvents + 1}–
            {halves.firstHalfEvents + halves.secondHalfEvents}
          </div>
        </div>

        <div className="rounded-xl border border-[#1b325c] bg-[#060f21]/80 p-2.5">
          <div className="text-[10px] text-slate-400">Bänk &amp; Auto-byten</div>
          <div className="mt-0.5 text-base font-extrabold text-rose-300">
            {bench.totalPoints} p
          </div>
          <div className="text-[10px] text-slate-400">
            {formatNumber(bench.avgPoints, 1)} p/omg • {bench.autoSubsCount} auto-byten (+
            {bench.autoSubsPoints} p)
          </div>
        </div>
      </div>

      {/* Two-Column Breakdown: What went well vs What went worse */}
      <div className="grid gap-3 lg:grid-cols-2">
        {/* Positives */}
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] p-3 space-y-2.5">
          <div className="flex items-center gap-2 text-emerald-300">
            <ThumbsUp className="h-4 w-4 shrink-0" />
            <h5 className="text-xs font-extrabold uppercase tracking-wider">Det som gick bra</h5>
          </div>
          <ul className="space-y-2">
            {positives.map((item, idx) => (
              <li
                key={idx}
                className="rounded-lg border border-emerald-500/20 bg-[#060f21]/75 px-3 py-2"
              >
                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-semibold text-emerald-200/90">
                    {item.label}
                  </span>
                  <span className="text-xs font-extrabold text-white tabular-nums">
                    {item.value}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">{item.detail}</p>
              </li>
            ))}
          </ul>
        </div>

        {/* Negatives */}
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/[0.06] p-3 space-y-2.5">
          <div className="flex items-center gap-2 text-rose-300">
            <ThumbsDown className="h-4 w-4 shrink-0" />
            <h5 className="text-xs font-extrabold uppercase tracking-wider">
              Det som gick mindre bra
            </h5>
          </div>
          <ul className="space-y-2">
            {negatives.map((item, idx) => (
              <li
                key={idx}
                className="rounded-lg border border-rose-500/20 bg-[#060f21]/75 px-3 py-2"
              >
                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-semibold text-rose-200/90">{item.label}</span>
                  <span className="text-xs font-extrabold text-white tabular-nums">
                    {item.value}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">{item.detail}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Bottom Stats: Position Breakdown + Top 5 MVPs & Chip Scorecard */}
      <div className="grid gap-3 lg:grid-cols-2">
        {/* Points by Position */}
        {positionBreakdown.length > 0 && (
          <div className="rounded-xl border border-[#1b325c] bg-[#060f21]/70 p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                <BarChart3 className="h-3.5 w-3.5 text-amber-400" />
                <span>Poäng per lagdel (Startelva)</span>
              </span>
              {strongPos && (
                <span className="text-[10px] font-semibold text-emerald-300">
                  Starkast: {POSITION_SHORT[strongPos.position]} (
                  {formatNumber(strongPos.sharePercent, 1)}%)
                </span>
              )}
            </div>
            <div className="space-y-2">
              {positionBreakdown.map((row) => {
                const avgPerStart = row.starts > 0 ? row.points / row.starts : 0;
                return (
                  <div key={row.position} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] tabular-nums">
                      <span className="flex items-center gap-1.5 font-semibold text-slate-200">
                        <span
                          className={`rounded border px-1 py-0.2 text-[9px] font-bold ${POSITION_BADGE_CLASS[row.position]}`}
                        >
                          {POSITION_SHORT[row.position]}
                        </span>
                        <span>{POSITION_FULL[row.position]}</span>
                      </span>
                      <span className="text-slate-300">
                        <strong className="text-white">{formatNumber(row.points)} p</strong> (
                        {formatNumber(row.sharePercent, 1)}% • {formatNumber(avgPerStart, 1)}{' '}
                        p/start)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-800/90 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${POS_BAR_COLOR[row.position]}`}
                        style={{ width: `${Math.min(100, row.sharePercent)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Top 5 Contributors + Chip Facit */}
        <div className="rounded-xl border border-[#1b325c] bg-[#060f21]/70 p-3 space-y-3">
          {topContributors.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                  <Users className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Topp 5 poängplockare i ditt lag</span>
                </span>
                <span className="text-[10px] text-slate-400">Inkl. kaptensbonus</span>
              </div>
              <div className="space-y-1">
                {topContributors.map((p, idx) => (
                  <div
                    key={p.playerId}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[#0a1730]/80 px-2.5 py-1.5 text-xs tabular-nums"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={`w-4 text-[11px] font-extrabold ${
                          idx === 0 ? 'text-amber-300' : 'text-slate-400'
                        }`}
                      >
                        {idx + 1}.
                      </span>
                      <span
                        className={`rounded border px-1 py-0.2 text-[9px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}
                      >
                        {POSITION_SHORT[p.position]}
                      </span>
                      <span className="font-bold text-white truncate">{p.webName}</span>
                      <span className="text-[10px] text-slate-400">{p.teamShort}</span>
                      {p.captainStarts > 0 && (
                        <span className="rounded bg-amber-400/20 px-1 py-0.2 text-[9px] font-bold text-amber-300">
                          {p.captainStarts}×C
                        </span>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="font-extrabold text-emerald-300">{p.points} p</span>
                      <span className="text-[10px] text-slate-400 ml-1.5">({p.starts} st)</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {chips.length > 0 && (
            <div className="pt-2 border-t border-[#1b325c]/80 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                <Award className="h-3.5 w-3.5 text-amber-400" />
                <span>Chips-facit</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5 text-[11px] tabular-nums">
                {chips.map((c, idx) => (
                  <div
                    key={`${c.name}-${c.event}-${idx}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/20 bg-amber-500/[0.06] px-2.5 py-1.5"
                  >
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span className="font-bold text-amber-200 truncate">
                        {getChipLabel(c.name)}
                      </span>
                      <span className="text-slate-400 shrink-0">Omg {c.event}</span>
                    </div>
                    <div className="shrink-0 flex items-center gap-2">
                      <span className="font-extrabold text-white">{c.points} p</span>
                      {c.rankDelta !== null && c.rankDelta !== 0 && (
                        <span
                          className={`text-[10px] font-bold ${
                            c.rankDelta > 0 ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {c.rankDelta > 0
                            ? `+${formatNumber(c.rankDelta)}`
                            : formatNumber(c.rankDelta)}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
