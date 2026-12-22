import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'public', 'data');

const LATEST_PATH = path.join(DATA_DIR, 'latest.json');
const FIXTURES_PATH = path.join(DATA_DIR, 'fixtures.json');
const PRICE_HISTORY_PATH = path.join(DATA_DIR, 'price-history.json');
const MOCK_FALLBACK_PATH = path.join(DATA_DIR, 'mock-fallback.json');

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

/**
 * Fetch JSON with timeout and strict content validation.
 */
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

    // Detect HTML challenge / maintenance pages even if 200 OK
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
 * Compute price momentum indicator from net transfers in current event
 * relative to selected_by_percent.
 */
function calculateMomentum(transfersInEvent, transfersOutEvent, selectedByPercent) {
  const net = transfersInEvent - transfersOutEvent;
  if (net === 0) {
    return {
      momentumScore: 0,
      momentumDirection: 'stable',
      momentumProgress: 0,
    };
  }

  const ownership = Math.max(selectedByPercent, 1.0);
  // Higher ownership demands larger transfer swings; falls trigger slightly faster per % owned.
  const thresholdWeight =
    net > 0 ? 250 + ownership * 35 : 220 + ownership * 28;

  const rawScore = (net / thresholdWeight) * 50;
  const momentumScore = Math.max(-100, Math.min(100, Math.round(rawScore)));
  const momentumProgress = Math.min(125, Math.abs(Math.round(rawScore)));
  const momentumDirection =
    momentumScore >= 35 ? 'rise' : momentumScore <= -35 ? 'fall' : 'stable';

  return {
    momentumScore,
    momentumDirection,
    momentumProgress,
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

function transformBootstrap(bootstrap, updatedAt) {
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

  const players = rawElements.map((p) => {
    const nowCost = toNum(p.now_cost, 50);
    const totalPoints = toNum(p.total_points, 0);
    const selectedByPercent = toNum(p.selected_by_percent, 0);
    const transfersInEvent = toNum(p.transfers_in_event, 0);
    const transfersOutEvent = toNum(p.transfers_out_event, 0);
    const netTransfersEvent = transfersInEvent - transfersOutEvent;
    const priceMkr = nowCost / 10;
    const valueSeason = priceMkr > 0 ? Number((totalPoints / priceMkr).toFixed(2)) : 0;
    const momentum = calculateMomentum(
      transfersInEvent,
      transfersOutEvent,
      selectedByPercent,
    );

    return {
      id: toNum(p.id),
      webName: String(p.web_name || `${p.first_name || ''} ${p.second_name || ''}`.trim()),
      firstName: String(p.first_name || ''),
      secondName: String(p.second_name || ''),
      teamId: toNum(p.team),
      position: toNum(p.element_type, 3),
      nowCost,
      costChangeStart: toNum(p.cost_change_start, 0),
      costChangeEvent: toNum(p.cost_change_event, 0),
      form: toNum(p.form, 0),
      pointsPerGame: toNum(p.points_per_game, 0),
      totalPoints,
      eventPoints: toNum(p.event_points, 0),
      selectedByPercent,
      minutes: toNum(p.minutes, 0),
      goalsScored: toNum(p.goals_scored, 0),
      assists: toNum(p.assists, 0),
      cleanSheets: toNum(p.clean_sheets, 0),
      goalsConceded: toNum(p.goals_conceded, 0),
      saves: toNum(p.saves, 0),
      bonus: toNum(p.bonus, 0),
      yellowCards: toNum(p.yellow_cards, 0),
      redCards: toNum(p.red_cards, 0),
      transfersInEvent,
      transfersOutEvent,
      netTransfersEvent,
      status: String(p.status || 'a'),
      chanceOfPlayingNextRound:
        p.chance_of_playing_next_round === null || p.chance_of_playing_next_round === undefined
          ? null
          : toNum(p.chance_of_playing_next_round, 100),
      news: String(p.news || ''),
      valueSeason,
      ...momentum,
    };
  });

  const season = inferSeason(rawEvents);

  return {
    meta: {
      updatedAt,
      source: 'live',
      status: 'ok',
      statusMessage: `Live-data hämtad från Fantasy Allsvenskan (${players.length} spelare, säsong ${season}).`,
      season,
      currentEvent: currentEvObj?.id ?? null,
      nextEvent: nextEvObj?.id ?? null,
      totalPlayers: players.length,
    },
    events,
    teams,
    players,
  };
}

function computeDerivedDifficulties(fixtures, teams) {
  // Check if API already provides varied difficulties (not all identical)
  const uniqueDiffs = new Set(
    fixtures.flatMap((f) => [f.teamHDifficulty, f.teamADifficulty]).filter((d) => d >= 1 && d <= 5),
  );
  if (uniqueDiffs.size > 1) return fixtures;

  // Derive team strength 1..5 from finished match results (PPG + GD) or team strength fields
  const stats = new Map(teams.map((t) => [t.id, { pts: 0, played: 0, gd: 0 }]));
  for (const f of fixtures) {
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

  const ranked = [...teams]
    .map((t) => {
      const s = stats.get(t.id) || { pts: 0, played: 0, gd: 0 };
      const ppg = s.played > 0 ? s.pts / s.played : 1.3;
      return { id: t.id, score: ppg * 100 + s.gd * 0.5 + t.strength * 10 };
    })
    .sort((a, b) => b.score - a.score);

  const strengthByTeam = new Map();
  const n = Math.max(ranked.length, 1);
  ranked.forEach((item, idx) => {
    const pct = idx / n;
    // Top ~15% => 5, next ~25% => 4, middle ~30% => 3, bottom ~30% => 2
    const tier = pct < 0.15 ? 5 : pct < 0.4 ? 4 : pct < 0.72 ? 3 : 2;
    strengthByTeam.set(item.id, tier);
  });

  const calcFdr = (oppId, isHome) => {
    const tier = strengthByTeam.get(oppId) ?? 3;
    if (isHome) {
      if (tier >= 5) return 4;
      if (tier === 4) return 3;
      if (tier === 3) return 2;
      return 1;
    }
    if (tier >= 5) return 5;
    if (tier === 4) return 4;
    if (tier === 3) return 3;
    return 2;
  };

  return fixtures.map((f) => ({
    ...f,
    teamHDifficulty: calcFdr(f.teamA, true),
    teamADifficulty: calcFdr(f.teamH, false),
  }));
}

function transformFixtures(rawFixtures, teams, updatedAt) {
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

  const fixtures = computeDerivedDifficulties(baseFixtures, teams);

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

  await writeFile(LATEST_PATH, JSON.stringify(latestData, null, 2) + '\n', 'utf8');
  await writeFile(FIXTURES_PATH, JSON.stringify(fixturesData, null, 2) + '\n', 'utf8');

  if (!hasRealHistory) {
    const historyData = {
      updatedAt,
      source: 'mock-fallback',
      entries: Array.isArray(fallback.priceHistory?.entries)
        ? fallback.priceHistory.entries
        : [],
    };
    await writeFile(
      PRICE_HISTORY_PATH,
      JSON.stringify(historyData, null, 2) + '\n',
      'utf8',
    );
  }

  console.log(
    `[fetch-data] Fallback-data skriven (${latestData.players.length} spelare, ${fixturesData.fixtures.length} matcher).`,
  );
}

async function main() {
  await mkdir(DATA_DIR, { recursive: true });
  const updatedAt = new Date().toISOString();
  const previousLatest = await readJsonSafe(LATEST_PATH);
  const existingHistory = await readJsonSafe(PRICE_HISTORY_PATH);

  try {
    console.log(`[fetch-data] Hämtar ${BOOTSTRAP_URL} ...`);
    const bootstrap = await fetchJson(BOOTSTRAP_URL);
    const transformedLatest = transformBootstrap(bootstrap, updatedAt);

    if (!transformedLatest) {
      await applyFallback(
        'API:et svarade men returnerade tom spelar- eller lagdata (lågsäsong / inför 2027). Visar exempeldata.',
        'offseason_fallback',
        updatedAt,
      );
      return;
    }

    console.log(`[fetch-data] Hämtar ${FIXTURES_URL} ...`);
    let transformedFixtures = {
      updatedAt,
      source: 'live',
      fixtures: [],
    };
    try {
      const rawFixtures = await fetchJson(FIXTURES_URL);
      transformedFixtures = transformFixtures(rawFixtures, transformedLatest.teams, updatedAt);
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

    await writeFile(
      LATEST_PATH,
      JSON.stringify(transformedLatest, null, 2) + '\n',
      'utf8',
    );
    await writeFile(
      FIXTURES_PATH,
      JSON.stringify(transformedFixtures, null, 2) + '\n',
      'utf8',
    );
    await writeFile(
      PRICE_HISTORY_PATH,
      JSON.stringify(priceHistory, null, 2) + '\n',
      'utf8',
    );

    console.log(
      `[fetch-data] Klart! Sparade ${transformedLatest.players.length} spelare, ${transformedFixtures.fixtures.length} matcher, ${newChanges.length} nya prisändringar.`,
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : String(err);
    await applyFallback(
      `Kunde inte nå Fantasy Allsvenskans API (${message}). Lågsäsong eller tillfälligt stopp – visar realistisk exempeldata.`,
      'api_error_fallback',
      updatedAt,
    );
  }
}

main().catch((err) => {
  console.error('[fetch-data] Oväntat fel:', err);
  process.exitCode = 0; // Never crash CI build on offseason/API failure
});
