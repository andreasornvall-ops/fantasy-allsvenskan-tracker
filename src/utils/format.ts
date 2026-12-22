import type { Fixture, PositionId, Team, TeamFixtureCell } from '../types';

export const POSITION_SHORT: Record<PositionId, string> = {
  1: 'MV',
  2: 'FÖR',
  3: 'MIT',
  4: 'ANF',
};

export const POSITION_FULL: Record<PositionId, string> = {
  1: 'Målvakt',
  2: 'Försvarare',
  3: 'Mittfältare',
  4: 'Anfallare',
};

export const POSITION_BADGE_CLASS: Record<PositionId, string> = {
  1: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  2: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  3: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  4: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

export function formatPrice(nowCost: number): string {
  return `${(nowCost / 10).toFixed(1).replace('.', ',')} Mkr`;
}

export function formatPriceShort(nowCost: number): string {
  return (nowCost / 10).toFixed(1).replace('.', ',');
}

export function formatCostChange(delta: number): string {
  const sign = delta > 0 ? '+' : '';
  return `${sign}${(delta / 10).toFixed(1).replace('.', ',')}`;
}

/**
 * Fantasy Allsvenskan 50% resale clause (vidareförsäljningsklausul):
 * You keep 50% of profit rounded down to nearest 0.1 Mkr (+0.2 rise => +0.1 profit).
 * If current price <= purchase price, you sell at current price.
 */
export function calculateSellPrice(
  purchaseCost: number,
  nowCost: number,
): {
  sellCost: number;
  profit: number;
  priceDiff: number;
  risesForNextProfit: number | null;
  protectedFromDrop: boolean;
} {
  const priceDiff = nowCost - purchaseCost;
  if (priceDiff <= 0) {
    return {
      sellCost: nowCost,
      profit: priceDiff,
      priceDiff,
      risesForNextProfit: null,
      protectedFromDrop: false,
    };
  }
  const profit = Math.floor(priceDiff / 2);
  const sellCost = purchaseCost + profit;
  const isOddGain = priceDiff % 2 === 1;
  return {
    sellCost,
    profit,
    priceDiff,
    risesForNextProfit: isOddGain ? 1 : 2,
    protectedFromDrop: isOddGain,
  };
}

export function formatNumber(n: number, decimals = 0): string {
  return n.toLocaleString('sv-SE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatSignedInt(n: number): string {
  const sign = n > 0 ? '+' : '';
  return `${sign}${n.toLocaleString('sv-SE')}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Okänt datum';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('sv-SE', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateShort(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('sv-SE', {
    day: 'numeric',
    month: 'short',
  });
}

export function getDifficultyBadgeClass(difficulty: number): string {
  switch (difficulty) {
    case 1:
      return 'bg-emerald-600 text-white border-emerald-400/50';
    case 2:
      return 'bg-emerald-500/25 text-emerald-200 border-emerald-500/40';
    case 3:
      return 'bg-slate-600/40 text-slate-100 border-slate-500/50';
    case 4:
      return 'bg-orange-500/25 text-orange-200 border-orange-500/40';
    case 5:
      return 'bg-rose-600 text-white border-rose-400/50';
    default:
      return 'bg-slate-700/50 text-slate-300 border-slate-600';
  }
}

export function getDifficultyLabel(difficulty: number): string {
  switch (difficulty) {
    case 1:
      return 'Mycket lätt';
    case 2:
      return 'Lätt';
    case 3:
      return 'Medel';
    case 4:
      return 'Svår';
    case 5:
      return 'Mycket svår';
    default:
      return 'Okänd';
  }
}

export function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildSeasonFixturesMatrix(
  teams: Team[],
  fixtures: Fixture[],
  nextEvent: number | null,
): {
  allEvents: number[];
  firstUnfinishedEvent: number | null;
  allFinished: boolean;
  byTeam: Map<number, TeamFixtureCell[]>;
} {
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const withEvent = fixtures.filter((f) => f.event !== null);
  const allEvents = Array.from(new Set(withEvent.map((f) => f.event as number))).sort(
    (a, b) => a - b,
  );

  const unfinished = withEvent.filter((f) => !f.finished);
  const allFinished = unfinished.length === 0 && withEvent.length > 0;
  const firstUnfinishedEvent =
    nextEvent !== null && allEvents.includes(nextEvent)
      ? nextEvent
      : unfinished.length > 0
        ? Math.min(...unfinished.map((f) => f.event as number))
        : null;

  const byTeam = new Map<number, TeamFixtureCell[]>();
  for (const team of teams) {
    byTeam.set(team.id, []);
  }

  for (const fix of withEvent) {
    const ev = fix.event as number;
    const homeTeam = teamById.get(fix.teamH);
    const awayTeam = teamById.get(fix.teamA);

    if (homeTeam && awayTeam) {
      byTeam.get(fix.teamH)?.push({
        fixtureId: fix.id,
        event: ev,
        opponentId: awayTeam.id,
        opponentShort: awayTeam.shortName,
        opponentName: awayTeam.name,
        isHome: true,
        difficulty: fix.teamHDifficulty,
        difficultyForm: fix.teamHDifficultyForm ?? fix.teamHDifficulty,
        difficultySeason: fix.teamHDifficultySeason ?? fix.teamHDifficulty,
        kickoffTime: fix.kickoffTime,
        finished: fix.finished,
        goalsFor: fix.teamHScore,
        goalsAgainst: fix.teamAScore,
      });
      byTeam.get(fix.teamA)?.push({
        fixtureId: fix.id,
        event: ev,
        opponentId: homeTeam.id,
        opponentShort: homeTeam.shortName,
        opponentName: homeTeam.name,
        isHome: false,
        difficulty: fix.teamADifficulty,
        difficultyForm: fix.teamADifficultyForm ?? fix.teamADifficulty,
        difficultySeason: fix.teamADifficultySeason ?? fix.teamADifficulty,
        kickoffTime: fix.kickoffTime,
        finished: fix.finished,
        goalsFor: fix.teamAScore,
        goalsAgainst: fix.teamHScore,
      });
    }
  }

  for (const [, list] of byTeam) {
    list.sort((a, b) => a.event - b.event);
  }

  return { allEvents, firstUnfinishedEvent, allFinished, byTeam };
}

export function buildUpcomingFixturesByTeam(
  teams: Team[],
  fixtures: Fixture[],
  startEvent: number | null,
  count = 5,
): { events: number[]; byTeam: Map<number, TeamFixtureCell[]>; showingPastFixtures: boolean } {
  const { allEvents, firstUnfinishedEvent, allFinished, byTeam } = buildSeasonFixturesMatrix(
    teams,
    fixtures,
    startEvent,
  );

  let selectedEvents: number[];
  if (allFinished) {
    selectedEvents = allEvents.slice(-count);
  } else {
    const start = firstUnfinishedEvent ?? allEvents[0] ?? 1;
    selectedEvents = allEvents.filter((e) => e >= start).slice(0, count);
  }

  const eventSet = new Set(selectedEvents);
  const filteredByTeam = new Map<number, TeamFixtureCell[]>();
  for (const [teamId, list] of byTeam) {
    filteredByTeam.set(
      teamId,
      list.filter((c) => eventSet.has(c.event)),
    );
  }

  return {
    events: selectedEvents,
    byTeam: filteredByTeam,
    showingPastFixtures: allFinished,
  };
}
