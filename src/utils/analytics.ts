import type { Fixture, GameweekEvent, Player, PositionId, Team, TeamFixtureCell } from '../types';
import { buildSeasonFixturesMatrix } from './format';

/** Multiplier applied to a player's base expectation per fixture difficulty. */
export const FDR_FACTOR: Record<number, number> = {
  1: 1.3,
  2: 1.12,
  3: 1.0,
  4: 0.84,
  5: 0.7,
};

export interface FixtureIndex {
  allEvents: number[];
  /** teamId -> event -> fixtures (0 = blank, 2 = double) */
  byTeamEvent: Map<number, Map<number, TeamFixtureCell[]>>;
  byTeam: Map<number, TeamFixtureCell[]>;
}

export function buildFixtureIndex(
  teams: Team[],
  fixtures: Fixture[],
  nextEvent: number | null,
): FixtureIndex {
  const { allEvents, byTeam } = buildSeasonFixturesMatrix(teams, fixtures, nextEvent);
  const byTeamEvent = new Map<number, Map<number, TeamFixtureCell[]>>();
  for (const [teamId, list] of byTeam) {
    const m = new Map<number, TeamFixtureCell[]>();
    for (const cell of list) {
      const arr = m.get(cell.event) ?? [];
      arr.push(cell);
      m.set(cell.event, arr);
    }
    byTeamEvent.set(teamId, m);
  }
  return { allEvents, byTeamEvent, byTeam };
}

/** Upcoming gameweeks starting at nextEvent (empty if season finished). */
export function getUpcomingEvents(
  index: FixtureIndex,
  events: GameweekEvent[],
  nextEvent: number | null,
  count: number,
): number[] {
  if (nextEvent === null) return [];
  const fromIndex = index.allEvents.filter((e) => e >= nextEvent);
  const fromEvents = events.filter((e) => e.id >= nextEvent && !e.finished).map((e) => e.id);
  const merged = Array.from(new Set([...fromIndex, ...fromEvents])).sort((a, b) => a - b);
  return merged.slice(0, count);
}

/** Availability probability (0–1) based on status flag & chance of playing. */
export function availability(p: Player): number {
  if (p.chanceOfPlayingNextRound !== null && p.chanceOfPlayingNextRound !== undefined) {
    return Math.max(0, Math.min(1, p.chanceOfPlayingNextRound / 100));
  }
  if (p.status === 'a') return 1;
  if (p.status === 'd') return 0.5;
  return 0;
}

/** Base expected points per match before fixture adjustment. */
export function basePerMatch(p: Player): number {
  const ppg = p.pointsPerGame || 0;
  const form = p.form || 0;
  // Starters-only realism: dampen players with very few minutes
  const minutesFactor = p.minutes >= 450 ? 1 : 0.55 + (p.minutes / 450) * 0.45;
  return (form * 0.55 + ppg * 0.45) * minutesFactor;
}

/** Expected points for one gameweek (handles blank = 0 and double = 2 matches). */
export function expectedPointsForEvent(p: Player, index: FixtureIndex, event: number): number {
  const cells = index.byTeamEvent.get(p.teamId)?.get(event) ?? [];
  if (cells.length === 0) return 0;
  const base = basePerMatch(p) * availability(p);
  return cells.reduce(
    (sum, c) => sum + base * (FDR_FACTOR[c.difficulty] ?? 1) * (c.isHome ? 1.05 : 0.95),
    0,
  );
}

export function expectedPointsOverEvents(p: Player, index: FixtureIndex, evs: number[]): number {
  return evs.reduce((s, ev) => s + expectedPointsForEvent(p, index, ev), 0);
}

/**
 * Pick the best valid XI (1 GK, ≥3 DEF, ≥2 MID, ≥1 FWD, 11 total) by a scoring fn.
 * Returns the selected ids and summed score.
 */
export function pickBestXI(
  players: Player[],
  score: (p: Player) => number,
): { ids: Set<number>; total: number; captainId: number | null } {
  const byPos = (pos: PositionId) =>
    players.filter((p) => p.position === pos).sort((a, b) => score(b) - score(a));
  const gks = byPos(1);
  const defs = byPos(2);
  const mids = byPos(3);
  const fwds = byPos(4);

  const chosen: Player[] = [];
  if (gks[0]) chosen.push(gks[0]);
  chosen.push(...defs.slice(0, 3), ...mids.slice(0, 2), ...fwds.slice(0, 1));
  const rest = [...defs.slice(3, 5), ...mids.slice(2, 5), ...fwds.slice(1, 3)].sort(
    (a, b) => score(b) - score(a),
  );
  for (const p of rest) {
    if (chosen.length >= 11) break;
    chosen.push(p);
  }
  const ids = new Set(chosen.map((p) => p.id));
  const total = chosen.reduce((s, p) => s + score(p), 0);
  const captain = chosen.reduce<Player | null>(
    (best, p) => (!best || score(p) > score(best) ? p : best),
    null,
  );
  return { ids, total, captainId: captain?.id ?? null };
}

/** Average fixture difficulty over the given events (blank counts as 3.5 penalty). */
export function avgDifficulty(teamId: number, index: FixtureIndex, evs: number[]): number {
  if (evs.length === 0) return 3;
  let sum = 0;
  let n = 0;
  for (const ev of evs) {
    const cells = index.byTeamEvent.get(teamId)?.get(ev) ?? [];
    if (cells.length === 0) {
      sum += 4;
      n += 1;
    } else {
      for (const c of cells) {
        sum += c.difficulty;
        n += 1;
      }
    }
  }
  return n > 0 ? sum / n : 3;
}

export const CHIP_LABELS_SV: Record<string, string> = {
  wildcard: 'Frikort',
  pdbus: 'Parkera bussen',
  uteam: 'Lånelaget',
  '2capt': 'Dubbla kaptener',
  bboost: 'Bänkboost',
  freehit: 'Fribyten',
  '3xc': 'Trippelkapten',
};
