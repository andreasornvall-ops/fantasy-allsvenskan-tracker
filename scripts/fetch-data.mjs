import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'public', 'data');
const SEASONS_DIR = path.join(DATA_DIR, 'seasons');

const LATEST_PATH = path.join(DATA_DIR, 'latest.json');
const FIXTURES_PATH = path.join(DATA_DIR, 'fixtures.json');
const PRICE_HISTORY_PATH = path.join(DATA_DIR, 'price-history.json');
const PRICE_STATE_PATH = path.join(DATA_DIR, 'price-tracker-state.json');
const MANAGER_PATH = path.join(DATA_DIR, 'manager.json');
const MANAGER_EVENTS_PATH = path.join(DATA_DIR, 'manager-events.json');
const MILESTONES_PATH = path.join(DATA_DIR, 'milestones.json');
const MOCK_FALLBACK_PATH = path.join(DATA_DIR, 'mock-fallback.json');
const SEASONS_INDEX_PATH = path.join(DATA_DIR, 'seasons.json');

const DEFAULT_MANAGER_ID = '624';

const API_BASE = 'https://fantasy.allsvenskan.se/api';
const BOOTSTRAP_URL = `${API_BASE}/bootstrap-static/`;
const FIXTURES_URL = `${API_BASE}/fixtures/`;
const FETCH_TIMEOUT_MS = 15000;

const REQUEST_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (compatible; FantasyAllsvenskanTracker/1.0; +https://github.com/andreasornvall-ops/fantasy-allsvenskan-tracker)',
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'sv-SE,sv;q=0.9,en;q=0.8',
};

function getRequestedSeasonOverride() {
  const argIdx = process.argv.indexOf('--season');
  if (argIdx !== -1 && process.argv[argIdx + 1]) {
    return process.argv[argIdx + 1].trim();
  }
  const envVal = (process.env.TARGET_SEASON || '').trim();
  return envVal || null;
}

function getManagerId() {
  const argIdx = process.argv.indexOf('--manager');
  if (argIdx !== -1 && process.argv[argIdx + 1]) {
    return process.argv[argIdx + 1].trim();
  }
  const envVal = (process.env.MANAGER_ID || '').trim();
  return envVal || DEFAULT_MANAGER_ID;
}

async function fetchJson(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      headers: REQUEST_HEADERS,
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText} från ${url}`);
    }

    const contentType = response.headers.get('content-type') || '';
    const text = await response.text();
    if (!text.trim()) {
      throw new Error(`Tomt svar från ${url}`);
    }

    if (text.trimStart().startsWith('<') && !contentType.includes('application/json')) {
      throw new Error(`API returnerade HTML istället för JSON (${url})`);
    }

    return JSON.parse(text);
  } finally {
    clearTimeout(timeout);
  }
}

async function readJsonSafe(filePath) {
  if (!existsSync(filePath)) return null;
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function toNum(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Reverse-engineered Fantasy Allsvenskan price change simulation:
 * - Rise threshold: 900 (0 rises), 1800 (1 rise), 2700 (2 rises) => (rises + 1) * 900.
 *   Status changes do NOT affect the rise threshold.
 * - Fall threshold:
 *   * If player has ALREADY risen at least once (costChangeStart > 0): fixed 900 transfers
 *     (independent of status & ownership).
 *   * Otherwise (at or below starting price): % of current owners:
 *       - status 'a' (available): 15% of owners
 *       - status 'd' (doubtful / yellow flag): 18% of owners
 *       - status 'i' | 's' | 'u' | 'n' (red flag): 30% of owners
 * - Wildcard (Frikort) & Loan Team (Lånelaget) transfers are discounted from effective net
 *   and added to the effective fall threshold.
 * - Consumed transfers are tracked in price-tracker-state.json and reset on official price change.
 */
function calculateMomentum({
  netAfterConsumed,
  transfersInEvent,
  transfersOutEvent,
  selectedByPercent,
  costChangeStart = 0,
  status = 'a',
  netTransfersPerHour = null,
  totalManagers = 58000,
  chipActivity = null,
}) {
  const net = netAfterConsumed;
  const estimatedOwners = Math.max(Math.round((selectedByPercent / 100) * totalManagers), 100);
  const netOwnerDeltaPercent = Number(((net / estimatedOwners) * 100).toFixed(1));

  if (net === 0) {
    return {
      momentumScore: 0,
      momentumDirection: 'stable',
      momentumProgress: 0,
      predictedAction: 'stable',
      predictedDelta: 0,
      predictionConfidence: 'low',
      netTransfersPerHour,
      estimatedOwners,
      netOwnerDeltaPercent: 0,
      estimatedThreshold: (Math.max(0, costChangeStart) + 1) * 900,
      netEffectiveTransfers: 0,
      estimatedTimeframe: null,
      predictionReason: 'Inga aktiva övergångar sedan senaste prisändring.',
    };
  }

  const wildcardShare =
    chipActivity && totalManagers > 0 ? chipActivity.wildcardCount / totalManagers : 0;
  const loanShare =
    chipActivity && totalManagers > 0 ? chipActivity.loanTeamCount / totalManagers : 0;
  const combinedChipShare = Math.min(0.35, wildcardShare + loanShare);
  const highChipActivity = Boolean(chipActivity?.highChipActivity);

  // Estimate non-counting Frikort & Lånelaget transfers ("nollövergångar")
  const estZeroTransfers = Math.round(Math.abs(net) * combinedChipShare);
  const estWildcardTransfers = Math.round(Math.abs(net) * Math.min(0.25, wildcardShare));
  const effectiveAbsNet = Math.max(0, Math.abs(net) - estZeroTransfers);
  const netEffectiveTransfers = net > 0 ? effectiveAbsNet : -effectiveAbsNet;

  let estimatedThreshold;
  let thresholdExplain;

  if (net > 0) {
    // Rise threshold: 0 rises => 900, 1 rise => 1800, 2 rises => 2700, etc.
    const risesSoFar = Math.max(0, costChangeStart);
    estimatedThreshold = (risesSoFar + 1) * 900;
    thresholdExplain = `tröskel ${estimatedThreshold.toLocaleString('sv-SE')} (${risesSoFar} höjn.)`;
  } else if (costChangeStart > 0) {
    // Player has already risen at least once this season => fixed 900 threshold
    const baseFall = 900;
    estimatedThreshold = baseFall + estWildcardTransfers;
    thresholdExplain = `fast tröskel 900 (stigit tidigare)`;
  } else {
    // At or below starting price => % of ownership based on status flag
    const pct =
      status === 'a' ? 0.15 : status === 'd' ? 0.18 : 0.3;
    const baseFall = Math.max(150, Math.round(estimatedOwners * pct));
    estimatedThreshold = baseFall + estWildcardTransfers;
    const pctLabel = Math.round(pct * 100);
    thresholdExplain = `-${pctLabel}% av ${estimatedOwners.toLocaleString('sv-SE')} ägare`;
  }

  const rawProgress =
    estimatedThreshold > 0 ? (effectiveAbsNet / estimatedThreshold) * 100 : 0;
  const momentumProgress = Math.min(140, Math.round(rawProgress));
  const signedProgress = net > 0 ? momentumProgress : -momentumProgress;
  const momentumScore = Math.max(-100, Math.min(100, signedProgress));
  const momentumDirection =
    momentumProgress >= 35 ? (net > 0 ? 'rise' : 'fall') : 'stable';

  let predictedAction = 'stable';
  let predictedDelta = 0;
  let predictionConfidence = 'low';
  let estimatedTimeframe = null;

  if (net > 0) {
    if (momentumProgress >= 95) {
      predictedAction = 'rise_tonight';
      predictedDelta = 1;
      predictionConfidence =
        highChipActivity ? 'medium' : momentumProgress >= 105 ? 'high' : 'medium';
      estimatedTimeframe = 'Troligen inatt';
    } else if (momentumProgress >= 60) {
      predictedAction = 'rise_soon';
      predictedDelta = 1;
      predictionConfidence = momentumProgress >= 80 && !highChipActivity ? 'medium' : 'low';
      estimatedTimeframe = '1–2 dagar';
    }
  } else {
    if (momentumProgress >= 95) {
      predictedAction = 'fall_tonight';
      predictedDelta = -1;
      // Drops are slightly harder to time than rises
      predictionConfidence =
        highChipActivity ? 'low' : momentumProgress >= 110 ? 'medium' : 'low';
      estimatedTimeframe = 'Troligen inatt';
    } else if (momentumProgress >= 60) {
      predictedAction = 'fall_soon';
      predictedDelta = -1;
      predictionConfidence = 'low';
      estimatedTimeframe = '1–2 dagar';
    }
  }

  const sign = netEffectiveTransfers > 0 ? '+' : '';
  const velTag =
    typeof netTransfersPerHour === 'number' && Math.abs(netTransfersPerHour) >= 5
      ? ` • ${netTransfersPerHour > 0 ? '+' : ''}${Math.round(netTransfersPerHour)}/tim`
      : '';
  const evInfo =
    transfersInEvent === 0 && transfersOutEvent === 0 ? '' : '';

  const predictionReason = `${sign}${netEffectiveTransfers.toLocaleString('sv-SE')} / ${estimatedThreshold.toLocaleString('sv-SE')} (${thresholdExplain})${velTag}${evInfo}`;

  return {
    momentumScore,
    momentumDirection,
    momentumProgress,
    predictedAction,
    predictedDelta,
    predictionConfidence,
    netTransfersPerHour,
    estimatedOwners,
    netOwnerDeltaPercent,
    estimatedThreshold,
    netEffectiveTransfers,
    estimatedTimeframe,
    predictionReason,
  };
}

function inferSeason(events) {
  const dated = (events || []).find((e) => e?.deadline_time);
  if (dated?.deadline_time) {
    const year = new Date(dated.deadline_time).getUTCFullYear();
    if (Number.isFinite(year) && year >= 2020) {
      return String(year);
    }
  }
  return String(new Date().getUTCFullYear());
}

function transformBootstrap(
  bootstrap,
  updatedAt,
  seasonOverride,
  previousLatest = null,
  priceTrackerState = null,
) {
  const rawEvents = Array.isArray(bootstrap?.events) ? bootstrap.events : [];
  const rawTeams = Array.isArray(bootstrap?.teams) ? bootstrap.teams : [];
  const rawElements = Array.isArray(bootstrap?.elements) ? bootstrap.elements : [];

  if (rawTeams.length === 0 || rawElements.length === 0) {
    return null;
  }

  const events = rawEvents.map((ev) => ({
    id: toNum(ev.id),
    name: String(ev.name || `Omgång ${ev.id}`),
    deadlineTime: ev.deadline_time || null,
    finished: Boolean(ev.finished),
    isCurrent: Boolean(ev.is_current),
    isNext: Boolean(ev.is_next),
  }));

  const currentEvObj =
    events.find((e) => e.isCurrent) ||
    [...events].reverse().find((e) => e.finished) ||
    events[0] ||
    null;
  const nextEvObj =
    events.find((e) => e.isNext) ||
    events.find((e) => !e.finished) ||
    null;

  const teams = rawTeams.map((t) => ({
    id: toNum(t.id),
    name: String(t.name || ''),
    shortName: String(t.short_name || t.name?.slice(0, 3).toUpperCase() || 'LAG'),
    strength: toNum(t.strength, 3),
    strengthOverallHome: toNum(t.strength_overall_home, 1100),
    strengthOverallAway: toNum(t.strength_overall_away, 1100),
  }));

  const totalManagers = toNum(bootstrap?.total_players, 58000);
  const rawCurrentEv = rawEvents.find((e) => e.id === currentEvObj?.id) || null;
  const chipPlays = Array.isArray(rawCurrentEv?.chip_plays) ? rawCurrentEv.chip_plays : [];
  const wildcardCount = toNum(
    chipPlays.find((c) => c.chip_name === 'wildcard')?.num_played,
    0,
  );
  const loanTeamCount = toNum(
    chipPlays.find((c) => c.chip_name === 'uteam' || c.chip_name === 'freehit')?.num_played,
    0,
  );
  const chipNoisePercent =
    totalManagers > 0
      ? Number((((wildcardCount + loanTeamCount) / totalManagers) * 100).toFixed(1))
      : 0;
  const highChipActivity = chipNoisePercent >= 4.0;
  const chipActivity = {
    wildcardCount,
    loanTeamCount,
    chipNoisePercent,
    highChipActivity,
  };

  const prevPlayersById = new Map();
  let hoursSincePrev = null;
  if (
    previousLatest?.meta?.source === 'live' &&
    previousLatest?.meta?.updatedAt &&
    Array.isArray(previousLatest.players)
  ) {
    const dtMs = new Date(updatedAt).getTime() - new Date(previousLatest.meta.updatedAt).getTime();
    if (dtMs > 15 * 60 * 1000 && dtMs < 72 * 60 * 60 * 1000) {
      hoursSincePrev = dtMs / (60 * 60 * 1000);
      for (const prev of previousLatest.players) {
        prevPlayersById.set(prev.id, prev);
      }
    }
  }

  const season = seasonOverride || inferSeason(rawEvents);
  const seasonTracker =
    priceTrackerState?.season === season && priceTrackerState?.byPlayerId
      ? priceTrackerState.byPlayerId
      : {};
  const nextTrackerByPlayerId = {};

  const players = rawElements.map((p) => {
    const id = toNum(p.id);
    const nowCost = toNum(p.now_cost, 50);
    const costChangeStart = toNum(p.cost_change_start, 0);
    const totalPoints = toNum(p.total_points, 0);
    const selectedByPercent = toNum(p.selected_by_percent, 0);
    const transfersInEvent = toNum(p.transfers_in_event, 0);
    const transfersOutEvent = toNum(p.transfers_out_event, 0);
    const netTransfersEvent = transfersInEvent - transfersOutEvent;
    const transfersInTotal = toNum(p.transfers_in, transfersInEvent);
    const transfersOutTotal = toNum(p.transfers_out, transfersOutEvent);
    const cumulativeNet = transfersInTotal - transfersOutTotal;
    const priceMkr = nowCost / 10;
    const valueSeason = priceMkr > 0 ? Number((totalPoints / priceMkr).toFixed(2)) : 0;
    const status = String(p.status || 'a');

    // Track "förbrukade övergångar" (consumed transfers) per player across official price changes
    const prevTrack = seasonTracker[id];
    let consumedNet;
    if (!prevTrack) {
      consumedNet = cumulativeNet - netTransfersEvent;
    } else if (prevTrack.lastCost !== nowCost) {
      // Official price change occurred — reset consumed transfers so old ones aren't double-counted
      consumedNet = cumulativeNet;
    } else {
      consumedNet = toNum(prevTrack.consumedNet, cumulativeNet - netTransfersEvent);
    }

    nextTrackerByPlayerId[id] = {
      lastCost: nowCost,
      consumedNet,
      lastCumulativeNet: cumulativeNet,
    };

    const netAfterConsumed = cumulativeNet - consumedNet;

    let netTransfersPerHour = null;
    const prevP = prevPlayersById.get(id);
    if (prevP && hoursSincePrev !== null) {
      netTransfersPerHour = Number(
        ((netTransfersEvent - toNum(prevP.netTransfersEvent, 0)) / hoursSincePrev).toFixed(1),
      );
    }

    const momentum = calculateMomentum({
      netAfterConsumed,
      transfersInEvent,
      transfersOutEvent,
      selectedByPercent,
      costChangeStart,
      status,
      netTransfersPerHour,
      totalManagers,
      chipActivity,
    });

    const minutes = toNum(p.minutes, 0);
    const goalsScored = toNum(p.goals_scored, 0);
    const assists = toNum(p.assists, 0);
    const attackingBonus = toNum(p.attacking_bonus, 0);
    const defendingBonus = toNum(p.defending_bonus, 0);
    const keyPasses = toNum(p.key_passes, 0);
    const cbi = toNum(p.clearances_blocks_interceptions, 0);
    const winningGoals = toNum(p.winning_goals, 0);
    const dreamteamCount = toNum(p.dreamteam_count, 0);
    const penaltiesSaved = toNum(p.penalties_saved, 0);
    const penaltiesMissed = toNum(p.penalties_missed, 0);
    const epNext = toNum(p.ep_next, 0);
    const priceChangeLockedUntil = p.price_change_locked_until || null;
    const per90Factor = minutes >= 90 ? 90 / minutes : 0;
    const pointsPer90 = minutes >= 90 ? Number((totalPoints * per90Factor).toFixed(2)) : 0;
    const giPer90 = minutes >= 90 ? Number(((goalsScored + assists) * per90Factor).toFixed(2)) : 0;
    const keyPassesPer90 = minutes >= 90 ? Number((keyPasses * per90Factor).toFixed(2)) : 0;
    const cbiPer90 = minutes >= 90 ? Number((cbi * per90Factor).toFixed(2)) : 0;

    return {
      id,
      webName: String(p.web_name || `${p.first_name || ''} ${p.second_name || ''}`.trim()),
      firstName: String(p.first_name || ''),
      secondName: String(p.second_name || ''),
      teamId: toNum(p.team),
      position: toNum(p.element_type, 3),
      nowCost,
      costChangeStart,
      costChangeEvent: toNum(p.cost_change_event, 0),
      form: toNum(p.form, 0),
      pointsPerGame: toNum(p.points_per_game, 0),
      totalPoints,
      eventPoints: toNum(p.event_points, 0),
      selectedByPercent,
      minutes,
      goalsScored,
      assists,
      cleanSheets: toNum(p.clean_sheets, 0),
      goalsConceded: toNum(p.goals_conceded, 0),
      saves: toNum(p.saves, 0),
      bonus: attackingBonus + defendingBonus,
      attackingBonus,
      defendingBonus,
      keyPasses,
      cbi,
      winningGoals,
      dreamteamCount,
      penaltiesSaved,
      penaltiesMissed,
      epNext,
      priceChangeLockedUntil,
      pointsPer90,
      giPer90,
      keyPassesPer90,
      cbiPer90,
      yellowCards: toNum(p.yellow_cards, 0),
      redCards: toNum(p.red_cards, 0),
      transfersInEvent,
      transfersOutEvent,
      netTransfersEvent,
      status,
      chanceOfPlayingNextRound:
        p.chance_of_playing_next_round === null || p.chance_of_playing_next_round === undefined
          ? null
          : toNum(p.chance_of_playing_next_round, 100),
      news: String(p.news || ''),
      valueSeason,
      ...momentum,
    };
  });

  return {
    latest: {
      meta: {
        updatedAt,
        source: 'live',
        status: 'ok',
        statusMessage: `Live-data hämtad från Fantasy Allsvenskan (${players.length} spelare, säsong ${season}).`,
        season,
        currentEvent: currentEvObj?.id ?? null,
        nextEvent: nextEvObj?.id ?? null,
        totalPlayers: players.length,
        totalManagers,
        chipActivity,
      },
      events,
      teams,
      players,
    },
    nextPriceState: {
      season,
      updatedAt,
      byPlayerId: nextTrackerByPlayerId,
    },
  };
}

async function loadHistoricalTeamRatings(currentSeason) {
  // Look for the most recent archived season BEFORE currentSeason to provide
  // a historical baseline (vital in early rounds of a new season like 2027 GW1-8).
  const index = await readJsonSafe(SEASONS_INDEX_PATH);
  if (!index || !Array.isArray(index.seasons)) return new Map();

  const prevLive = index.seasons.find(
    (s) => s.source === 'live' && s.id && s.id !== currentSeason,
  );
  if (!prevLive) return new Map();

  const prevLatest = await readJsonSafe(path.join(SEASONS_DIR, prevLive.id, 'latest.json'));
  const prevFixtures = await readJsonSafe(path.join(SEASONS_DIR, prevLive.id, 'fixtures.json'));
  if (!prevLatest?.teams || !prevFixtures?.fixtures) return new Map();

  const stats = new Map(prevLatest.teams.map((t) => [t.id, { pts: 0, played: 0, gd: 0 }]));
  for (const f of prevFixtures.fixtures) {
    if (!f.finished || f.teamHScore === null || f.teamAScore === null) continue;
    const h = stats.get(f.teamH);
    const a = stats.get(f.teamA);
    if (!h || !a) continue;
    h.played++;
    a.played++;
    h.gd += f.teamHScore - f.teamAScore;
    a.gd += f.teamAScore - f.teamHScore;
    if (f.teamHScore > f.teamAScore) h.pts += 3;
    else if (f.teamAScore > f.teamHScore) a.pts += 3;
    else {
      h.pts += 1;
      a.pts += 1;
    }
  }

  const byShortName = new Map();
  for (const t of prevLatest.teams) {
    const s = stats.get(t.id);
    if (!s || s.played === 0) continue;
    const ppg = s.pts / s.played;
    const gdPerGame = s.gd / s.played;
    byShortName.set(String(t.shortName).toUpperCase(), ppg + gdPerGame * 0.25);
  }
  return byShortName;
}

function rankToTier(valuesByTeamId) {
  const ranked = Array.from(valuesByTeamId.entries()).sort((a, b) => b[1] - a[1]);
  const n = Math.max(ranked.length, 1);
  const tierMap = new Map();
  ranked.forEach(([teamId], idx) => {
    const pct = idx / n;
    // Top ~15% => 5, next ~25% => 4, middle ~32% => 3, bottom ~28% => 2
    const tier = pct < 0.15 ? 5 : pct < 0.4 ? 4 : pct < 0.72 ? 3 : 2;
    tierMap.set(teamId, tier);
  });
  return tierMap;
}

function tierToFixtureDifficulty(oppTier, isHome) {
  if (isHome) {
    if (oppTier >= 5) return 4;
    if (oppTier === 4) return 3;
    if (oppTier === 3) return 2;
    return 1;
  }
  if (oppTier >= 5) return 5;
  if (oppTier === 4) return 4;
  if (oppTier === 3) return 3;
  return 2;
}

function computeDerivedDifficulties(fixtures, teams, historicalRatings = new Map()) {
  const activeIds = new Set();
  for (const f of fixtures) {
    activeIds.add(f.teamH);
    activeIds.add(f.teamA);
  }
  const activeTeams = teams.filter((t) => activeIds.size === 0 || activeIds.has(t.id));

  // Track overall, home/away splits, and per-match chronological log for last-5 form
  const teamStats = new Map(
    activeTeams.map((t) => [
      t.id,
      {
        pts: 0,
        played: 0,
        gd: 0,
        homePts: 0,
        homePlayed: 0,
        homeGd: 0,
        awayPts: 0,
        awayPlayed: 0,
        awayGd: 0,
        matches: [],
      },
    ]),
  );

  const sortedFinished = fixtures
    .filter((f) => f.finished && f.teamHScore !== null && f.teamAScore !== null)
    .sort((a, b) => (a.event ?? 0) - (b.event ?? 0) || a.id - b.id);

  for (const f of sortedFinished) {
    const h = teamStats.get(f.teamH);
    const a = teamStats.get(f.teamA);
    if (!h || !a) continue;

    const hGd = f.teamHScore - f.teamAScore;
    const aGd = -hGd;
    const hPts = hGd > 0 ? 3 : hGd === 0 ? 1 : 0;
    const aPts = aGd > 0 ? 3 : aGd === 0 ? 1 : 0;
    const hRes = hGd > 0 ? 'V' : hGd === 0 ? 'O' : 'F';
    const aRes = aGd > 0 ? 'V' : aGd === 0 ? 'O' : 'F';

    h.played++;
    h.pts += hPts;
    h.gd += hGd;
    h.homePlayed++;
    h.homePts += hPts;
    h.homeGd += hGd;
    h.matches.push({ pts: hPts, gd: hGd, res: hRes });

    a.played++;
    a.pts += aPts;
    a.gd += aGd;
    a.awayPlayed++;
    a.awayPts += aPts;
    a.awayGd += aGd;
    a.matches.push({ pts: aPts, gd: aGd, res: aRes });
  }

  const combinedHomeStrength = new Map();
  const combinedAwayStrength = new Map();
  const seasonHomeStrength = new Map();
  const seasonAwayStrength = new Map();
  const formStrength = new Map();

  for (const t of activeTeams) {
    const s = teamStats.get(t.id);
    const histRating =
      historicalRatings.get(String(t.shortName).toUpperCase()) ??
      (t.strength > 0 ? 0.65 + t.strength * 0.28 : 1.05); // Promoted teams start slightly below league average

    const seasonPpg = s && s.played > 0 ? s.pts / s.played : histRating;
    const seasonGdPg = s && s.played > 0 ? s.gd / s.played : 0;
    const seasonOverall = seasonPpg + seasonGdPg * 0.25;

    // Home/Away venue splits blended with overall rating
    const homeSplit =
      s && s.homePlayed >= 2 ? s.homePts / s.homePlayed + (s.homeGd / s.homePlayed) * 0.25 : seasonOverall;
    const awaySplit =
      s && s.awayPlayed >= 2 ? s.awayPts / s.awayPlayed + (s.awayGd / s.awayPlayed) * 0.25 : seasonOverall;

    const last5 = s ? s.matches.slice(-5) : [];
    const formPpg =
      last5.length > 0 ? last5.reduce((sum, m) => sum + m.pts, 0) / last5.length : seasonOverall;
    const formGdPg =
      last5.length > 0 ? last5.reduce((sum, m) => sum + m.gd, 0) / last5.length : 0;
    const formVal = formPpg + formGdPg * 0.25;

    // Adaptive weights by matches played:
    // GW 0: 100% historical | GW 5: ~50% hist / 30% season / 20% form | GW 10+: 15% hist / 45% season / 40% form
    const played = s ? s.played : 0;
    const histWeight = Math.max(0.15, 1 - played / 10);
    const remaining = 1 - histWeight;
    const seasonWeight = remaining * 0.55;
    const formWeight = remaining * 0.45;

    const seasonHome = seasonOverall * 0.65 + homeSplit * 0.35;
    const seasonAway = seasonOverall * 0.65 + awaySplit * 0.35;

    const combinedHome =
      histRating * histWeight + seasonHome * seasonWeight + formVal * formWeight;
    const combinedAway =
      histRating * histWeight + seasonAway * seasonWeight + formVal * formWeight;

    combinedHomeStrength.set(t.id, combinedHome);
    combinedAwayStrength.set(t.id, combinedAway);
    seasonHomeStrength.set(t.id, played > 0 ? seasonHome : histRating);
    seasonAwayStrength.set(t.id, played > 0 ? seasonAway : histRating);
    formStrength.set(t.id, last5.length > 0 ? formVal : histRating);

    // Enrich team object with recent form & season PPG for UI display
    t.recentForm = last5.map((m) => m.res);
    t.formScore = Number(formPpg.toFixed(2));
    t.seasonPpg = Number((s && s.played > 0 ? s.pts / s.played : 0).toFixed(2));
  }

  const combinedHomeTier = rankToTier(combinedHomeStrength);
  const combinedAwayTier = rankToTier(combinedAwayStrength);
  const seasonHomeTier = rankToTier(seasonHomeStrength);
  const seasonAwayTier = rankToTier(seasonAwayStrength);
  const formTier = rankToTier(formStrength);

  return fixtures.map((f) => {
    // When teamH plays at home, difficulty depends on teamA's AWAY tier;
    // when teamA plays away, difficulty depends on teamH's HOME tier.
    const teamHDifficulty = tierToFixtureDifficulty(combinedAwayTier.get(f.teamA) ?? 3, true);
    const teamADifficulty = tierToFixtureDifficulty(combinedHomeTier.get(f.teamH) ?? 3, false);

    const teamHDifficultySeason = tierToFixtureDifficulty(seasonAwayTier.get(f.teamA) ?? 3, true);
    const teamADifficultySeason = tierToFixtureDifficulty(seasonHomeTier.get(f.teamH) ?? 3, false);

    const teamHDifficultyForm = tierToFixtureDifficulty(formTier.get(f.teamA) ?? 3, true);
    const teamADifficultyForm = tierToFixtureDifficulty(formTier.get(f.teamH) ?? 3, false);

    return {
      ...f,
      teamHDifficulty,
      teamADifficulty,
      teamHDifficultySeason,
      teamADifficultySeason,
      teamHDifficultyForm,
      teamADifficultyForm,
    };
  });
}

function transformFixtures(rawFixtures, teams, updatedAt, historicalRatings = new Map()) {
  const list = Array.isArray(rawFixtures) ? rawFixtures : [];
  const baseFixtures = list
    .filter((f) => f && f.team_h && f.team_a)
    .map((f) => ({
      id: toNum(f.id),
      event: f.event === null || f.event === undefined ? null : toNum(f.event),
      kickoffTime: f.kickoff_time || null,
      teamH: toNum(f.team_h),
      teamA: toNum(f.team_a),
      teamHDifficulty: toNum(f.team_h_difficulty, 3),
      teamADifficulty: toNum(f.team_a_difficulty, 3),
      finished: Boolean(f.finished),
      teamHScore:
        f.team_h_score === null || f.team_h_score === undefined
          ? null
          : toNum(f.team_h_score),
      teamAScore:
        f.team_a_score === null || f.team_a_score === undefined
          ? null
          : toNum(f.team_a_score),
    }));

  const fixtures = computeDerivedDifficulties(baseFixtures, teams, historicalRatings);

  return {
    updatedAt,
    source: 'live',
    fixtures,
  };
}

function diffPriceChanges(previousLatest, nextLatest, updatedAt) {
  if (
    !previousLatest ||
    previousLatest?.meta?.source !== 'live' ||
    previousLatest?.meta?.season !== nextLatest?.meta?.season ||
    !Array.isArray(previousLatest.players)
  ) {
    return [];
  }

  const prevById = new Map(previousLatest.players.map((p) => [p.id, p]));
  const teamById = new Map(nextLatest.teams.map((t) => [t.id, t]));
  const date = updatedAt.slice(0, 10);
  const changes = [];

  for (const player of nextLatest.players) {
    const prev = prevById.get(player.id);
    if (!prev) continue;
    if (prev.nowCost !== player.nowCost) {
      const team = teamById.get(player.teamId);
      changes.push({
        id: `${updatedAt}-${player.id}`,
        timestamp: updatedAt,
        date,
        playerId: player.id,
        webName: player.webName,
        teamId: player.teamId,
        teamShortName: team?.shortName || 'LAG',
        position: player.position,
        oldCost: prev.nowCost,
        newCost: player.nowCost,
        change: player.nowCost - prev.nowCost,
        event: nextLatest.meta.currentEvent,
      });
    }
  }

  return changes;
}

function mapRawPicksWithLiveStats(rawPicks, liveByPlayerId) {
  if (!Array.isArray(rawPicks)) return [];
  return rawPicks.map((p) => {
    const playerId = toNum(p.element);
    const multiplier = toNum(p.multiplier, 1);
    const st = liveByPlayerId.get(playerId);
    const rawPts = st ? toNum(st.total_points, 0) : 0;
    return {
      playerId,
      slot: toNum(p.position),
      multiplier,
      isCaptain: Boolean(p.is_captain),
      isViceCaptain: Boolean(p.is_vice_captain),
      role: toNum(p.position) <= 11 ? 'starter' : 'bench',
      ...(st
        ? {
            eventStats: {
              minutes: toNum(st.minutes, 0),
              goalsScored: toNum(st.goals_scored, 0),
              assists: toNum(st.assists, 0),
              cleanSheets: toNum(st.clean_sheets, 0),
              goalsConceded: toNum(st.goals_conceded, 0),
              saves: toNum(st.saves, 0),
              attackingBonus: toNum(st.attacking_bonus, 0),
              defendingBonus: toNum(st.defending_bonus, 0),
              yellowCards: toNum(st.yellow_cards, 0),
              redCards: toNum(st.red_cards, 0),
              penaltiesSaved: toNum(st.penalties_saved, 0),
              penaltiesMissed: toNum(st.penalties_missed, 0),
              ownGoals: toNum(st.own_goals, 0),
              totalPoints: rawPts,
              appliedPoints: rawPts * (multiplier > 0 ? multiplier : 1),
              played: Boolean(st.played || toNum(st.minutes, 0) > 0),
            },
          }
        : {}),
    };
  });
}

function mapAutomaticSubs(rawSubs) {
  if (!Array.isArray(rawSubs)) return [];
  return rawSubs
    .filter((s) => s && s.element_in && s.element_out)
    .map((s) => ({
      elementIn: toNum(s.element_in),
      elementOut: toNum(s.element_out),
    }));
}

async function fetchManagerEventsArchive(managerId, seasonId, managerData, eventsList, updatedAt) {
  if (!managerData || !managerId || managerId === 'none') return null;

  const seasonEventsPath = path.join(SEASONS_DIR, seasonId, 'manager-events.json');
  const existing =
    (await readJsonSafe(seasonEventsPath)) ||
    (await readJsonSafe(MANAGER_EVENTS_PATH));

  const finishedEventIds = new Set(
    (Array.isArray(eventsList) ? eventsList : []).filter((e) => e.finished).map((e) => toNum(e.id)),
  );

  const eventsByKey = {};
  if (
    existing &&
    toNum(existing.managerId) === toNum(managerData.id) &&
    String(existing.season) === String(seasonId) &&
    existing.events &&
    typeof existing.events === 'object'
  ) {
    for (const [k, snap] of Object.entries(existing.events)) {
      if (snap && Array.isArray(snap.picks) && snap.picks.length > 0) {
        eventsByKey[String(k)] = snap;
      }
    }
  }

  const historyByEvent = new Map((managerData.history || []).map((h) => [toNum(h.event), h]));
  const allEventNums = Array.from(
    new Set([
      ...(managerData.history || []).map((h) => toNum(h.event)).filter((e) => e > 0),
      ...(managerData.currentEvent ? [toNum(managerData.currentEvent)] : []),
    ]),
  ).sort((a, b) => a - b);

  // Always refresh the currentEvent snapshot from already-fetched managerData
  if (managerData.currentEvent && Array.isArray(managerData.picks) && managerData.picks.length > 0) {
    const curEv = toNum(managerData.currentEvent);
    const h = historyByEvent.get(curEv);
    eventsByKey[String(curEv)] = {
      event: curEv,
      points: h?.points ?? managerData.eventPoints,
      totalPoints: h?.totalPoints ?? managerData.overallPoints,
      eventRank: h?.eventRank ?? null,
      overallRank: h?.overallRank ?? managerData.overallRank ?? null,
      pointsOnBench: h?.pointsOnBench ?? managerData.pointsOnBench ?? 0,
      eventTransfers: h?.eventTransfers ?? 0,
      eventTransfersCost: h?.eventTransfersCost ?? 0,
      bank: h?.bank ?? managerData.bank ?? 0,
      value: h?.value ?? managerData.teamValue ?? 1000,
      activeChip: managerData.activeChip ?? null,
      automaticSubs: managerData.currentAutomaticSubs ?? [],
      picks: managerData.picks,
    };
  }

  // Only fetch events that are missing or not yet finished
  const eventsToFetch = allEventNums.filter((ev) => {
    if (ev === toNum(managerData.currentEvent) && eventsByKey[String(ev)]?.picks?.length > 0) {
      return false;
    }
    const cached = eventsByKey[String(ev)];
    if (cached && cached.picks.length > 0 && finishedEventIds.has(ev)) {
      return false;
    }
    return true;
  });

  if (eventsToFetch.length > 0) {
    console.log(
      `[fetch-data] Hämtar omgångshistorik (${eventsToFetch.length} omgångar) för Lag-ID ${managerId} ...`,
    );
    const BATCH_SIZE = 5;
    for (let i = 0; i < eventsToFetch.length; i += BATCH_SIZE) {
      const batch = eventsToFetch.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (ev) => {
          try {
            const [picksRaw, liveEv] = await Promise.all([
              fetchJson(`${API_BASE}/entry/${managerId}/event/${ev}/picks/`),
              fetchJson(`${API_BASE}/event/${ev}/live/`).catch(() => null),
            ]);
            const liveByPlayerId = new Map();
            const liveEls = Array.isArray(liveEv?.elements) ? liveEv.elements : [];
            for (const el of liveEls) {
              if (el?.id && el?.stats) {
                liveByPlayerId.set(toNum(el.id), el.stats);
              }
            }
            const picks = mapRawPicksWithLiveStats(picksRaw?.picks, liveByPlayerId);
            if (picks.length === 0) return;

            const eh = picksRaw?.entry_history || null;
            const h = historyByEvent.get(ev);
            eventsByKey[String(ev)] = {
              event: ev,
              points: h?.points ?? toNum(eh?.points, 0),
              totalPoints: h?.totalPoints ?? toNum(eh?.total_points, 0),
              eventRank:
                h?.eventRank ??
                (eh?.rank === null || eh?.rank === undefined ? null : toNum(eh.rank)),
              overallRank:
                h?.overallRank ??
                (eh?.overall_rank === null || eh?.overall_rank === undefined
                  ? null
                  : toNum(eh.overall_rank)),
              pointsOnBench: h?.pointsOnBench ?? toNum(eh?.points_on_bench, 0),
              eventTransfers: h?.eventTransfers ?? toNum(eh?.event_transfers, 0),
              eventTransfersCost: h?.eventTransfersCost ?? toNum(eh?.event_transfers_cost, 0),
              bank: h?.bank ?? toNum(eh?.bank, 0),
              value: h?.value ?? toNum(eh?.value, 1000),
              activeChip: picksRaw?.active_chip || null,
              automaticSubs: mapAutomaticSubs(picksRaw?.automatic_subs),
              picks,
            };
          } catch (err) {
            console.warn(
              `[fetch-data] Kunde inte hämta omgång ${ev} för Lag-ID ${managerId}: ${err.message}`,
            );
          }
        }),
      );
    }
  }

  return {
    updatedAt,
    season: seasonId,
    managerId: managerData.id,
    events: eventsByKey,
  };
}

// Compact per-player per-gameweek archive (used for player cards / match-by-match view)
// Format: byEvent[ev] = [[playerId, points, minutes, goals, assists, cleanSheets, bonus], ...]
async function fetchPlayerGwArchive(seasonId, latestData, updatedAt) {
  const currentEvent = toNum(latestData?.meta?.currentEvent, 0);
  if (!currentEvent) return null;

  const seasonPath = path.join(SEASONS_DIR, seasonId, 'player-gw.json');
  const existing = await readJsonSafe(seasonPath);
  const byEvent = {};
  if (existing && String(existing.season) === String(seasonId) && existing.byEvent) {
    for (const [k, rows] of Object.entries(existing.byEvent)) {
      if (Array.isArray(rows) && rows.length > 0) byEvent[String(k)] = rows;
    }
  }

  const finishedIds = new Set(
    (latestData.events || []).filter((e) => e.finished).map((e) => toNum(e.id)),
  );
  const toFetch = [];
  for (let ev = 1; ev <= currentEvent; ev++) {
    if (byEvent[String(ev)] && finishedIds.has(ev)) continue;
    toFetch.push(ev);
  }

  if (toFetch.length > 0) {
    console.log(`[fetch-data] Hämtar spelarstatistik per omgång (${toFetch.length} omgångar) ...`);
    for (let i = 0; i < toFetch.length; i += 5) {
      const batch = toFetch.slice(i, i + 5);
      await Promise.all(
        batch.map(async (ev) => {
          try {
            const live = await fetchJson(`${API_BASE}/event/${ev}/live/`);
            const els = Array.isArray(live?.elements) ? live.elements : [];
            const rows = [];
            for (const el of els) {
              const st = el?.stats;
              if (!st) continue;
              const min = toNum(st.minutes, 0);
              const pts = toNum(st.total_points, 0);
              if (min === 0 && pts === 0) continue;
              rows.push([
                toNum(el.id),
                pts,
                min,
                toNum(st.goals_scored, 0),
                toNum(st.assists, 0),
                toNum(st.clean_sheets, 0),
                toNum(st.attacking_bonus, 0) + toNum(st.defending_bonus, 0) + toNum(st.bonus, 0),
              ]);
            }
            if (rows.length > 0) byEvent[String(ev)] = rows;
          } catch (err) {
            console.warn(`[fetch-data] Kunde inte hämta live-statistik för omg ${ev}: ${err.message}`);
          }
        }),
      );
    }
  }

  return { updatedAt, season: seasonId, byEvent };
}

// Rival picks for private mini-league opponents (for rival comparison)
async function fetchRivalsBundle(seasonId, managerData, updatedAt) {
  if (!managerData?.currentEvent) return null;
  const ev = toNum(managerData.currentEvent);
  const seasonPath = path.join(SEASONS_DIR, seasonId, 'rivals.json');
  const existing = await readJsonSafe(seasonPath);
  const cached =
    existing && toNum(existing.event) === ev && String(existing.season) === String(seasonId)
      ? existing.entries || {}
      : {};

  const leagues = (managerData.leagues || [])
    .filter((l) => l.leagueType === 'x' && Array.isArray(l.standings) && l.standings.length > 0)
    .sort((a, b) => (a.rankCount ?? 999999) - (b.rankCount ?? 999999));

  const MAX_RIVALS = 60;
  const wanted = new Map();
  for (const lg of leagues) {
    for (const row of lg.standings) {
      if (row.entryId === managerData.id || wanted.has(row.entryId)) continue;
      if (wanted.size >= MAX_RIVALS) break;
      wanted.set(row.entryId, row);
    }
    if (wanted.size >= MAX_RIVALS) break;
  }

  const entries = {};
  const toFetch = [];
  for (const [entryId, row] of wanted) {
    if (cached[String(entryId)]) {
      entries[String(entryId)] = { ...cached[String(entryId)], entryName: row.entryName, playerName: row.playerName, total: row.total };
    } else {
      toFetch.push([entryId, row]);
    }
  }

  if (toFetch.length > 0) {
    console.log(`[fetch-data] Hämtar rivalers lag (${toFetch.length} st) för omg ${ev} ...`);
    for (let i = 0; i < toFetch.length; i += 6) {
      const batch = toFetch.slice(i, i + 6);
      await Promise.all(
        batch.map(async ([entryId, row]) => {
          try {
            const raw = await fetchJson(`${API_BASE}/entry/${entryId}/event/${ev}/picks/`);
            const picks = Array.isArray(raw?.picks)
              ? raw.picks.map((p) => [toNum(p.element), toNum(p.multiplier, 1), toNum(p.position), p.is_captain ? 1 : 0, p.is_vice_captain ? 1 : 0])
              : [];
            if (picks.length === 0) return;
            const eh = raw?.entry_history || {};
            entries[String(entryId)] = {
              entryId,
              entryName: row.entryName,
              playerName: row.playerName,
              total: row.total,
              eventPoints: toNum(eh.points, row.eventTotal ?? 0),
              transfersCost: toNum(eh.event_transfers_cost, 0),
              bank: toNum(eh.bank, 0),
              value: toNum(eh.value, 1000),
              activeChip: raw?.active_chip || null,
              picks,
            };
          } catch (err) {
            console.warn(`[fetch-data] Kunde inte hämta rival ${entryId}: ${err.message}`);
          }
        }),
      );
    }
  }

  // Fetch season history curves for top 4 rivals in primary private league (for Kompisliga-graf)
  let leagueRace = existing && toNum(existing.event) === ev && existing.leagueRace ? existing.leagueRace : null;
  if (!leagueRace && leagues.length > 0) {
    const primary = leagues[0];
    const topRivals = primary.standings
      .filter((r) => r.entryId !== managerData.id)
      .slice(0, 4);
    const raceSeries = [
      {
        entryId: managerData.id,
        entryName: managerData.teamName,
        playerName: managerData.managerName,
        isMe: true,
        pointsByEvent: (managerData.history || []).map((h) => [h.event, h.totalPoints]),
      },
    ];
    await Promise.all(
      topRivals.map(async (r) => {
        try {
          const hist = await fetchJson(`${API_BASE}/entry/${r.entryId}/history/`);
          const cur = Array.isArray(hist?.current) ? hist.current : [];
          if (cur.length > 0) {
            raceSeries.push({
              entryId: r.entryId,
              entryName: r.entryName,
              playerName: r.playerName,
              isMe: false,
              pointsByEvent: cur.map((h) => [toNum(h.event), toNum(h.total_points)]),
            });
          }
        } catch (err) {
          console.warn(`[fetch-data] Kunde inte hämta historik för rival ${r.entryId}: ${err.message}`);
        }
      }),
    );
    if (raceSeries.length >= 2) {
      leagueRace = {
        leagueId: primary.id,
        leagueName: primary.name,
        series: raceSeries,
      };
    }
  }

  return { updatedAt, season: seasonId, event: ev, managerId: managerData.id, entries, leagueRace };
}

async function fetchManagerBundle(managerId, currentEvent, updatedAt) {
  if (!managerId || managerId === 'none') return null;

  console.log(`[fetch-data] Hämtar laginfo och ligor för Lag-ID ${managerId} ...`);
  const entry = await fetchJson(`${API_BASE}/entry/${managerId}/`);
  if (!entry || !entry.id) return null;

  const eventToFetch = currentEvent || toNum(entry.current_event, 1);

  let picksRaw = null;
  let eventLiveByPlayerId = new Map();
  if (eventToFetch > 0) {
    try {
      picksRaw = await fetchJson(`${API_BASE}/entry/${managerId}/event/${eventToFetch}/picks/`);
    } catch (err) {
      console.warn(`[fetch-data] Kunde inte hämta picks för omg ${eventToFetch}: ${err.message}`);
    }
    try {
      const liveEv = await fetchJson(`${API_BASE}/event/${eventToFetch}/live/`);
      const liveEls = Array.isArray(liveEv?.elements) ? liveEv.elements : [];
      for (const el of liveEls) {
        if (el?.id && el?.stats) {
          eventLiveByPlayerId.set(toNum(el.id), el.stats);
        }
      }
    } catch (err) {
      console.warn(
        `[fetch-data] Kunde inte hämta omgångsstatistik för omg ${eventToFetch}: ${err.message}`,
      );
    }
  }

  let historyRaw = null;
  try {
    historyRaw = await fetchJson(`${API_BASE}/entry/${managerId}/history/`);
  } catch (err) {
    console.warn(`[fetch-data] Kunde inte hämta historik: ${err.message}`);
  }

  let transfersRaw = [];
  try {
    const tr = await fetchJson(`${API_BASE}/entry/${managerId}/transfers/`);
    if (Array.isArray(tr)) {
      transfersRaw = tr.map((t) => ({
        event: toNum(t.event),
        elementIn: toNum(t.element_in),
        elementInCost: toNum(t.element_in_cost),
        elementOut: toNum(t.element_out),
        elementOutCost: toNum(t.element_out_cost),
        time: t.time || null,
      }));
    }
  } catch (err) {
    console.warn(`[fetch-data] Kunde inte hämta byteshistorik: ${err.message}`);
  }

  const classicLeagues = Array.isArray(entry.leagues?.classic) ? entry.leagues.classic : [];
  const leagues = classicLeagues.map((l) => ({
    id: toNum(l.id),
    name: String(l.name || ''),
    leagueType: String(l.league_type || 'x'),
    entryRank: l.entry_rank === null || l.entry_rank === undefined ? null : toNum(l.entry_rank),
    entryLastRank:
      l.entry_last_rank === null || l.entry_last_rank === undefined
        ? null
        : toNum(l.entry_last_rank),
    rankCount: l.rank_count === null || l.rank_count === undefined ? null : toNum(l.rank_count),
    standings: [],
  }));

  // Fetch full top-50 standings for private/mini-leagues (type === 'x')
  const privateLeagues = leagues.filter((l) => l.leagueType === 'x').slice(0, 20);
  const standingsByLeagueId = new Map();

  // Fetch in polite batches of 4
  for (let i = 0; i < privateLeagues.length; i += 4) {
    const batch = privateLeagues.slice(i, i + 4);
    await Promise.all(
      batch.map(async (lg) => {
        try {
          const data = await fetchJson(`${API_BASE}/leagues-classic/${lg.id}/standings/`);
          const rows = Array.isArray(data?.standings?.results) ? data.standings.results : [];
          standingsByLeagueId.set(
            lg.id,
            rows.map((r) => ({
              entryId: toNum(r.entry),
              entryName: String(r.entry_name || ''),
              playerName: String(r.player_name || ''),
              rank: toNum(r.rank),
              lastRank: toNum(r.last_rank),
              eventTotal: toNum(r.event_total),
              total: toNum(r.total),
            })),
          );
        } catch (err) {
          console.warn(`[fetch-data] Kunde inte hämta tabell för liga ${lg.id}: ${err.message}`);
        }
      }),
    );
  }

  for (const lg of leagues) {
    lg.standings = standingsByLeagueId.get(lg.id) || [];
  }

  const picks = mapRawPicksWithLiveStats(picksRaw?.picks, eventLiveByPlayerId);
  const currentAutomaticSubs = mapAutomaticSubs(picksRaw?.automatic_subs);

  const history = Array.isArray(historyRaw?.current)
    ? historyRaw.current.map((h) => ({
        event: toNum(h.event),
        points: toNum(h.points),
        totalPoints: toNum(h.total_points),
        eventRank: h.rank === null || h.rank === undefined ? null : toNum(h.rank),
        overallRank:
          h.overall_rank === null || h.overall_rank === undefined ? null : toNum(h.overall_rank),
        overallRankPercentage: h.overall_rank_percentage ? String(h.overall_rank_percentage) : null,
        bank: toNum(h.bank),
        value: toNum(h.value),
        eventTransfers: toNum(h.event_transfers),
        eventTransfersCost: toNum(h.event_transfers_cost),
        pointsOnBench: toNum(h.points_on_bench),
      }))
    : [];

  const chips = Array.isArray(historyRaw?.chips)
    ? historyRaw.chips.map((c) => ({
        name: String(c.name || ''),
        event: toNum(c.event),
        time: c.time || null,
      }))
    : [];

  const pastSeasons = Array.isArray(historyRaw?.past)
    ? historyRaw.past.map((ps) => ({
        season: String(ps.season_name || '').trim(),
        totalPoints: toNum(ps.total_points),
        finalRank: ps.rank === null || ps.rank === undefined ? null : toNum(ps.rank),
        rankPercentage: ps.rank_percentage ? String(ps.rank_percentage) : null,
      }))
    : [];

  const entryHistory = picksRaw?.entry_history || null;
  const latestHist = history.length > 0 ? history[history.length - 1] : null;

  return {
    updatedAt,
    id: toNum(entry.id),
    teamName: String(entry.name || ''),
    managerName: `${entry.player_first_name || ''} ${entry.player_last_name || ''}`.trim(),
    favouriteTeamId: entry.favourite_team ? toNum(entry.favourite_team) : null,
    overallPoints: toNum(entry.summary_overall_points, latestHist?.totalPoints ?? 0),
    overallRank:
      entry.summary_overall_rank === null || entry.summary_overall_rank === undefined
        ? (latestHist?.overallRank ?? null)
        : toNum(entry.summary_overall_rank),
    overallRankPercentage:
      entryHistory?.overall_rank_percentage
        ? String(entryHistory.overall_rank_percentage)
        : (latestHist?.overallRankPercentage ?? null),
    eventPoints: toNum(entry.summary_event_points, entryHistory?.points ?? 0),
    currentEvent: eventToFetch,
    activeChip: picksRaw?.active_chip || null,
    bank: toNum(entryHistory?.bank, latestHist?.bank ?? 0),
    teamValue: toNum(entryHistory?.value, latestHist?.value ?? 1000),
    pointsOnBench: toNum(entryHistory?.points_on_bench, latestHist?.pointsOnBench ?? 0),
    currentAutomaticSubs,
    picks,
    chips,
    history,
    pastSeasons,
    transfers: transfersRaw,
    leagues,
  };
}

function buildSeasonSummary(latestData, managerData, managerEventsData) {
  const history = Array.isArray(managerData.history)
    ? [...managerData.history].sort((a, b) => a.event - b.event)
    : [];
  if (history.length === 0) return null;

  const playerById = new Map((latestData.players || []).map((p) => [p.id, p]));
  const teamById = new Map((latestData.teams || []).map((t) => [t.id, t]));
  const historyByEvent = new Map(history.map((h) => [h.event, h]));

  const playerMeta = (playerId) => {
    const pl = playerById.get(playerId);
    const tm = pl ? teamById.get(pl.teamId) : null;
    return {
      playerId,
      webName: pl?.webName || `#${playerId}`,
      teamShort: tm?.shortName || 'LAG',
      position: pl?.position || 3,
    };
  };

  // 1. Arrows, rank swings, streaks & halves
  let greenArrows = 0;
  let redArrows = 0;
  let biggestClimb = null;
  let biggestDrop = null;
  let curGreen = 0;
  let curGreenStart = 0;
  let bestGreenStreak = null;
  let curRed = 0;
  let curRedStart = 0;
  let worstRedStreak = null;

  for (let i = 1; i < history.length; i++) {
    const prev = history[i - 1];
    const cur = history[i];
    if (prev.overallRank && cur.overallRank) {
      const delta = prev.overallRank - cur.overallRank; // positive = climbed up
      if (delta > 0) {
        greenArrows++;
        if (curGreen === 0) curGreenStart = cur.event;
        curGreen++;
        curRed = 0;
        if (!bestGreenStreak || curGreen > bestGreenStreak.count) {
          bestGreenStreak = { count: curGreen, fromEvent: curGreenStart, toEvent: cur.event };
        }
        if (!biggestClimb || delta > biggestClimb.delta) {
          biggestClimb = {
            event: cur.event,
            fromRank: prev.overallRank,
            toRank: cur.overallRank,
            delta,
          };
        }
      } else if (delta < 0) {
        redArrows++;
        if (curRed === 0) curRedStart = cur.event;
        curRed++;
        curGreen = 0;
        if (!worstRedStreak || curRed > worstRedStreak.count) {
          worstRedStreak = { count: curRed, fromEvent: curRedStart, toEvent: cur.event };
        }
        const drop = Math.abs(delta);
        if (!biggestDrop || drop > biggestDrop.delta) {
          biggestDrop = {
            event: cur.event,
            fromRank: prev.overallRank,
            toRank: cur.overallRank,
            delta: drop,
          };
        }
      } else {
        curGreen = 0;
        curRed = 0;
      }
    }
  }

  const splitIdx = Math.ceil(history.length / 2);
  const firstHalf = history.slice(0, splitIdx);
  const secondHalf = history.slice(splitIdx);
  const firstHalfPoints = firstHalf.reduce((s, h) => s + h.points, 0);
  const secondHalfPoints = secondHalf.reduce((s, h) => s + h.points, 0);
  const firstHalfAvg =
    firstHalf.length > 0 ? Number((firstHalfPoints / firstHalf.length).toFixed(1)) : 0;
  const secondHalfAvg =
    secondHalf.length > 0 ? Number((secondHalfPoints / secondHalf.length).toFixed(1)) : 0;

  // 2. Transfers & Hits
  const totalTransfers = history.reduce((s, h) => s + h.eventTransfers, 0);
  const totalHits = history.reduce((s, h) => s + h.eventTransfersCost, 0);
  const hitRoundsCount = history.filter((h) => h.eventTransfersCost > 0).length;
  const zeroTransferRounds = history.filter((h) => h.eventTransfers === 0).length;
  const worstHitRow = history
    .filter((h) => h.eventTransfersCost > 0)
    .reduce((worst, cur) => (!worst || cur.eventTransfersCost > worst.eventTransfersCost ? cur : worst), null);

  // 3. Bench summary from history
  const totalBenchPoints = history.reduce((s, h) => s + h.pointsOnBench, 0);
  const avgBenchPoints = Number((totalBenchPoints / history.length).toFixed(1));
  const benchOver10Rounds = history.filter((h) => h.pointsOnBench >= 10).length;
  const worstBenchRow = history.reduce(
    (worst, cur) => (!worst || cur.pointsOnBench > worst.pointsOnBench ? cur : worst),
    null,
  );

  // 4. Chip performance
  const chipResults = (managerData.chips || []).map((c) => {
    const h = historyByEvent.get(c.event);
    const prevH = historyByEvent.get(c.event - 1);
    const rankDelta =
      h?.overallRank && prevH?.overallRank ? prevH.overallRank - h.overallRank : null;
    return {
      name: c.name,
      event: c.event,
      points: h?.points ?? 0,
      eventRank: h?.eventRank ?? null,
      rankDelta,
    };
  });

  // 5. Deep per-gameweek pick stats (captaincy, MVPs, position points, auto-subs)
  const eventSnapshots = managerEventsData?.events
    ? Object.values(managerEventsData.events).sort((a, b) => a.event - b.event)
    : [];

  let totalCaptainPoints = 0;
  let captainRoundsCount = 0;
  let captainHitsCount = 0; // >= 12 applied pts
  let captainBlanksCount = 0; // <= 4 applied pts
  let bestCaptain = null;
  let worstCaptain = null;
  let missedCaptainPoints = 0;
  let biggestCaptainMiss = null;
  let singleGwHero = null;
  let autoSubsCount = 0;
  let autoSubsPoints = 0;
  let worstBenchHero = null;

  const contribByPlayer = new Map();
  const pointsByPosition = {
    1: { position: 1, points: 0, starts: 0 },
    2: { position: 2, points: 0, starts: 0 },
    3: { position: 3, points: 0, starts: 0 },
    4: { position: 4, points: 0, starts: 0 },
  };

  for (const snap of eventSnapshots) {
    const picks = Array.isArray(snap.picks) ? snap.picks : [];
    const starters = picks.filter((p) => p.role === 'starter' && p.multiplier > 0);
    const bench = picks.filter((p) => p.role === 'bench');

    // Auto-subs tracking
    const subs = Array.isArray(snap.automaticSubs) ? snap.automaticSubs : [];
    autoSubsCount += subs.length;
    for (const sub of subs) {
      const subPick = starters.find((p) => p.playerId === sub.elementIn);
      if (subPick?.eventStats) {
        autoSubsPoints += subPick.eventStats.appliedPoints;
      }
    }

    // Worst bench round top bench player
    if (worstBenchRow && snap.event === worstBenchRow.event && bench.length > 0) {
      const topBench = bench.reduce((best, cur) => {
        const pts = cur.eventStats?.totalPoints ?? 0;
        const bestPts = best?.eventStats?.totalPoints ?? -999;
        return pts > bestPts ? cur : best;
      }, null);
      if (topBench) {
        const meta = playerMeta(topBench.playerId);
        worstBenchHero = {
          webName: meta.webName,
          teamShort: meta.teamShort,
          points: topBench.eventStats?.totalPoints ?? 0,
        };
      }
    }

    // Per-starter accumulation
    let roundCapApplied = 0;
    let chosenCap = null;
    let bestStarter = null;

    for (const p of starters) {
      const rawPts = p.eventStats?.totalPoints ?? 0;
      const appPts = p.eventStats?.appliedPoints ?? rawPts * p.multiplier;
      const meta = playerMeta(p.playerId);

      // Position totals
      const posBucket = pointsByPosition[meta.position];
      if (posBucket) {
        posBucket.points += appPts;
        posBucket.starts += 1;
      }

      // Player contributions
      const cur = contribByPlayer.get(p.playerId) || {
        ...meta,
        points: 0,
        rawPoints: 0,
        starts: 0,
        captainStarts: 0,
      };
      cur.points += appPts;
      cur.rawPoints += rawPts;
      cur.starts += 1;
      if (p.multiplier > 1) cur.captainStarts += 1;
      contribByPlayer.set(p.playerId, cur);

      // Single-GW hero
      if (!singleGwHero || appPts > singleGwHero.points) {
        singleGwHero = {
          ...meta,
          event: snap.event,
          points: appPts,
          rawPoints: rawPts,
          isCaptain: p.multiplier > 1,
        };
      }

      // Captain tracking
      if (p.multiplier > 1) {
        roundCapApplied += appPts;
        if (!chosenCap || p.isCaptain || p.multiplier > chosenCap.multiplier) {
          chosenCap = p;
        }
      }

      if (!bestStarter || rawPts > (bestStarter.eventStats?.totalPoints ?? -999)) {
        bestStarter = p;
      }
    }

    if (chosenCap) {
      captainRoundsCount++;
      totalCaptainPoints += roundCapApplied;
      const chosenApp = chosenCap.eventStats?.appliedPoints ?? 0;
      const chosenRaw = chosenCap.eventStats?.totalPoints ?? 0;
      const chosenMeta = playerMeta(chosenCap.playerId);

      if (roundCapApplied >= 12) captainHitsCount++;
      if (roundCapApplied <= 4) captainBlanksCount++;

      if (!bestCaptain || chosenApp > bestCaptain.points) {
        bestCaptain = {
          ...chosenMeta,
          event: snap.event,
          points: chosenApp,
          multiplier: chosenCap.multiplier,
        };
      }
      if (!worstCaptain || chosenApp < worstCaptain.points) {
        worstCaptain = {
          ...chosenMeta,
          event: snap.event,
          points: chosenApp,
          multiplier: chosenCap.multiplier,
        };
      }

      if (bestStarter && bestStarter.playerId !== chosenCap.playerId) {
        const bestRaw = bestStarter.eventStats?.totalPoints ?? 0;
        const diff = Math.max(0, bestRaw - chosenRaw);
        missedCaptainPoints += diff;
        if (diff > 0 && (!biggestCaptainMiss || diff > biggestCaptainMiss.diff)) {
          const bestMeta = playerMeta(bestStarter.playerId);
          biggestCaptainMiss = {
            event: snap.event,
            chosenName: chosenMeta.webName,
            chosenPts: chosenRaw,
            bestName: bestMeta.webName,
            bestPts: bestRaw,
            diff,
          };
        }
      }
    }
  }

  const contributors = Array.from(contribByPlayer.values());
  const topContributors = [...contributors]
    .sort((a, b) => b.points - a.points || b.starts - a.starts)
    .slice(0, 5);
  const mostSelectedPlayer =
    contributors.length > 0
      ? [...contributors].sort((a, b) => b.starts - a.starts || b.points - a.points)[0]
      : null;

  const totalStarterPosPoints = Object.values(pointsByPosition).reduce((s, x) => s + x.points, 0);
  const positionBreakdown = [1, 2, 3, 4].map((pos) => {
    const b = pointsByPosition[pos];
    return {
      position: pos,
      points: b.points,
      starts: b.starts,
      sharePercent:
        totalStarterPosPoints > 0
          ? Number(((b.points / totalStarterPosPoints) * 100).toFixed(1))
          : 0,
    };
  });

  const captainSharePercent =
    managerData.overallPoints > 0 && captainRoundsCount > 0
      ? Number(((totalCaptainPoints / managerData.overallPoints) * 100).toFixed(1))
      : 0;
  const avgCaptainPoints =
    captainRoundsCount > 0 ? Number((totalCaptainPoints / captainRoundsCount).toFixed(1)) : 0;

  return {
    eventsAnalyzed: eventSnapshots.length,
    arrows: {
      green: greenArrows,
      red: redArrows,
      biggestClimb,
      biggestDrop,
      bestGreenStreak,
      worstRedStreak,
    },
    halves: {
      firstHalfEvents: firstHalf.length,
      firstHalfPoints,
      firstHalfAvg,
      secondHalfEvents: secondHalf.length,
      secondHalfPoints,
      secondHalfAvg,
    },
    captaincy:
      captainRoundsCount > 0
        ? {
            totalPoints: totalCaptainPoints,
            sharePercent: captainSharePercent,
            avgPoints: avgCaptainPoints,
            hitsCount: captainHitsCount,
            blanksCount: captainBlanksCount,
            bestCaptain,
            worstCaptain,
            missedPoints: missedCaptainPoints,
            biggestMiss: biggestCaptainMiss,
          }
        : null,
    bench: {
      totalPoints: totalBenchPoints,
      avgPoints: avgBenchPoints,
      over10Rounds: benchOver10Rounds,
      worstRound: worstBenchRow
        ? {
            event: worstBenchRow.event,
            points: worstBenchRow.pointsOnBench,
            topPlayerName: worstBenchHero?.webName ?? null,
            topPlayerTeam: worstBenchHero?.teamShort ?? null,
            topPlayerPoints: worstBenchHero?.points ?? null,
          }
        : null,
      autoSubsCount,
      autoSubsPoints,
    },
    transfers: {
      total: totalTransfers,
      totalHits,
      hitRoundsCount,
      zeroTransferRounds,
      worstHitRound: worstHitRow
        ? {
            event: worstHitRow.event,
            transfers: worstHitRow.eventTransfers,
            cost: worstHitRow.eventTransfersCost,
            points: worstHitRow.points,
          }
        : null,
    },
    chips: chipResults,
    topContributors,
    mostSelectedPlayer,
    singleGwHero,
    positionBreakdown: totalStarterPosPoints > 0 ? positionBreakdown : [],
  };
}

function buildMilestoneFromSeason(
  seasonId,
  latestData,
  managerData,
  managerEventsData,
  updatedAt,
) {
  const history = managerData.history || [];
  const validRanks = history.filter((h) => h.overallRank !== null && h.overallRank > 0);
  const bestRankRow =
    validRanks.length > 0
      ? validRanks.reduce((best, cur) =>
          cur.overallRank < best.overallRank ? cur : best,
        )
      : null;

  const bestEventRow =
    history.length > 0
      ? history.reduce((best, cur) => (cur.points > best.points ? cur : best))
      : null;

  const worstEventRow =
    history.length > 0
      ? history.reduce((worst, cur) => (cur.points < worst.points ? cur : worst))
      : null;

  const avgEventPoints =
    history.length > 0
      ? Number(
          (history.reduce((sum, h) => sum + h.points, 0) / history.length).toFixed(1),
        )
      : 0;

  const totalTransfers = history.reduce((sum, h) => sum + h.eventTransfers, 0);
  const totalTransferHits = history.reduce((sum, h) => sum + h.eventTransfersCost, 0);
  const totalBenchPoints = history.reduce((sum, h) => sum + h.pointsOnBench, 0);

  const playerById = new Map((latestData.players || []).map((p) => [p.id, p]));
  const teamById = new Map((latestData.teams || []).map((t) => [t.id, t]));

  const finalSquad = (managerData.picks || []).map((pick) => {
    const pl = playerById.get(pick.playerId);
    const tm = pl ? teamById.get(pl.teamId) : null;
    return {
      playerId: pick.playerId,
      webName: pl?.webName || `#${pick.playerId}`,
      teamShort: tm?.shortName || 'LAG',
      position: pl?.position || 3,
      role: pick.role,
      isCaptain: pick.isCaptain,
      isViceCaptain: pick.isViceCaptain,
      totalPoints: pl?.totalPoints || 0,
    };
  });

  const topLeagues = (managerData.leagues || [])
    .filter((l) => l.leagueType === 'x' && l.entryRank !== null)
    .sort((a, b) => (a.entryRank ?? 999999) - (b.entryRank ?? 999999))
    .slice(0, 8)
    .map((l) => ({
      id: l.id,
      name: l.name,
      rank: l.entryRank,
      rankCount: l.rankCount,
      leagueType: l.leagueType,
    }));

  const finished =
    Array.isArray(latestData.events) &&
    latestData.events.length > 0 &&
    latestData.events.every((e) => e.finished);

  const seasonSummary = buildSeasonSummary(latestData, managerData, managerEventsData);

  return {
    season: seasonId,
    detailLevel: 'full',
    finished,
    managerId: managerData.id,
    teamName: managerData.teamName,
    managerName: managerData.managerName,
    totalPoints: managerData.overallPoints,
    finalRank: managerData.overallRank,
    rankPercentage: managerData.overallRankPercentage,
    bestOverallRank: bestRankRow?.overallRank ?? managerData.overallRank,
    bestOverallRankEvent: bestRankRow?.event ?? managerData.currentEvent,
    bestEventPoints: bestEventRow?.points ?? managerData.eventPoints,
    bestEvent: bestEventRow?.event ?? managerData.currentEvent,
    worstEventPoints: worstEventRow?.points ?? null,
    worstEvent: worstEventRow?.event ?? null,
    avgEventPoints,
    finalTeamValue: managerData.teamValue,
    finalBank: managerData.bank,
    totalTransfers,
    totalTransferHits,
    totalBenchPoints,
    eventsPlayed: history.length,
    chips: managerData.chips || [],
    topLeagues,
    finalSquad,
    rankCurve: history
      .filter((h) => h.overallRank !== null && h.overallRank > 0)
      .map((h) => ({
        event: h.event,
        rank: h.overallRank,
        points: h.points,
      })),
    seasonSummary,
    hasSeasonArchive: true,
    updatedAt,
  };
}

async function updateMilestonesArchive(
  seasonId,
  latestData,
  managerData,
  managerEventsData,
  updatedAt,
) {
  if (!managerData) return;

  const existing = await readJsonSafe(MILESTONES_PATH);
  const bySeason = new Map();

  // Preserve all previously archived seasons (never lose 2026 when 2027 gets a new Lag-ID!)
  if (existing && Array.isArray(existing.seasons)) {
    for (const s of existing.seasons) {
      if (s?.season) bySeason.set(String(s.season), s);
    }
  }

  // Merge historical seasons from API history.past (only when no full archive exists yet)
  for (const ps of managerData.pastSeasons || []) {
    if (!ps.season) continue;
    const prev = bySeason.get(ps.season);
    if (prev && prev.detailLevel === 'full') continue;
    bySeason.set(ps.season, {
      season: ps.season,
      detailLevel: 'summary',
      finished: true,
      managerId: null,
      teamName: prev?.teamName || managerData.teamName,
      managerName: managerData.managerName,
      totalPoints: ps.totalPoints,
      finalRank: ps.finalRank,
      rankPercentage: ps.rankPercentage,
      bestOverallRank: null,
      bestOverallRankEvent: null,
      bestEventPoints: null,
      bestEvent: null,
      worstEventPoints: null,
      worstEvent: null,
      avgEventPoints: null,
      finalTeamValue: null,
      finalBank: null,
      totalTransfers: null,
      totalTransferHits: null,
      totalBenchPoints: null,
      eventsPlayed: null,
      chips: [],
      topLeagues: [],
      finalSquad: [],
      rankCurve: [],
      hasSeasonArchive: false,
      updatedAt,
    });
  }

  // Upsert rich full snapshot for the current live season
  const fullEntry = buildMilestoneFromSeason(
    seasonId,
    latestData,
    managerData,
    managerEventsData,
    updatedAt,
  );
  bySeason.set(seasonId, fullEntry);

  const sortedSeasons = Array.from(bySeason.values()).sort((a, b) =>
    String(b.season).localeCompare(String(a.season), 'sv', { numeric: true }),
  );

  const payload = {
    updatedAt,
    managerName: managerData.managerName || existing?.managerName || '',
    latestTeamName: managerData.teamName || existing?.latestTeamName || '',
    seasons: sortedSeasons,
  };

  await writeFile(MILESTONES_PATH, JSON.stringify(payload), 'utf8');
}

async function writeSeasonArchive(
  seasonId,
  latestData,
  fixturesData,
  historyData,
  managerData = null,
  managerEventsData = null,
  extraFiles = {},
) {
  const dir = path.join(SEASONS_DIR, seasonId);
  await mkdir(dir, { recursive: true });
  for (const [fileName, payload] of Object.entries(extraFiles)) {
    if (payload) await writeFile(path.join(dir, fileName), JSON.stringify(payload), 'utf8');
  }
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'latest.json'), JSON.stringify(latestData), 'utf8');
  await writeFile(path.join(dir, 'fixtures.json'), JSON.stringify(fixturesData), 'utf8');
  await writeFile(path.join(dir, 'price-history.json'), JSON.stringify(historyData), 'utf8');
  if (managerData) {
    await writeFile(path.join(dir, 'manager.json'), JSON.stringify(managerData), 'utf8');
  }
  if (managerEventsData) {
    await writeFile(
      path.join(dir, 'manager-events.json'),
      JSON.stringify(managerEventsData),
      'utf8',
    );
  }
}

async function ensureDemoSeasonArchive(updatedAt) {
  const fallback = await readJsonSafe(MOCK_FALLBACK_PATH);
  if (!fallback?.latest || !fallback?.fixtures) return null;

  const demoId = 'demo-2027';
  const demoTotalManagers = 58000;
  const demoChipActivity = {
    wildcardCount: 1120,
    loanTeamCount: 940,
    chipNoisePercent: 3.6,
    highChipActivity: false,
  };
  const demoPlayers = (fallback.latest.players || []).map((p) => {
    const net = toNum(p.transfersInEvent, 0) - toNum(p.transfersOutEvent, 0);
    const estPerHour = net !== 0 ? Number((net / 36).toFixed(1)) : 0;
    const minutes = toNum(p.minutes, 0);
    const goals = toNum(p.goalsScored, 0);
    const assists = toNum(p.assists, 0);
    const totalPoints = toNum(p.totalPoints, 0);
    const pos = toNum(p.position, 3);
    const attackingBonus = pos >= 3 ? Math.round(toNum(p.bonus, 0) * 0.8) : Math.round(toNum(p.bonus, 0) * 0.3);
    const defendingBonus = Math.max(0, toNum(p.bonus, 0) - attackingBonus);
    const keyPasses = pos === 1 ? 1 : Math.round(assists * 4.5 + goals * 1.4 + 6);
    const cbi = pos === 2 ? Math.round(minutes * 0.085) : pos === 3 ? Math.round(minutes * 0.05) : Math.round(minutes * 0.02);
    const factor = minutes >= 90 ? 90 / minutes : 0;
    const mom = calculateMomentum({
      netAfterConsumed: net,
      transfersInEvent: toNum(p.transfersInEvent, 0),
      transfersOutEvent: toNum(p.transfersOutEvent, 0),
      selectedByPercent: toNum(p.selectedByPercent, 0),
      costChangeStart: toNum(p.costChangeStart, 0),
      status: String(p.status || 'a'),
      netTransfersPerHour: estPerHour,
      totalManagers: demoTotalManagers,
      chipActivity: demoChipActivity,
    });
    return {
      ...p,
      attackingBonus,
      defendingBonus,
      keyPasses,
      cbi,
      winningGoals: Math.max(0, Math.round(goals * 0.35)),
      dreamteamCount: Math.max(0, Math.round(totalPoints / 35)),
      penaltiesSaved: 0,
      penaltiesMissed: 0,
      epNext: Number((toNum(p.form, 0) * 0.95).toFixed(1)),
      pointsPer90: minutes >= 90 ? Number((totalPoints * factor).toFixed(2)) : 0,
      giPer90: minutes >= 90 ? Number(((goals + assists) * factor).toFixed(2)) : 0,
      keyPassesPer90: minutes >= 90 ? Number((keyPasses * factor).toFixed(2)) : 0,
      cbiPer90: minutes >= 90 ? Number((cbi * factor).toFixed(2)) : 0,
      ...mom,
    };
  });

  const demoLatest = {
    ...fallback.latest,
    players: demoPlayers,
    meta: {
      ...fallback.latest.meta,
      updatedAt,
      season: demoId,
      source: 'mock-fallback',
      status: 'offseason_fallback',
      totalManagers: demoTotalManagers,
      chipActivity: demoChipActivity,
      statusMessage:
        'Förhandsvisning / demo inför 2027 (aktiv omgång 12→13 med ägarrelativ prisprognos, prishistorik och kommande 5 matcher).',
    },
  };
  const demoFixtures = {
    ...fallback.fixtures,
    updatedAt,
    source: 'mock-fallback',
  };
  const demoHistory = {
    updatedAt,
    source: 'mock-fallback',
    entries: Array.isArray(fallback.priceHistory?.entries) ? fallback.priceHistory.entries : [],
  };

  await writeSeasonArchive(demoId, demoLatest, demoFixtures, demoHistory);

  return {
    id: demoId,
    label: '2027 (Demo / Förhandsvisning)',
    source: 'mock-fallback',
    status: 'offseason_fallback',
    updatedAt,
    currentEvent: demoLatest.meta.currentEvent,
    nextEvent: demoLatest.meta.nextEvent,
    totalPlayers: demoLatest.players.length,
    latestPath: `data/seasons/${demoId}/latest.json`,
    fixturesPath: `data/seasons/${demoId}/fixtures.json`,
    priceHistoryPath: `data/seasons/${demoId}/price-history.json`,
  };
}

async function updateSeasonsIndex(activeEntry, updatedAt) {
  const existing = await readJsonSafe(SEASONS_INDEX_PATH);
  const map = new Map();

  if (existing && Array.isArray(existing.seasons)) {
    for (const s of existing.seasons) {
      if (s?.id) map.set(s.id, s);
    }
  }

  // Always keep demo-2027 available for testing active-season momentum/fixtures
  const demoEntry = await ensureDemoSeasonArchive(updatedAt);
  if (demoEntry) {
    map.set(demoEntry.id, demoEntry);
  }

  if (activeEntry?.id) {
    map.set(activeEntry.id, activeEntry);
  }

  // Sort: live seasons newest year first, then demo/mock entries
  const sorted = Array.from(map.values()).sort((a, b) => {
    const aLive = a.source === 'live' ? 1 : 0;
    const bLive = b.source === 'live' ? 1 : 0;
    if (aLive !== bLive) return bLive - aLive;
    return b.id.localeCompare(a.id, 'sv', { numeric: true });
  });

  const defaultSeason = activeEntry?.id || sorted[0]?.id || 'demo-2027';

  const indexPayload = {
    defaultSeason,
    updatedAt,
    seasons: sorted,
  };

  await writeFile(SEASONS_INDEX_PATH, JSON.stringify(indexPayload), 'utf8');
}

async function applyFallback(reason, statusCode, updatedAt) {
  console.warn(`[fetch-data] Faller tillbaka på mockdata (${statusCode}): ${reason}`);

  const fallback = await readJsonSafe(MOCK_FALLBACK_PATH);
  if (!fallback || !fallback.latest || !fallback.fixtures) {
    throw new Error(
      `Saknar giltig fallback-fil på ${MOCK_FALLBACK_PATH}. Kan inte skapa standarddata.`,
    );
  }

  const latestData = {
    ...fallback.latest,
    meta: {
      ...fallback.latest.meta,
      updatedAt,
      season: 'demo-2027',
      source: 'mock-fallback',
      status: statusCode,
      statusMessage: reason,
    },
  };

  const fixturesData = {
    ...fallback.fixtures,
    updatedAt,
    source: 'mock-fallback',
  };

  const existingHistory = await readJsonSafe(PRICE_HISTORY_PATH);
  const hasRealHistory =
    existingHistory &&
    existingHistory.source === 'live' &&
    Array.isArray(existingHistory.entries) &&
    existingHistory.entries.length > 0;

  const historyData = hasRealHistory
    ? existingHistory
    : {
        updatedAt,
        source: 'mock-fallback',
        entries: Array.isArray(fallback.priceHistory?.entries)
          ? fallback.priceHistory.entries
          : [],
      };

  await writeFile(LATEST_PATH, JSON.stringify(latestData, null, 2) + '\n', 'utf8');
  await writeFile(FIXTURES_PATH, JSON.stringify(fixturesData, null, 2) + '\n', 'utf8');
  if (!hasRealHistory) {
    await writeFile(PRICE_HISTORY_PATH, JSON.stringify(historyData, null, 2) + '\n', 'utf8');
  }

  await updateSeasonsIndex(null, updatedAt);

  console.log(
    `[fetch-data] Fallback-data skriven (${latestData.players.length} spelare, ${fixturesData.fixtures.length} matcher).`,
  );
}

async function main() {
  await mkdir(DATA_DIR, { recursive: true });
  await mkdir(SEASONS_DIR, { recursive: true });
  const updatedAt = new Date().toISOString();
  const seasonOverride = getRequestedSeasonOverride();

  try {
    console.log(`[fetch-data] Hämtar ${BOOTSTRAP_URL} ...`);
    const bootstrap = await fetchJson(BOOTSTRAP_URL);
    const rootPrevLatest = await readJsonSafe(LATEST_PATH);
    const prevPriceState = await readJsonSafe(PRICE_STATE_PATH);
    const transformed = transformBootstrap(
      bootstrap,
      updatedAt,
      seasonOverride,
      rootPrevLatest,
      prevPriceState,
    );

    if (!transformed?.latest) {
      await applyFallback(
        'API:et svarade men returnerade tom spelar- eller lagdata (lågsäsong / inför 2027). Visar exempeldata.',
        'offseason_fallback',
        updatedAt,
      );
      return;
    }

    const transformedLatest = transformed.latest;
    const nextPriceState = transformed.nextPriceState;

    const seasonId = transformedLatest.meta.season;
    const seasonLatestPath = path.join(SEASONS_DIR, seasonId, 'latest.json');
    const seasonHistoryPath = path.join(SEASONS_DIR, seasonId, 'price-history.json');

    const previousLatest =
      (await readJsonSafe(seasonLatestPath)) || (await readJsonSafe(LATEST_PATH));
    const existingHistory =
      (await readJsonSafe(seasonHistoryPath)) || (await readJsonSafe(PRICE_HISTORY_PATH));

    console.log(`[fetch-data] Hämtar ${FIXTURES_URL} ...`);
    const historicalRatings = await loadHistoricalTeamRatings(seasonId);
    let transformedFixtures = {
      updatedAt,
      source: 'live',
      fixtures: [],
    };
    try {
      const rawFixtures = await fetchJson(FIXTURES_URL);
      transformedFixtures = transformFixtures(
        rawFixtures,
        transformedLatest.teams,
        updatedAt,
        historicalRatings,
      );
    } catch (fixtureErr) {
      console.warn(`[fetch-data] Kunde inte hämta fixtures: ${fixtureErr.message}`);
    }

    const newChanges = diffPriceChanges(previousLatest, transformedLatest, updatedAt);
    const prevLiveEntries =
      existingHistory?.source === 'live' && Array.isArray(existingHistory.entries)
        ? existingHistory.entries
        : [];
    const mergedEntries = [...newChanges, ...prevLiveEntries].slice(0, 500);

    const priceHistory = {
      updatedAt,
      source: 'live',
      entries: mergedEntries,
    };

    // Optionally fetch configured manager's squad, history, all gameweek picks & leagues
    const managerId = getManagerId();
    let managerData = null;
    let managerEventsData = null;
    if (managerId && managerId !== 'none') {
      try {
        managerData = await fetchManagerBundle(
          managerId,
          transformedLatest.meta.currentEvent,
          updatedAt,
        );
        if (managerData) {
          managerEventsData = await fetchManagerEventsArchive(
            managerId,
            seasonId,
            managerData,
            transformedLatest.events,
            updatedAt,
          );
        }
      } catch (managerErr) {
        console.warn(`[fetch-data] Kunde inte hämta lagdata för ID ${managerId}: ${managerErr.message}`);
      }
    }

    let playerGwData = null;
    let rivalsData = null;
    try {
      playerGwData = await fetchPlayerGwArchive(seasonId, transformedLatest, updatedAt);
    } catch (err) {
      console.warn(`[fetch-data] Kunde inte bygga spelararkiv: ${err.message}`);
    }
    if (managerData) {
      // Enrich manager transfers with 3-gameweek outcome from playerGwData
      if (Array.isArray(managerData.transfers) && playerGwData?.byEvent) {
        const ptsLookup = (ev, pid) => {
          const rows = playerGwData.byEvent[String(ev)];
          if (!Array.isArray(rows)) return 0;
          const found = rows.find((r) => r[0] === pid);
          return found ? found[1] : 0;
        };
        managerData.transfers = managerData.transfers.map((tr) => {
          const inPtsGw = ptsLookup(tr.event, tr.elementIn);
          const outPtsGw = ptsLookup(tr.event, tr.elementOut);
          let inPts3 = 0;
          let outPts3 = 0;
          for (let d = 0; d < 3; d++) {
            inPts3 += ptsLookup(tr.event + d, tr.elementIn);
            outPts3 += ptsLookup(tr.event + d, tr.elementOut);
          }
          return {
            ...tr,
            inPointsGw: inPtsGw,
            outPointsGw: outPtsGw,
            inPoints3: inPts3,
            outPoints3: outPts3,
            netDiff3: inPts3 - outPts3,
          };
        });
      }
      try {
        rivalsData = await fetchRivalsBundle(seasonId, managerData, updatedAt);
      } catch (err) {
        console.warn(`[fetch-data] Kunde inte hämta rivaler: ${err.message}`);
      }
    }

    // Write root files (compact minified JSON) + archived season files
    await writeFile(LATEST_PATH, JSON.stringify(transformedLatest), 'utf8');
    await writeFile(FIXTURES_PATH, JSON.stringify(transformedFixtures), 'utf8');
    await writeFile(PRICE_HISTORY_PATH, JSON.stringify(priceHistory), 'utf8');
    await writeFile(PRICE_STATE_PATH, JSON.stringify(nextPriceState), 'utf8');
    if (managerData) {
      await writeFile(MANAGER_PATH, JSON.stringify(managerData), 'utf8');
      await updateMilestonesArchive(
        seasonId,
        transformedLatest,
        managerData,
        managerEventsData,
        updatedAt,
      );
    }
    if (managerEventsData) {
      await writeFile(MANAGER_EVENTS_PATH, JSON.stringify(managerEventsData), 'utf8');
    }
    await writeSeasonArchive(
      seasonId,
      transformedLatest,
      transformedFixtures,
      priceHistory,
      managerData,
      managerEventsData,
      { 'player-gw.json': playerGwData, 'rivals.json': rivalsData },
    );

    const liveEntry = {
      id: seasonId,
      label: `Säsong ${seasonId}`,
      source: 'live',
      status: 'ok',
      updatedAt,
      currentEvent: transformedLatest.meta.currentEvent,
      nextEvent: transformedLatest.meta.nextEvent,
      totalPlayers: transformedLatest.players.length,
      latestPath: `data/seasons/${seasonId}/latest.json`,
      fixturesPath: `data/seasons/${seasonId}/fixtures.json`,
      priceHistoryPath: `data/seasons/${seasonId}/price-history.json`,
      ...(managerData ? { managerPath: `data/seasons/${seasonId}/manager.json` } : {}),
      ...(managerEventsData
        ? { managerEventsPath: `data/seasons/${seasonId}/manager-events.json` }
        : {}),
      ...(playerGwData ? { playerGwPath: `data/seasons/${seasonId}/player-gw.json` } : {}),
      ...(rivalsData ? { rivalsPath: `data/seasons/${seasonId}/rivals.json` } : {}),
    };
    await updateSeasonsIndex(liveEntry, updatedAt);

    const archivedEventCount = managerEventsData
      ? Object.keys(managerEventsData.events || {}).length
      : 0;
    console.log(
      `[fetch-data] Klart! Säsong ${seasonId}: ${transformedLatest.players.length} spelare, ${transformedFixtures.fixtures.length} matcher, ${newChanges.length} nya prisändringar${managerData ? `, lag "${managerData.teamName}" (${managerData.leagues.length} ligor, ${archivedEventCount} sparade omgångar)` : ''}.`,
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await applyFallback(
      `Kunde inte nå Fantasy Allsvenskans API (${message}). Lågsäsong eller tillfälligt stopp – visar realistisk exempeldata.`,
      'api_error_fallback',
      updatedAt,
    );
  }
}

main().catch((err) => {
  console.error('[fetch-data] Oväntat fel:', err);
  process.exitCode = 0;
});
