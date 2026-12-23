import { useMemo, useState } from 'react';
import { Award, Building2, Flame, Shield, Sparkles, Target } from 'lucide-react';
import type { Fixture, Team } from '../types';
import { formatNumber } from '../utils/format';

interface TeamRow {
  team: Team;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  gf: number;
  ga: number;
  cs: number;
  homeGf: number;
  homeGa: number;
  homePlayed: number;
  awayGf: number;
  awayGa: number;
  awayPlayed: number;
  pts: number;
}

type TeamSort = 'cs' | 'gf' | 'ga' | 'pts' | 'homeGf' | 'awayGa';

export function TeamStatsPanel({ teams, fixtures }: { teams: Team[]; fixtures: Fixture[] }) {
  const [sortBy, setSortBy] = useState<TeamSort>('cs');

  const rows = useMemo<TeamRow[]>(() => {
    const activeIds = new Set<number>();
    for (const f of fixtures) {
      activeIds.add(f.teamH);
      activeIds.add(f.teamA);
    }
    const map = new Map<number, TeamRow>();
    for (const t of teams) {
      if (activeIds.size > 0 && !activeIds.has(t.id)) continue;
      map.set(t.id, {
        team: t,
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        gf: 0,
        ga: 0,
        cs: 0,
        homeGf: 0,
        homeGa: 0,
        homePlayed: 0,
        awayGf: 0,
        awayGa: 0,
        awayPlayed: 0,
        pts: 0,
      });
    }

    for (const f of fixtures) {
      if (!f.finished || f.teamHScore === null || f.teamAScore === null) continue;
      const h = map.get(f.teamH);
      const a = map.get(f.teamA);
      if (!h || !a) continue;

      h.played++;
      h.homePlayed++;
      h.gf += f.teamHScore;
      h.ga += f.teamAScore;
      h.homeGf += f.teamHScore;
      h.homeGa += f.teamAScore;
      if (f.teamAScore === 0) h.cs++;

      a.played++;
      a.awayPlayed++;
      a.gf += f.teamAScore;
      a.ga += f.teamHScore;
      a.awayGf += f.teamAScore;
      a.awayGa += f.teamHScore;
      if (f.teamHScore === 0) a.cs++;

      if (f.teamHScore > f.teamAScore) {
        h.wins++;
        h.pts += 3;
        a.losses++;
      } else if (f.teamHScore < f.teamAScore) {
        a.wins++;
        a.pts += 3;
        h.losses++;
      } else {
        h.draws++;
        a.draws++;
        h.pts += 1;
        a.pts += 1;
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (sortBy === 'cs') return b.cs - a.cs || a.ga - b.ga;
      if (sortBy === 'gf') return b.gf - a.gf || b.pts - a.pts;
      if (sortBy === 'ga') return b.ga - a.ga; // Most conceded first (target for captains!)
      if (sortBy === 'homeGf') return b.homeGf - a.homeGf;
      if (sortBy === 'awayGa') return b.awayGa - a.awayGa;
      return b.pts - a.pts || b.gf - b.ga - (a.gf - a.ga);
    });
  }, [teams, fixtures, sortBy]);

  const topCs = useMemo(() => [...rows].sort((a, b) => b.cs - a.cs)[0], [rows]);
  const topAttack = useMemo(() => [...rows].sort((a, b) => b.gf - a.gf)[0], [rows]);
  const leakiest = useMemo(() => [...rows].sort((a, b) => b.ga - a.ga)[0], [rows]);

  return (
    <div className="space-y-4">
      {/* 3 Quick Insight Cards */}
      {rows.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          {topCs && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                <Shield className="h-3.5 w-3.5" /> Bäst försvar (Nollor)
              </div>
              <div className="mt-1 text-sm font-extrabold text-white">
                {topCs.team.name} — {topCs.cs} nollor
              </div>
              <div className="text-[11px] text-slate-300">
                {topCs.ga} insläppta på {topCs.played} matcher (
                {topCs.played > 0 ? formatNumber(topCs.ga / topCs.played, 2) : '0'} GA/m)
              </div>
            </div>
          )}
          {topAttack && (
            <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                <Flame className="h-3.5 w-3.5" /> Målfarligast
              </div>
              <div className="mt-1 text-sm font-extrabold text-white">
                {topAttack.team.name} — {topAttack.gf} mål
              </div>
              <div className="text-[11px] text-slate-300">
                Hemma: {topAttack.homeGf} mål • Borta: {topAttack.awayGf} mål
              </div>
            </div>
          )}
          {leakiest && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1">
                <Target className="h-3.5 w-3.5" /> Bäst motstånd för kapten
              </div>
              <div className="mt-1 text-sm font-extrabold text-white">
                {leakiest.team.name} — {leakiest.ga} insläppta
              </div>
              <div className="text-[11px] text-slate-300">
                Släpper in {leakiest.played > 0 ? formatNumber(leakiest.ga / leakiest.played, 2) : '0'} mål/match (Borta: {leakiest.awayGa})
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sortable Club Stats Table */}
      <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] overflow-hidden">
        <div className="border-b border-[#1b325c] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Building2 className="h-4 w-4 text-amber-400" />
            <span>Lagstatistik ({rows.length} lag)</span>
          </div>
          <div className="flex flex-wrap gap-1 text-[11px]">
            {(
              [
                ['cs', 'Flest nollor'],
                ['gf', 'Flest mål'],
                ['ga', 'Flest insläppta'],
                ['pts', 'Tabell'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSortBy(id)}
                className={`rounded-lg px-2.5 py-1 font-bold transition-colors ${
                  sortBy === id
                    ? 'bg-amber-400 text-slate-950'
                    : 'border border-[#244075] bg-[#060f21] text-slate-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div
          className="overflow-x-auto"
          style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x pan-y' }}
        >
          <table className="w-full text-xs text-left border-collapse tabular-nums">
            <thead>
              <tr className="border-b border-[#1b325c] bg-[#0a1730] text-[10px] uppercase tracking-wider text-blue-200/70">
                <th className="sticky left-0 z-10 bg-[#0a1730] px-3 py-2.5">Lag</th>
                <th className="px-2 py-2.5 text-right">M</th>
                <th className="px-2 py-2.5 text-right">P</th>
                <th className="px-2 py-2.5 text-right text-emerald-300">Nollor</th>
                <th className="px-2 py-2.5 text-right text-amber-300">GM</th>
                <th className="px-2 py-2.5 text-right text-rose-300">IM</th>
                <th className="px-2 py-2.5 text-right">GM (H/B)</th>
                <th className="px-3 py-2.5 text-right">IM (H/B)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1b325c]/60">
              {rows.map((r) => (
                <tr key={r.team.id} className="hover:bg-[#152d59]">
                  <td className="sticky left-0 z-10 bg-[#0e1f40] px-3 py-2 font-bold text-white whitespace-nowrap">
                    <span className="sm:hidden">{r.team.shortName}</span>
                    <span className="hidden sm:inline">{r.team.name}</span>
                  </td>
                  <td className="px-2 py-2 text-right text-slate-400">{r.played}</td>
                  <td className="px-2 py-2 text-right font-bold text-white">{r.pts}</td>
                  <td className="px-2 py-2 text-right font-extrabold text-emerald-300">{r.cs}</td>
                  <td className="px-2 py-2 text-right font-bold text-amber-300">{r.gf}</td>
                  <td className="px-2 py-2 text-right font-bold text-rose-300">{r.ga}</td>
                  <td className="px-2 py-2 text-right text-slate-300">
                    {r.homeGf}/{r.awayGf}
                  </td>
                  <td className="px-3 py-2 text-right text-slate-300">
                    {r.homeGa}/{r.awayGa}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function ChipCalendarPanel({
  teams,
  fixtures,
  allEvents,
}: {
  teams: Team[];
  fixtures: Fixture[];
  allEvents: number[];
}) {
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const chipRecommendations = useMemo(() => {
    const activeTeams = new Set<number>();
    for (const f of fixtures) {
      activeTeams.add(f.teamH);
      activeTeams.add(f.teamA);
    }

    const perEvent = allEvents.map((ev) => {
      const evFix = fixtures.filter((f) => f.event === ev);
      const countByTeam = new Map<number, number>();
      let easyHomeDef = 0; // FDR <= 2 at home
      let captainTargets = 0; // FDR 1 or strong home vs weak away
      const easyTeams: string[] = [];

      for (const f of evFix) {
        countByTeam.set(f.teamH, (countByTeam.get(f.teamH) ?? 0) + 1);
        countByTeam.set(f.teamA, (countByTeam.get(f.teamA) ?? 0) + 1);
        if (f.teamHDifficulty <= 2) {
          easyHomeDef++;
          const tm = teamById.get(f.teamH);
          if (tm) easyTeams.push(tm.shortName);
        }
        if (f.teamHDifficulty === 1) captainTargets += 2;
        else if (f.teamHDifficulty === 2) captainTargets += 1;
        if (f.teamADifficulty === 1) captainTargets += 1.5;
      }

      const dgwTeams = [...countByTeam.entries()].filter(([, c]) => c >= 2).map(([id]) => teamById.get(id)?.shortName ?? '');
      const bgwCount = [...activeTeams].filter((id) => !countByTeam.has(id)).length;

      return {
        event: ev,
        dgwCount: dgwTeams.length,
        dgwTeams,
        bgwCount,
        easyHomeDef,
        captainTargets: captainTargets + dgwTeams.length * 4,
        easyTeams: easyTeams.slice(0, 5),
      };
    });

    const parkBus = [...perEvent]
      .sort((a, b) => b.easyHomeDef + b.dgwCount * 2 - (a.easyHomeDef + a.dgwCount * 2))
      .slice(0, 4);
    const doubleCap = [...perEvent].sort((a, b) => b.captainTargets - a.captainTargets).slice(0, 4);
    const loanTeam = [...perEvent]
      .sort((a, b) => b.dgwCount * 3 + b.bgwCount * 2 + b.easyHomeDef - (a.dgwCount * 3 + a.bgwCount * 2 + a.easyHomeDef))
      .slice(0, 4);

    // Wildcard (Frikort): find events where the next 5-GW average FDR swings sharply for many teams
    const wildcardWindows = allEvents
      .filter((ev) => ev >= 5 && ev <= Math.max(6, allEvents[allEvents.length - 1] - 4))
      .map((ev) => {
        const next5 = fixtures.filter((f) => f.event !== null && f.event >= ev && f.event < ev + 5);
        const easyMatches = next5.filter((f) => f.teamHDifficulty <= 2 || f.teamADifficulty <= 2).length;
        return { event: ev, score: easyMatches };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    return { parkBus, doubleCap, loanTeam, wildcardWindows };
  }, [fixtures, allEvents, teamById]);

  const cards = [
    {
      title: 'Parkera bussen',
      subtitle: 'Flest lätta hemmamatcher för nollor & def. bonus',
      accent: 'border-sky-400/35 bg-sky-500/10 text-sky-300',
      rows: chipRecommendations.parkBus.map((r) => ({
        event: r.event,
        metric: `${r.easyHomeDef} lätta H`,
        detail: r.easyTeams.length > 0 ? r.easyTeams.join(', ') : 'Balanserad omgång',
      })),
    },
    {
      title: 'Dubbla kaptener',
      subtitle: 'Flest starka kaptensmatcher & eventuella DGW',
      accent: 'border-amber-400/35 bg-amber-500/10 text-amber-300',
      rows: chipRecommendations.doubleCap.map((r) => ({
        event: r.event,
        metric: r.dgwCount > 0 ? `${r.dgwCount} DGW` : `Betyg ${formatNumber(r.captainTargets, 0)}`,
        detail: r.dgwTeams.length > 0 ? `DGW: ${r.dgwTeams.join(', ')}` : r.easyTeams.join(', '),
      })),
    },
    {
      title: 'Lånelaget',
      subtitle: 'Bäst vid dubbel-/blankomgångar eller stora schema-svängningar',
      accent: 'border-emerald-400/35 bg-emerald-500/10 text-emerald-300',
      rows: chipRecommendations.loanTeam.map((r) => ({
        event: r.event,
        metric: r.dgwCount > 0 || r.bgwCount > 0 ? `${r.dgwCount} DGW / ${r.bgwCount} BGW` : `${r.easyHomeDef} lätta H`,
        detail: r.dgwTeams.length > 0 ? `DGW: ${r.dgwTeams.join(', ')}` : r.easyTeams.join(', '),
      })),
    },
    {
      title: 'Frikort (5-omg-fönster)',
      subtitle: 'Omgångar där många lag kliver in i en stark 5-matchersperiod',
      accent: 'border-purple-400/35 bg-purple-500/10 text-purple-300',
      rows: chipRecommendations.wildcardWindows.map((r) => ({
        event: r.event,
        metric: `Omg ${r.event}–${r.event + 4}`,
        detail: `${r.score} gröna matcher (FDR ≤ 2) kommande 5 omg`,
      })),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-4">
        <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-amber-400" />
          Chip-kalender – Bästa fönstren över hela säsongen
        </h3>
        <p className="text-xs text-slate-400 mt-0.5">
          Analyserar samtliga {allEvents.length} omgångar i spelschemat och pekar ut de starkaste
          omgångarna för varje chip.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {cards.map((card) => (
          <section
            key={card.title}
            className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-3.5 space-y-2.5"
          >
            <div>
              <div className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-xs font-extrabold ${card.accent}`}>
                <Award className="h-3.5 w-3.5" />
                {card.title}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">{card.subtitle}</p>
            </div>
            <div className="space-y-1.5">
              {card.rows.map((r, idx) => (
                <div
                  key={`${card.title}-${r.event}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#1b325c] bg-[#060f21]/80 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-extrabold text-white">
                      {idx === 0 ? '★ ' : ''}Omgång {r.event}
                    </span>
                    <div className="text-[10px] text-slate-400 truncate">{r.detail}</div>
                  </div>
                  <span className="shrink-0 rounded-lg bg-[#0e1f40] border border-[#244075] px-2 py-0.5 text-[11px] font-bold text-amber-300 tabular-nums">
                    {r.metric}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
