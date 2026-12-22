export type DataSource = 'live' | 'mock-fallback';

export type DataStatus = 'ok' | 'offseason_fallback' | 'api_error_fallback';

export type PositionId = 1 | 2 | 3 | 4;

export type MomentumDirection = 'rise' | 'fall' | 'stable';

export interface DataMeta {
  updatedAt: string;
  source: DataSource;
  status: DataStatus;
  statusMessage: string;
  season: string;
  currentEvent: number | null;
  nextEvent: number | null;
  totalPlayers: number;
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
}

export type TabId = 'prices' | 'stats' | 'fixtures' | 'squad';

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
}

export interface SeasonsIndex {
  defaultSeason: string;
  updatedAt: string;
  seasons: SeasonOption[];
}

export interface ManagerPick {
  playerId: number;
  slot: number;
  multiplier: number;
  isCaptain: boolean;
  isViceCaptain: boolean;
  role: 'starter' | 'bench';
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
  picks: ManagerPick[];
  chips: ManagerChip[];
  history: ManagerHistoryRow[];
  leagues: ManagerLeague[];
}

export interface TeamFixtureCell {
  fixtureId: number;
  event: number;
  opponentId: number;
  opponentShort: string;
  opponentName: string;
  isHome: boolean;
  difficulty: number;
  kickoffTime: string | null;
}
