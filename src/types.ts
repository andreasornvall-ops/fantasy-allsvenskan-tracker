export type DataSource = 'live' | 'mock-fallback';

export type DataStatus = 'ok' | 'offseason_fallback' | 'api_error_fallback';

export type PositionId = 1 | 2 | 3 | 4;

export type MomentumDirection = 'rise' | 'fall' | 'stable';

export type PredictedPriceAction =
  | 'rise_tonight'
  | 'rise_soon'
  | 'fall_tonight'
  | 'fall_soon'
  | 'stable';

export type PredictionConfidence = 'high' | 'medium' | 'low';

export interface ChipActivityMeta {
  wildcardCount: number;
  loanTeamCount: number;
  chipNoisePercent: number;
  highChipActivity: boolean;
}

export interface DataMeta {
  updatedAt: string;
  source: DataSource;
  status: DataStatus;
  statusMessage: string;
  season: string;
  currentEvent: number | null;
  nextEvent: number | null;
  totalPlayers: number;
  totalManagers?: number;
  chipActivity?: ChipActivityMeta | null;
}

export interface GameweekEvent {
  id: number;
  name: string;
  deadlineTime: string | null;
  finished: boolean;
  isCurrent: boolean;
  isNext: boolean;
}

export interface Team {
  id: number;
  name: string;
  shortName: string;
  strength: number;
  strengthOverallHome: number;
  strengthOverallAway: number;
  formScore?: number;
  recentForm?: string[];
  seasonPpg?: number;
}

export interface Player {
  id: number;
  webName: string;
  firstName: string;
  secondName: string;
  teamId: number;
  position: PositionId;
  nowCost: number;
  costChangeStart: number;
  costChangeEvent: number;
  form: number;
  pointsPerGame: number;
  totalPoints: number;
  eventPoints: number;
  selectedByPercent: number;
  minutes: number;
  goalsScored: number;
  assists: number;
  cleanSheets: number;
  goalsConceded: number;
  saves: number;
  bonus: number;
  attackingBonus?: number;
  defendingBonus?: number;
  keyPasses?: number;
  cbi?: number;
  winningGoals?: number;
  dreamteamCount?: number;
  penaltiesSaved?: number;
  penaltiesMissed?: number;
  epNext?: number;
  priceChangeLockedUntil?: string | null;
  pointsPer90?: number;
  giPer90?: number;
  keyPassesPer90?: number;
  cbiPer90?: number;
  yellowCards: number;
  redCards: number;
  transfersInEvent: number;
  transfersOutEvent: number;
  netTransfersEvent: number;
  status: string;
  chanceOfPlayingNextRound: number | null;
  news: string;
  valueSeason: number;
  momentumScore: number;
  momentumDirection: MomentumDirection;
  momentumProgress: number;
  predictedAction?: PredictedPriceAction;
  predictedDelta?: number;
  predictionConfidence?: PredictionConfidence;
  netTransfersPerHour?: number | null;
  estimatedOwners?: number;
  netOwnerDeltaPercent?: number;
  estimatedThreshold?: number;
  netEffectiveTransfers?: number;
  estimatedTimeframe?: string | null;
  predictionReason?: string;
}

export interface LatestData {
  meta: DataMeta;
  events: GameweekEvent[];
  teams: Team[];
  players: Player[];
}

export interface Fixture {
  id: number;
  event: number | null;
  kickoffTime: string | null;
  teamH: number;
  teamA: number;
  teamHDifficulty: number;
  teamADifficulty: number;
  teamHDifficultyForm?: number;
  teamADifficultyForm?: number;
  teamHDifficultySeason?: number;
  teamADifficultySeason?: number;
  finished: boolean;
  teamHScore: number | null;
  teamAScore: number | null;
}

export interface FixturesData {
  updatedAt: string;
  source: DataSource;
  fixtures: Fixture[];
}

export interface PriceHistoryEntry {
  id: string;
  timestamp: string;
  date: string;
  playerId: number;
  webName: string;
  teamId: number;
  teamShortName: string;
  position: PositionId;
  oldCost: number;
  newCost: number;
  change: number;
  event: number | null;
}

export interface PriceHistoryData {
  updatedAt: string;
  source: DataSource;
  entries: PriceHistoryEntry[];
}

export interface SquadEntry {
  playerId: number;
  role: 'starter' | 'bench';
  purchaseCost?: number;
}

export type TabId = 'prices' | 'stats' | 'fixtures' | 'squad' | 'tools' | 'milestones';

export interface CustomMetricsState {
  columns: string[];
  byPlayerId: Record<number, Record<string, number | string>>;
  sourceName: string;
  importedAt: string;
  matchedCount: number;
  totalRows: number;
  unmatchedNames: string[];
}

export interface SeasonOption {
  id: string;
  label: string;
  source: DataSource;
  status: DataStatus;
  updatedAt: string;
  currentEvent: number | null;
  nextEvent: number | null;
  totalPlayers: number;
  latestPath: string;
  fixturesPath: string;
  priceHistoryPath: string;
  managerPath?: string;
  managerEventsPath?: string;
  playerGwPath?: string;
  rivalsPath?: string;
}

/** byEvent[ev] = [[playerId, points, minutes, goals, assists, cleanSheets, bonus], ...] */
export interface PlayerGwData {
  updatedAt: string;
  season: string;
  byEvent: Record<string, number[][]>;
}

export interface RivalEntry {
  entryId: number;
  entryName: string;
  playerName: string;
  total: number;
  eventPoints: number;
  transfersCost: number;
  bank: number;
  value: number;
  activeChip: string | null;
  /** [playerId, multiplier, slot, isCaptain, isViceCaptain] */
  picks: number[][];
}

export interface LeagueRaceSeries {
  entryId: number;
  entryName: string;
  playerName: string;
  isMe: boolean;
  /** [event, totalPoints][] */
  pointsByEvent: [number, number][];
}

export interface LeagueRaceData {
  leagueId: number;
  leagueName: string;
  series: LeagueRaceSeries[];
}

export interface RivalsData {
  updatedAt: string;
  season: string;
  event: number;
  managerId: number;
  entries: Record<string, RivalEntry>;
  leagueRace?: LeagueRaceData | null;
}

export interface ManagerTransferRow {
  event: number;
  elementIn: number;
  elementInCost: number;
  elementOut: number;
  elementOutCost: number;
  time: string | null;
  inPointsGw?: number;
  outPointsGw?: number;
  inPoints3?: number;
  outPoints3?: number;
  netDiff3?: number;
}

export interface SeasonsIndex {
  defaultSeason: string;
  updatedAt: string;
  seasons: SeasonOption[];
}

export interface PickEventStats {
  minutes: number;
  goalsScored: number;
  assists: number;
  cleanSheets: number;
  goalsConceded: number;
  saves: number;
  attackingBonus: number;
  defendingBonus: number;
  yellowCards: number;
  redCards: number;
  penaltiesSaved: number;
  penaltiesMissed: number;
  ownGoals: number;
  totalPoints: number;
  appliedPoints: number;
  played: boolean;
}

export interface ManagerPick {
  playerId: number;
  slot: number;
  multiplier: number;
  isCaptain: boolean;
  isViceCaptain: boolean;
  role: 'starter' | 'bench';
  eventStats?: PickEventStats;
}

export interface ManagerChip {
  name: string;
  event: number;
  time: string | null;
}

export interface ManagerHistoryRow {
  event: number;
  points: number;
  totalPoints: number;
  eventRank: number | null;
  overallRank: number | null;
  overallRankPercentage: string | null;
  bank: number;
  value: number;
  eventTransfers: number;
  eventTransfersCost: number;
  pointsOnBench: number;
}

export interface LeagueStandingRow {
  entryId: number;
  entryName: string;
  playerName: string;
  rank: number;
  lastRank: number;
  eventTotal: number;
  total: number;
}

export interface ManagerLeague {
  id: number;
  name: string;
  leagueType: string;
  entryRank: number | null;
  entryLastRank: number | null;
  rankCount: number | null;
  standings: LeagueStandingRow[];
}

export interface ManagerAutomaticSub {
  elementIn: number;
  elementOut: number;
}

export interface ManagerEventSnapshot {
  event: number;
  points: number;
  totalPoints: number;
  eventRank: number | null;
  overallRank: number | null;
  pointsOnBench: number;
  eventTransfers: number;
  eventTransfersCost: number;
  bank: number;
  value: number;
  activeChip: string | null;
  automaticSubs: ManagerAutomaticSub[];
  picks: ManagerPick[];
}

export interface ManagerEventsData {
  updatedAt: string;
  season: string;
  managerId: number;
  events: Record<string, ManagerEventSnapshot>;
}

export interface ManagerData {
  updatedAt: string;
  id: number;
  teamName: string;
  managerName: string;
  favouriteTeamId: number | null;
  overallPoints: number;
  overallRank: number | null;
  overallRankPercentage: string | null;
  eventPoints: number;
  currentEvent: number | null;
  activeChip: string | null;
  bank: number;
  teamValue: number;
  pointsOnBench: number;
  currentAutomaticSubs?: ManagerAutomaticSub[];
  picks: ManagerPick[];
  chips: ManagerChip[];
  history: ManagerHistoryRow[];
  transfers?: ManagerTransferRow[];
  leagues: ManagerLeague[];
}

export interface MilestoneSquadPlayer {
  playerId: number;
  webName: string;
  teamShort: string;
  position: PositionId;
  role: 'starter' | 'bench';
  isCaptain: boolean;
  isViceCaptain: boolean;
  totalPoints: number;
}

export interface MilestoneTopLeague {
  id: number;
  name: string;
  rank: number | null;
  rankCount: number | null;
  leagueType: string;
}

export interface MilestoneRankPoint {
  event: number;
  rank: number;
  points: number;
}

export interface SeasonSummaryRankSwing {
  event: number;
  fromRank: number;
  toRank: number;
  delta: number;
}

export interface SeasonSummaryStreak {
  count: number;
  fromEvent: number;
  toEvent: number;
}

export interface SeasonSummaryContributor {
  playerId: number;
  webName: string;
  teamShort: string;
  position: PositionId;
  points: number;
  rawPoints: number;
  starts: number;
  captainStarts: number;
}

export interface SeasonSummaryChipResult {
  name: string;
  event: number;
  points: number;
  eventRank: number | null;
  rankDelta: number | null;
}

export interface SeasonSummaryPositionRow {
  position: PositionId;
  points: number;
  starts: number;
  sharePercent: number;
}

export interface SeasonReviewSummary {
  eventsAnalyzed: number;
  arrows: {
    green: number;
    red: number;
    biggestClimb: SeasonSummaryRankSwing | null;
    biggestDrop: SeasonSummaryRankSwing | null;
    bestGreenStreak: SeasonSummaryStreak | null;
    worstRedStreak: SeasonSummaryStreak | null;
  };
  halves: {
    firstHalfEvents: number;
    firstHalfPoints: number;
    firstHalfAvg: number;
    secondHalfEvents: number;
    secondHalfPoints: number;
    secondHalfAvg: number;
  };
  captaincy: {
    totalPoints: number;
    sharePercent: number;
    avgPoints: number;
    hitsCount: number;
    blanksCount: number;
    bestCaptain: {
      playerId: number;
      webName: string;
      teamShort: string;
      position: PositionId;
      event: number;
      points: number;
      multiplier: number;
    } | null;
    worstCaptain: {
      playerId: number;
      webName: string;
      teamShort: string;
      position: PositionId;
      event: number;
      points: number;
      multiplier: number;
    } | null;
    missedPoints: number;
    biggestMiss: {
      event: number;
      chosenName: string;
      chosenPts: number;
      bestName: string;
      bestPts: number;
      diff: number;
    } | null;
  } | null;
  bench: {
    totalPoints: number;
    avgPoints: number;
    over10Rounds: number;
    worstRound: {
      event: number;
      points: number;
      topPlayerName: string | null;
      topPlayerTeam: string | null;
      topPlayerPoints: number | null;
    } | null;
    autoSubsCount: number;
    autoSubsPoints: number;
  };
  transfers: {
    total: number;
    totalHits: number;
    hitRoundsCount: number;
    zeroTransferRounds: number;
    worstHitRound: {
      event: number;
      transfers: number;
      cost: number;
      points: number;
    } | null;
  };
  chips: SeasonSummaryChipResult[];
  topContributors: SeasonSummaryContributor[];
  mostSelectedPlayer: SeasonSummaryContributor | null;
  singleGwHero: {
    playerId: number;
    webName: string;
    teamShort: string;
    position: PositionId;
    event: number;
    points: number;
    rawPoints: number;
    isCaptain: boolean;
  } | null;
  positionBreakdown: SeasonSummaryPositionRow[];
}

export interface SeasonMilestone {
  season: string;
  detailLevel: 'full' | 'summary';
  finished: boolean;
  managerId: number | null;
  teamName: string;
  managerName: string;
  totalPoints: number;
  finalRank: number | null;
  rankPercentage: string | null;
  bestOverallRank: number | null;
  bestOverallRankEvent: number | null;
  bestEventPoints: number | null;
  bestEvent: number | null;
  worstEventPoints: number | null;
  worstEvent: number | null;
  avgEventPoints: number | null;
  finalTeamValue: number | null;
  finalBank: number | null;
  totalTransfers: number | null;
  totalTransferHits: number | null;
  totalBenchPoints: number | null;
  eventsPlayed: number | null;
  chips: ManagerChip[];
  topLeagues: MilestoneTopLeague[];
  finalSquad: MilestoneSquadPlayer[];
  rankCurve: MilestoneRankPoint[];
  seasonSummary?: SeasonReviewSummary | null;
  hasSeasonArchive: boolean;
  updatedAt: string;
}

export interface MilestonesData {
  updatedAt: string;
  managerName: string;
  latestTeamName: string;
  seasons: SeasonMilestone[];
}

export interface TeamFixtureCell {
  fixtureId: number;
  event: number;
  opponentId: number;
  opponentShort: string;
  opponentName: string;
  isHome: boolean;
  difficulty: number;
  difficultyForm: number;
  difficultySeason: number;
  kickoffTime: string | null;
  finished: boolean;
  goalsFor: number | null;
  goalsAgainst: number | null;
}
