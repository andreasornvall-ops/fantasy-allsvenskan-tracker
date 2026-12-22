import { useMemo, useState } from 'react';
import {
  Award,
  BarChart2,
  ChevronDown,
  ChevronUp,
  Crown,
  ExternalLink,
  Medal,
  NotebookPen,
  Sparkles,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import type { MilestonesData, SeasonMilestone } from '../types';
import {
  POSITION_BADGE_CLASS,
  POSITION_SHORT,
  formatNumber,
  formatPrice,
} from '../utils/format';
import { SeasonReviewCard } from '../components/SeasonReviewCard';

const NOTES_KEY = 'fa_tracker_milestone_notes_v1';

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

function readNotes(): Record<string, string> {
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

interface Props {
  milestones: MilestonesData | null;
  availableSeasonIds: Set<string>;
  onOpenSeason: (seasonId: string) => void;
}

export function MilestonesView({ milestones, availableSeasonIds, onOpenSeason }: Props) {
  const seasons = milestones?.seasons ?? [];

  const [chartMode, setChartMode] = useState<'rank' | 'points'>('rank');
  const [expandedSeason, setExpandedSeason] = useState<string | null>(
    () => seasons.find((s) => s.detailLevel === 'full')?.season ?? seasons[0]?.season ?? null,
  );
  const [notes, setNotes] = useState<Record<string, string>>(() => readNotes());
  const [editingNoteSeason, setEditingNoteSeason] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState('');

  const saveNote = (season: string) => {
    const trimmed = draftNote.trim();
    const next = { ...notes };
    if (trimmed) {
      next[season] = trimmed;
    } else {
      delete next[season];
    }
    setNotes(next);
    setEditingNoteSeason(null);
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  const stats = useMemo(() => {
    if (seasons.length === 0) return null;
    const withRank = seasons.filter((s) => s.finalRank !== null && s.finalRank > 0);
    const bestRankSeason =
      withRank.length > 0
        ? withRank.reduce((b, cur) =>
            (cur.finalRank as number) < (b.finalRank as number) ? cur : b,
          )
        : null;
    const bestPointsSeason = seasons.reduce((b, cur) =>
      cur.totalPoints > b.totalPoints ? cur : b,
    );
    const avgPoints = Math.round(
      seasons.reduce((sum, s) => sum + s.totalPoints, 0) / seasons.length,
    );
    const avgRank =
      withRank.length > 0
        ? Math.round(
            withRank.reduce((sum, s) => sum + (s.finalRank as number), 0) / withRank.length,
          )
        : null;
    const top1000Count = withRank.filter((s) => (s.finalRank as number) <= 1000).length;
    const top2000Count = withRank.filter((s) => (s.finalRank as number) <= 2000).length;

    return {
      totalSeasons: seasons.length,
      firstSeason: seasons[seasons.length - 1]?.season,
      latestSeason: seasons[0]?.season,
      bestRankSeason,
      bestPointsSeason,
      avgPoints,
      avgRank,
      top1000Count,
      top2000Count,
    };
  }, [seasons]);

  // Chronological chart data (oldest -> newest)
  const chartData = useMemo(() => {
    const chrono = [...seasons].reverse();
    if (chrono.length < 2) return null;

    const width = 680;
    const height = 190;
    const padX = 36;
    const padTop = 26;
    const padBottom = 34;

    if (chartMode === 'rank') {
      const valid = chrono.filter((s) => s.finalRank !== null && s.finalRank > 0);
      if (valid.length < 2) return null;
      const ranks = valid.map((s) => s.finalRank as number);
      const minVal = Math.min(...ranks);
      const maxVal = Math.max(...ranks);
      const span = Math.max(maxVal - minVal, 1);

      const coords = valid.map((s, idx) => {
        const x = padX + (idx / (valid.length - 1)) * (width - padX * 2);
        const y =
          padTop + (((s.finalRank as number) - minVal) / span) * (height - padTop - padBottom);
        return {
          season: s.season,
          x,
          y,
          valueLabel: `#${formatNumber(s.finalRank as number)}`,
          isBest: s.finalRank === minVal,
        };
      });

      const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
      const area = `${padX},${height - padBottom} ${polyline} ${width - padX},${height - padBottom}`;
      return { width, height, padBottom, coords, polyline, area };
    }

    const pts = chrono.map((s) => s.totalPoints);
    const minVal = Math.min(...pts) * 0.9;
    const maxVal = Math.max(...pts);
    const span = Math.max(maxVal - minVal, 1);

    const coords = chrono.map((s, idx) => {
      const x = padX + (idx / (chrono.length - 1)) * (width - padX * 2);
      const y =
        padTop + (1 - (s.totalPoints - minVal) / span) * (height - padTop - padBottom);
      return {
        season: s.season,
        x,
        y,
        valueLabel: `${formatNumber(s.totalPoints)} p`,
        isBest: s.totalPoints === maxVal,
      };
    });

    const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const area = `${padX},${height - padBottom} ${polyline} ${width - padX},${height - padBottom}`;
    return { width, height, padBottom, coords, polyline, area };
  }, [seasons, chartMode]);

  if (!milestones || seasons.length === 0) {
    return (
      <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-8 text-center space-y-2">
        <Trophy className="mx-auto h-8 w-8 text-amber-400" />
        <h3 className="text-base font-bold text-white">Inga milstolpar sparade ännu</h3>
        <p className="text-sm text-slate-400 max-w-md mx-auto">
          När datapipelinen har hämtat ditt Lag-ID arkiveras dina avslutade säsonger automatiskt här
          – även när du får ett nytt Lag-ID nästa säsong.
        </p>
      </div>
    );
  }

  const renderExpandedDetails = (s: SeasonMilestone) => {
    const canOpenInApp = s.hasSeasonArchive && availableSeasonIds.has(s.season);
    const starters = s.finalSquad.filter((p) => p.role === 'starter');
    const bench = s.finalSquad.filter((p) => p.role === 'bench');

    return (
      <div className="border-t border-[#1b325c] bg-slate-950/60 p-4 space-y-5">
        {s.detailLevel === 'full' ? (
          <>
            {/* Season Summary: What went well & what went worse (when season is finished) */}
            {s.finished && s.seasonSummary && (
              <SeasonReviewCard season={s} summary={s.seasonSummary} />
            )}

            {/* Season Highlights Grid */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-[#1b325c] bg-slate-900/80 p-3">
                <div className="text-[11px] text-slate-400">Bästa rank under säsong</div>
                <div className="mt-0.5 text-base font-extrabold text-emerald-300 tabular-nums">
                  {s.bestOverallRank ? `#${formatNumber(s.bestOverallRank)}` : '–'}
                </div>
                <div className="text-[11px] text-slate-400">
                  {s.bestOverallRankEvent ? `Omgång ${s.bestOverallRankEvent}` : ''}
                </div>
              </div>

              <div className="rounded-xl border border-[#1b325c] bg-slate-900/80 p-3">
                <div className="text-[11px] text-slate-400">Bästa omgång</div>
                <div className="mt-0.5 text-base font-extrabold text-white tabular-nums">
                  {s.bestEventPoints !== null ? `${s.bestEventPoints} p` : '–'}
                </div>
                <div className="text-[11px] text-slate-400">
                  {s.bestEvent ? `Omg ${s.bestEvent}` : ''}
                  {s.avgEventPoints ? ` • Snitt ${formatNumber(s.avgEventPoints, 1)} p` : ''}
                </div>
              </div>

              <div className="rounded-xl border border-[#1b325c] bg-slate-900/80 p-3">
                <div className="text-[11px] text-slate-400">Slutligt lagvärde</div>
                <div className="mt-0.5 text-base font-extrabold text-white tabular-nums">
                  {s.finalTeamValue !== null ? formatPrice(s.finalTeamValue) : '–'}
                </div>
                <div className="text-[11px] text-slate-400">
                  {s.finalBank !== null ? `Bank: ${formatPrice(s.finalBank)}` : ''}
                </div>
              </div>

              <div className="rounded-xl border border-[#1b325c] bg-slate-900/80 p-3">
                <div className="text-[11px] text-slate-400">Byten &amp; Bänk</div>
                <div className="mt-0.5 text-base font-extrabold text-white tabular-nums">
                  {s.totalTransfers !== null ? `${s.totalTransfers} byten` : '–'}
                </div>
                <div className="text-[11px] text-slate-400">
                  {s.totalTransferHits ? `-${s.totalTransferHits} p minus • ` : ''}
                  {s.totalBenchPoints !== null ? `${s.totalBenchPoints} p på bänk` : ''}
                </div>
              </div>
            </div>

            {/* Best Private Leagues */}
            {s.topLeagues.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Bästa placeringar i kompisligor
                </h4>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {s.topLeagues.map((lg) => {
                    const podium = lg.rank !== null && lg.rank <= 3;
                    return (
                      <div
                        key={lg.id}
                        className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${
                          podium
                            ? 'border-amber-500/35 bg-amber-500/10'
                            : 'border-[#1b325c] bg-slate-900/70'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">{lg.name}</div>
                          <div className="text-[10px] text-slate-400">
                            {lg.rankCount ? `av ${formatNumber(lg.rankCount)} lag` : 'Liga'}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 text-xs font-extrabold tabular-nums ${
                            podium ? 'text-amber-300' : 'text-emerald-300'
                          }`}
                        >
                          #{lg.rank}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Chips Used */}
            {s.chips.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Använda chips
                </h4>
                <div className="flex flex-wrap gap-2">
                  {s.chips.map((c, idx) => (
                    <span
                      key={`${c.name}-${c.event}-${idx}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-200"
                    >
                      <span>{getChipLabel(c.name)}</span>
                      <span className="text-[10px] text-amber-300/90">Omg {c.event}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Final Squad Snapshot */}
            {s.finalSquad.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Sluttrupp ({starters.length} start + {bench.length} bänk)
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {[...starters, ...bench].map((p) => (
                    <span
                      key={p.playerId}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs ${
                        p.role === 'starter'
                          ? 'border-slate-700 bg-slate-900 text-slate-100'
                          : 'border-[#1b325c] bg-slate-900/40 text-slate-400'
                      }`}
                    >
                      <span
                        className={`rounded border px-1 py-0.2 text-[9px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}
                      >
                        {POSITION_SHORT[p.position]}
                      </span>
                      <span className="font-semibold">{p.webName}</span>
                      {p.isCaptain && (
                        <span className="rounded bg-amber-400 px-1 text-[9px] font-black text-slate-950">
                          C
                        </span>
                      )}
                      {p.isViceCaptain && (
                        <span className="rounded bg-slate-300 px-1 text-[9px] font-black text-slate-950">
                          VC
                        </span>
                      )}
                      <span className="text-[10px] text-slate-400">{p.teamShort}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {canOpenInApp && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => onOpenSeason(s.season)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Öppna hela säsong {s.season} i appen</span>
                </button>
              </div>
            )}
          </>
        ) : (
          <p className="text-xs text-slate-400">
            Historisk säsong hämtad från din karriärhistorik i Fantasy Allsvenskan (totalpoäng och
            slutplacering). Från och med säsong 2026 sparas komplett lag-, liga- och chiphistorik
            automatiskt inför kommande år.
          </p>
        )}

        {/* Personal Season Note (localStorage) */}
        <div className="border-t border-[#1b325c]/80 pt-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <NotebookPen className="h-3.5 w-3.5 text-slate-400" />
              <span>Egna anteckningar om {s.season}</span>
            </span>
            {editingNoteSeason !== s.season && (
              <button
                type="button"
                onClick={() => {
                  setEditingNoteSeason(s.season);
                  setDraftNote(notes[s.season] || '');
                }}
                className="text-xs font-semibold text-emerald-400 hover:text-emerald-300"
              >
                {notes[s.season] ? 'Redigera' : '+ Lägg till minne'}
              </button>
            )}
          </div>

          {editingNoteSeason === s.season ? (
            <div className="space-y-2">
              <textarea
                rows={2}
                value={draftNote}
                onChange={(e) => setDraftNote(e.target.value)}
                placeholder="T.ex. Bästa kaptenvalet, favoritspelare eller lärdom inför nästa år..."
                className="w-full rounded-xl border border-slate-700 bg-slate-900 p-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => saveNote(s.season)}
                  className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  Spara
                </button>
                <button
                  type="button"
                  onClick={() => setEditingNoteSeason(null)}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
                >
                  Avbryt
                </button>
              </div>
            </div>
          ) : notes[s.season] ? (
            <p className="rounded-xl border border-[#1b325c] bg-slate-900/70 px-3 py-2 text-xs text-slate-200 whitespace-pre-wrap">
              {notes[s.season]}
            </p>
          ) : (
            <p className="text-[11px] text-slate-500">
              Inga anteckningar sparade ännu (sparas lokalt i webbläsaren).
            </p>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Hall of Fame Header Banner */}
      <section className="rounded-2xl border border-amber-500/25 bg-gradient-to-br from-[#111a2e] via-[#111a2e] to-amber-950/20 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-white">
                Milstolpar &amp; Karriärarkiv
              </h3>
              <p className="text-xs text-slate-400">
                {milestones.managerName}
                {milestones.latestTeamName ? ` • ${milestones.latestTeamName}` : ''} •{' '}
                {stats?.firstSeason}–{stats?.latestSeason}
              </p>
            </div>
          </div>

          <span className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            Sparar automatiskt även vid nytt Lag-ID
          </span>
        </div>

        {stats && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-[#1b325c] bg-slate-950/60 p-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Bästa totalrank</span>
                <Medal className="h-4 w-4 text-amber-400" />
              </div>
              <p className="mt-1 text-xl font-extrabold text-amber-300 tabular-nums">
                {stats.bestRankSeason?.finalRank
                  ? `#${formatNumber(stats.bestRankSeason.finalRank)}`
                  : '–'}
              </p>
              <p className="text-[11px] text-slate-400">
                Säsong {stats.bestRankSeason?.season} • {stats.top2000Count}× Topp 2 000
              </p>
            </div>

            <div className="rounded-xl border border-[#1b325c] bg-slate-950/60 p-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Poängrekord</span>
                <Trophy className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="mt-1 text-xl font-extrabold text-emerald-300 tabular-nums">
                {formatNumber(stats.bestPointsSeason.totalPoints)} p
              </p>
              <p className="text-[11px] text-slate-400">
                Säsong {stats.bestPointsSeason.season}
              </p>
            </div>

            <div className="rounded-xl border border-[#1b325c] bg-slate-950/60 p-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Säsonger</span>
                <Award className="h-4 w-4 text-sky-400" />
              </div>
              <p className="mt-1 text-xl font-extrabold text-white tabular-nums">
                {stats.totalSeasons}
              </p>
              <p className="text-[11px] text-slate-400">
                {stats.firstSeason} – {stats.latestSeason}
              </p>
            </div>

            <div className="rounded-xl border border-[#1b325c] bg-slate-950/60 p-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Karriärsnitt</span>
                <BarChart2 className="h-4 w-4 text-slate-400" />
              </div>
              <p className="mt-1 text-xl font-extrabold text-white tabular-nums">
                {formatNumber(stats.avgPoints)} p
              </p>
              <p className="text-[11px] text-slate-400">
                {stats.avgRank ? `Snittrank #${formatNumber(stats.avgRank)}` : 'Snitt per säsong'}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Career Progression Chart */}
      {chartData && (
        <section className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">Utveckling över säsonger</h3>
            </div>

            <div className="inline-flex self-start sm:self-auto rounded-xl border border-[#1b325c] bg-slate-900 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setChartMode('rank')}
                className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                  chartMode === 'rank'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Totalrank
              </button>
              <button
                type="button"
                onClick={() => setChartMode('points')}
                className={`rounded-lg px-3 py-1.5 font-semibold transition-colors ${
                  chartMode === 'points'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Totalpoäng
              </button>
            </div>
          </div>

          <div className="w-full overflow-x-auto rounded-xl bg-slate-950/70 border border-[#1b325c]/80 p-1.5 sm:p-2">
            <svg
              viewBox={`0 0 ${chartData.width} ${chartData.height}`}
              className="w-full min-w-[330px] h-44 sm:h-48"
              role="img"
              aria-label={
                chartMode === 'rank' ? 'Totalrank per säsong' : 'Totalpoäng per säsong'
              }
            >
              <defs>
                <linearGradient id="careerFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              <polygon points={chartData.area} fill="url(#careerFill)" />
              <polyline
                fill="none"
                stroke="#34d399"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={chartData.polyline}
              />
              {chartData.coords.map((pt) => (
                <g key={pt.season}>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={pt.isBest ? 5 : 3.5}
                    fill={pt.isBest ? '#fbbf24' : '#10b981'}
                    stroke="#0b1120"
                    strokeWidth="2"
                  />
                  <text
                    x={pt.x}
                    y={pt.y - 10}
                    textAnchor="middle"
                    fill={pt.isBest ? '#fcd34d' : '#cbd5e1'}
                    fontSize="10"
                    fontWeight="700"
                  >
                    {pt.valueLabel}
                  </text>
                  <text
                    x={pt.x}
                    y={chartData.height - 10}
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize="11"
                    fontWeight="600"
                  >
                    {pt.season}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </section>
      )}

      {/* Season-by-season Archive Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Säsongsarkiv ({seasons.length})</h3>
          <span className="text-xs text-slate-400">Klicka på en säsong för detaljer</span>
        </div>

        <div className="space-y-3">
          {seasons.map((s) => {
            const isOpen = expandedSeason === s.season;
            const isBestRank = stats?.bestRankSeason?.season === s.season;
            const isBestPts = stats?.bestPointsSeason.season === s.season;
            const isTop1000 = s.finalRank !== null && s.finalRank <= 1000;

            return (
              <div
                key={s.season}
                className={`rounded-2xl border overflow-hidden transition-colors ${
                  s.detailLevel === 'full'
                    ? 'border-emerald-500/30 bg-[#0e1f40]'
                    : 'border-[#1b325c] bg-[#0e1f40]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setExpandedSeason(isOpen ? null : s.season)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-extrabold text-white">
                        Säsong {s.season}
                      </span>
                      {s.detailLevel === 'full' && (
                        <span className="rounded-full bg-emerald-500/15 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          Komplett arkiv
                        </span>
                      )}
                      {isBestPts && (
                        <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                          Poängrekord
                        </span>
                      )}
                      {isBestRank && (
                        <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                          Bästa rank
                        </span>
                      )}
                      {isTop1000 && !isBestRank && (
                        <span className="rounded-full bg-sky-500/15 border border-sky-500/40 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                          Topp 1 000
                        </span>
                      )}
                      {s.rankPercentage && (
                        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                          Topp {s.rankPercentage}%
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400">
                      {s.teamName}
                      {s.managerId ? ` • Lag-ID ${s.managerId}` : ''}
                      {s.eventsPlayed ? ` • ${s.eventsPlayed} omg` : ''}
                      {notes[s.season] ? ' • Har anteckning' : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right tabular-nums">
                      <div className="text-sm font-extrabold text-white">
                        {formatNumber(s.totalPoints)} p
                      </div>
                      <div className="text-xs font-semibold text-emerald-300">
                        {s.finalRank ? `#${formatNumber(s.finalRank)}` : '–'}
                      </div>
                    </div>
                    {isOpen ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {isOpen && renderExpandedDetails(s)}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
