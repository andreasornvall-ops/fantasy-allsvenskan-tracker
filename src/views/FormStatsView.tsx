import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  FileSpreadsheet,
  LayoutGrid,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { CustomMetricsState, Player, PositionId, Team } from '../types';
import {
  POSITION_BADGE_CLASS,
  POSITION_SHORT,
  formatNumber,
  formatPrice,
  formatPriceShort,
} from '../utils/format';
import { buildSampleCustomCsv, importCustomStats } from '../utils/customStats';
import { PlayerStatusBadge } from '../components/PlayerStatusBadge';
import { TrackActions } from '../components/TrackActions';

interface Props {
  players: Player[];
  teams: Team[];
  squadIds: Set<number>;
  watchlistIds: Set<number>;
  customMetrics: CustomMetricsState | null;
  onSetCustomMetrics: (state: CustomMetricsState | null) => void;
  onToggleSquad: (id: number) => void;
  onToggleWatchlist: (id: number) => void;
}

type SortDir = 'asc' | 'desc';
type StatCategory = 'overview' | 'attack' | 'defense' | 'value';

interface ColumnDef {
  key: string;
  label: string;
  title?: string;
  render: (p: Player) => React.ReactNode;
}

const STAT_CATEGORIES: {
  id: StatCategory;
  label: string;
  mobileLabel: string;
  defaultSort: string;
}[] = [
  { id: 'overview', label: 'Översikt', mobileLabel: 'Översikt', defaultSort: 'form' },
  { id: 'attack', label: 'Offensiv', mobileLabel: 'Offensiv', defaultSort: 'keyPasses' },
  { id: 'defense', label: 'Defensiv', mobileLabel: 'Defensiv', defaultSort: 'cbi' },
  { id: 'value', label: 'Bonus & Värde', mobileLabel: 'Bonus', defaultSort: 'pointsPer90' },
];

export function FormStatsView({
  players,
  teams,
  squadIds,
  watchlistIds,
  customMetrics,
  onSetCustomMetrics,
  onToggleSquad,
  onToggleWatchlist,
}: Props) {
  const [statCategory, setStatCategory] = useState<StatCategory>('overview');
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState<PositionId | 'all'>('all');
  const [teamFilter, setTeamFilter] = useState<number | 'all'>('all');
  const [maxPriceMkr, setMaxPriceMkr] = useState<number>(15);
  const [minMinutes, setMinMinutes] = useState<number>(0);
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [sortKey, setSortKey] = useState<string>('form');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [mobileViewMode, setMobileViewMode] = useState<'cards' | 'table'>('cards');
  const [mobileLimit, setMobileLimit] = useState(50);

  const [showImport, setShowImport] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const maxPossiblePrice = useMemo(() => {
    const highest = players.reduce((max, p) => Math.max(max, p.nowCost), 120);
    return Math.ceil(highest / 5) * 0.5;
  }, [players]);

  const activeExtraFiltersCount =
    (teamFilter !== 'all' ? 1 : 0) +
    (maxPriceMkr < Math.max(12, maxPossiblePrice) ? 1 : 0) +
    (minMinutes > 0 ? 1 : 0) +
    (onlyAvailable ? 1 : 0);

  const handleCategoryChange = (cat: StatCategory) => {
    setStatCategory(cat);
    const found = STAT_CATEGORIES.find((c) => c.id === cat);
    if (found) {
      setSortKey(found.defaultSort);
      setSortDir('desc');
    }
  };

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'webName' || key === 'nowCost' || key === 'goalsConceded' ? 'asc' : 'desc');
    }
  };

  const handleImportText = (rawText: string, sourceName: string) => {
    try {
      setImportError(null);
      const result = importCustomStats(rawText, sourceName, players, teams);
      onSetCustomMetrics(result);
      setPasteText('');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Kunde inte importera filen.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    handleImportText(text, file.name);
    e.target.value = '';
  };

  const columnsByCategory = useMemo<Record<StatCategory, ColumnDef[]>>(
    () => ({
      overview: [
        {
          key: 'nowCost',
          label: 'Pris',
          render: (p) => <span className="font-semibold text-white">{formatPriceShort(p.nowCost)}</span>,
        },
        {
          key: 'form',
          label: 'Form',
          render: (p) => (
            <span
              className={`inline-block rounded-md px-1.5 py-0.5 text-xs font-bold ${
                p.form >= 6.5
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : p.form >= 4.5
                    ? 'bg-slate-800 text-slate-200'
                    : 'bg-rose-500/15 text-rose-300'
              }`}
            >
              {formatNumber(p.form, 1)}
            </span>
          ),
        },
        {
          key: 'totalPoints',
          label: 'Poäng',
          render: (p) => <span className="font-bold text-white">{p.totalPoints}</span>,
        },
        {
          key: 'valueSeason',
          label: 'P/Mkr',
          title: 'Totalpoäng per miljon kronor',
          render: (p) => <span className="text-emerald-300 font-medium">{formatNumber(p.valueSeason, 1)}</span>,
        },
        {
          key: 'pointsPer90',
          label: 'P/90',
          title: 'Poäng per 90 spelade minuter (minst 90 min)',
          render: (p) => <span className="text-sky-300 font-medium">{formatNumber(p.pointsPer90 ?? 0, 2)}</span>,
        },
        {
          key: 'selectedByPercent',
          label: 'Äg %',
          render: (p) => <span className="text-slate-300">{formatNumber(p.selectedByPercent, 1)}%</span>,
        },
        {
          key: 'minutes',
          label: 'Min',
          render: (p) => <span className="text-slate-300">{p.minutes}</span>,
        },
        {
          key: 'goalContrib',
          label: 'M / A',
          render: (p) => (
            <span className="text-slate-200 whitespace-nowrap">
              {p.goalsScored} / {p.assists}
            </span>
          ),
        },
      ],
      attack: [
        {
          key: 'nowCost',
          label: 'Pris',
          render: (p) => <span className="font-semibold text-white">{formatPriceShort(p.nowCost)}</span>,
        },
        {
          key: 'goalsScored',
          label: 'Mål',
          render: (p) => <span className="font-bold text-white">{p.goalsScored}</span>,
        },
        {
          key: 'assists',
          label: 'Assist',
          render: (p) => <span className="font-bold text-emerald-300">{p.assists}</span>,
        },
        {
          key: 'giPer90',
          label: 'M+A/90',
          title: 'Mål + Assist per 90 minuter',
          render: (p) => <span className="font-semibold text-sky-300">{formatNumber(p.giPer90 ?? 0, 2)}</span>,
        },
        {
          key: 'keyPasses',
          label: 'Nyckelpass',
          title: 'Totalt antal nyckelpassningar (Opta)',
          render: (p) => <span className="font-bold text-amber-300">{p.keyPasses ?? 0}</span>,
        },
        {
          key: 'keyPassesPer90',
          label: 'NP/90',
          title: 'Nyckelpassningar per 90 minuter',
          render: (p) => <span className="text-slate-200">{formatNumber(p.keyPassesPer90 ?? 0, 2)}</span>,
        },
        {
          key: 'attackingBonus',
          label: 'Off. bonus',
          title: 'Offensiv bonuspoäng i Fantasy Allsvenskan',
          render: (p) => <span className="font-semibold text-emerald-300">{p.attackingBonus ?? 0}</span>,
        },
        {
          key: 'winningGoals',
          label: 'Matchv.',
          title: 'Matchvinnande mål',
          render: (p) => <span className="text-slate-300">{p.winningGoals ?? 0}</span>,
        },
      ],
      defense: [
        {
          key: 'nowCost',
          label: 'Pris',
          render: (p) => <span className="font-semibold text-white">{formatPriceShort(p.nowCost)}</span>,
        },
        {
          key: 'cleanSheets',
          label: 'Nollor',
          title: 'Hållna nollor (Clean Sheets)',
          render: (p) => <span className="font-bold text-emerald-300">{p.cleanSheets}</span>,
        },
        {
          key: 'goalsConceded',
          label: 'Insl.',
          title: 'Insläppta mål på planen',
          render: (p) => <span className="text-slate-300">{p.goalsConceded}</span>,
        },
        {
          key: 'cbi',
          label: 'CBI',
          title: 'Rensningar, blockeringar & brytningar (Opta)',
          render: (p) => <span className="font-bold text-sky-300">{p.cbi ?? 0}</span>,
        },
        {
          key: 'cbiPer90',
          label: 'CBI/90',
          title: 'CBI per 90 minuter',
          render: (p) => <span className="text-slate-200">{formatNumber(p.cbiPer90 ?? 0, 1)}</span>,
        },
        {
          key: 'defendingBonus',
          label: 'Def. bonus',
          title: 'Defensiv bonuspoäng i Fantasy Allsvenskan',
          render: (p) => <span className="font-bold text-emerald-300">{p.defendingBonus ?? 0}</span>,
        },
        {
          key: 'saves',
          label: 'Räddn.',
          title: 'Räddningar (målvakt)',
          render: (p) => <span className="text-amber-300">{p.saves}</span>,
        },
        {
          key: 'cards',
          label: 'G / R',
          title: 'Gula / Röda kort',
          render: (p) => (
            <span className="text-slate-300 whitespace-nowrap">
              {p.yellowCards} / {p.redCards}
            </span>
          ),
        },
      ],
      value: [
        {
          key: 'nowCost',
          label: 'Pris',
          render: (p) => <span className="font-semibold text-white">{formatPriceShort(p.nowCost)}</span>,
        },
        {
          key: 'totalPoints',
          label: 'Poäng',
          render: (p) => <span className="font-bold text-white">{p.totalPoints}</span>,
        },
        {
          key: 'pointsPerGame',
          label: 'P/match',
          render: (p) => <span className="font-semibold text-slate-200">{formatNumber(p.pointsPerGame, 1)}</span>,
        },
        {
          key: 'pointsPer90',
          label: 'P/90',
          render: (p) => <span className="font-bold text-sky-300">{formatNumber(p.pointsPer90 ?? 0, 2)}</span>,
        },
        {
          key: 'valueSeason',
          label: 'P/Mkr',
          render: (p) => <span className="font-bold text-emerald-300">{formatNumber(p.valueSeason, 1)}</span>,
        },
        {
          key: 'attackingBonus',
          label: 'Off. B',
          title: 'Offensiv bonus',
          render: (p) => <span className="text-emerald-300">{p.attackingBonus ?? 0}</span>,
        },
        {
          key: 'defendingBonus',
          label: 'Def. B',
          title: 'Defensiv bonus',
          render: (p) => <span className="text-sky-300">{p.defendingBonus ?? 0}</span>,
        },
        {
          key: 'dreamteamCount',
          label: 'Veck. lag',
          title: 'Antal gånger i Veckans lag',
          render: (p) => <span className="font-semibold text-amber-300">{p.dreamteamCount ?? 0}</span>,
        },
      ],
    }),
    [],
  );

  const activeColumns = columnsByCategory[statCategory];

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const maxCostInt = Math.round(maxPriceMkr * 10);

    const list = players.filter((p) => {
      if (position !== 'all' && p.position !== position) return false;
      if (teamFilter !== 'all' && p.teamId !== teamFilter) return false;
      if (p.nowCost > maxCostInt) return false;
      if (p.minutes < minMinutes) return false;
      if (onlyAvailable && p.status !== 'a') return false;
      if (q) {
        const team = teamById.get(p.teamId);
        const hay = `${p.webName} ${p.firstName} ${p.secondName} ${team?.name ?? ''} ${team?.shortName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const getVal = (p: Player, key: string): number | string => {
      if (key.startsWith('custom:')) {
        const col = key.slice('custom:'.length);
        const v = customMetrics?.byPlayerId[p.id]?.[col];
        return v ?? -999999;
      }
      switch (key) {
        case 'webName':
          return p.webName.toLowerCase();
        case 'nowCost':
          return p.nowCost;
        case 'form':
          return p.form;
        case 'totalPoints':
          return p.totalPoints;
        case 'pointsPerGame':
          return p.pointsPerGame;
        case 'pointsPer90':
          return p.pointsPer90 ?? 0;
        case 'valueSeason':
          return p.valueSeason;
        case 'selectedByPercent':
          return p.selectedByPercent;
        case 'minutes':
          return p.minutes;
        case 'goalsScored':
          return p.goalsScored;
        case 'assists':
          return p.assists;
        case 'goalContrib':
          return p.goalsScored * 100 + p.assists;
        case 'giPer90':
          return p.giPer90 ?? 0;
        case 'keyPasses':
          return p.keyPasses ?? 0;
        case 'keyPassesPer90':
          return p.keyPassesPer90 ?? 0;
        case 'attackingBonus':
          return p.attackingBonus ?? 0;
        case 'defendingBonus':
          return p.defendingBonus ?? 0;
        case 'winningGoals':
          return p.winningGoals ?? 0;
        case 'cleanSheets':
          return p.cleanSheets;
        case 'goalsConceded':
          return p.goalsConceded;
        case 'cbi':
          return p.cbi ?? 0;
        case 'cbiPer90':
          return p.cbiPer90 ?? 0;
        case 'saves':
          return p.saves;
        case 'cards':
          return p.redCards * 10 + p.yellowCards;
        case 'dreamteamCount':
          return p.dreamteamCount ?? 0;
        default:
          return p.form;
      }
    };

    return [...list].sort((a, b) => {
      const av = getVal(a, sortKey);
      const bv = getVal(b, sortKey);
      if (typeof av === 'string' && typeof bv === 'string') {
        return sortDir === 'asc' ? av.localeCompare(bv, 'sv') : bv.localeCompare(av, 'sv');
      }
      const diff = Number(av) - Number(bv);
      return sortDir === 'asc' ? diff : -diff;
    });
  }, [
    players,
    search,
    position,
    teamFilter,
    maxPriceMkr,
    minMinutes,
    onlyAvailable,
    sortKey,
    sortDir,
    teamById,
    customMetrics,
  ]);

  const SortIcon = ({ col }: { col: string }) => {
    if (sortKey !== col) return <ArrowUpDown className="h-3 w-3 opacity-40" />;
    return sortDir === 'desc' ? (
      <ArrowDown className="h-3 w-3 text-emerald-400" />
    ) : (
      <ArrowUp className="h-3 w-3 text-emerald-400" />
    );
  };

  const renderMobilePrimaryStats = (p: Player) => {
    if (statCategory === 'attack') {
      return [
        { label: 'Mål', val: String(p.goalsScored), cls: 'text-white font-extrabold' },
        { label: 'Assist', val: String(p.assists), cls: 'text-emerald-300 font-extrabold' },
        { label: 'Nyckelpass', val: String(p.keyPasses ?? 0), cls: 'text-amber-300 font-extrabold' },
        { label: 'Off. B', val: String(p.attackingBonus ?? 0), cls: 'text-sky-300 font-bold' },
      ];
    }
    if (statCategory === 'defense') {
      return [
        { label: 'Nollor', val: String(p.cleanSheets), cls: 'text-emerald-300 font-extrabold' },
        { label: 'CBI', val: String(p.cbi ?? 0), cls: 'text-sky-300 font-extrabold' },
        { label: 'Def. B', val: String(p.defendingBonus ?? 0), cls: 'text-emerald-300 font-bold' },
        { label: 'Räddn.', val: String(p.saves), cls: 'text-amber-300 font-bold' },
      ];
    }
    if (statCategory === 'value') {
      return [
        { label: 'Poäng', val: String(p.totalPoints), cls: 'text-white font-extrabold' },
        { label: 'P/90', val: formatNumber(p.pointsPer90 ?? 0, 2), cls: 'text-sky-300 font-extrabold' },
        { label: 'P/Mkr', val: formatNumber(p.valueSeason, 1), cls: 'text-emerald-300 font-bold' },
        {
          label: 'Bonus',
          val: String((p.attackingBonus ?? 0) + (p.defendingBonus ?? 0)),
          cls: 'text-amber-300 font-bold',
        },
      ];
    }
    return [
      { label: 'Pris', val: formatPrice(p.nowCost).replace(' Mkr', ''), cls: 'text-white font-bold' },
      {
        label: 'Form',
        val: formatNumber(p.form, 1),
        cls:
          p.form >= 6.5
            ? 'text-emerald-300 font-extrabold'
            : p.form >= 4.5
              ? 'text-slate-100 font-bold'
              : 'text-rose-300 font-bold',
      },
      { label: 'Poäng', val: String(p.totalPoints), cls: 'text-white font-extrabold' },
      { label: 'P/Mkr', val: formatNumber(p.valueSeason, 1), cls: 'text-emerald-300 font-bold' },
    ];
  };

  const renderMobileSecondaryStats = (p: Player) => {
    if (statCategory === 'attack') {
      return [
        `Pris: ${formatPriceShort(p.nowCost)}`,
        `M+A/90: ${formatNumber(p.giPer90 ?? 0, 2)}`,
        `NP/90: ${formatNumber(p.keyPassesPer90 ?? 0, 2)}`,
        `Matchv: ${p.winningGoals ?? 0}`,
      ];
    }
    if (statCategory === 'defense') {
      return [
        `Pris: ${formatPriceShort(p.nowCost)}`,
        `CBI/90: ${formatNumber(p.cbiPer90 ?? 0, 1)}`,
        `Insl: ${p.goalsConceded}`,
        `Kort: ${p.yellowCards}/${p.redCards}`,
      ];
    }
    if (statCategory === 'value') {
      return [
        `Pris: ${formatPriceShort(p.nowCost)}`,
        `P/match: ${formatNumber(p.pointsPerGame, 1)}`,
        `Off/Def: ${p.attackingBonus ?? 0}/${p.defendingBonus ?? 0}`,
        `Veck. lag: ${p.dreamteamCount ?? 0}`,
      ];
    }
    return [
      `P/90: ${formatNumber(p.pointsPer90 ?? 0, 2)}`,
      `Äg: ${formatNumber(p.selectedByPercent, 1)}%`,
      `Min: ${p.minutes}`,
      `M/A: ${p.goalsScored}/${p.assists}`,
    ];
  };

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* Stat Category Tabs */}
      <div className="grid grid-cols-4 gap-1 rounded-2xl border border-slate-800 bg-[#111a2e] p-1">
        {STAT_CATEGORIES.map(({ id, label, mobileLabel }) => (
          <button
            key={id}
            type="button"
            onClick={() => handleCategoryChange(id)}
            className={`rounded-xl py-2 px-1.5 text-[11px] sm:text-xs font-bold transition-colors truncate ${
              statCategory === id
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
            }`}
          >
            <span className="sm:hidden">{mobileLabel}</span>
            <span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>

      {/* Filters Bar */}
      <div className="rounded-2xl border border-slate-800 bg-[#111a2e] p-3 sm:p-4 space-y-2.5 sm:space-y-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          {/* Search + Mobile Filter Toggle */}
          <div className="flex items-center gap-2 flex-1">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Sök spelare eller lag..."
                className="w-full h-10 rounded-xl border border-slate-700/80 bg-slate-900/90 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowMobileFilters((v) => !v)}
              className={`md:hidden inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold shrink-0 transition-colors ${
                showMobileFilters || activeExtraFiltersCount > 0
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700/80 bg-slate-900 text-slate-300'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filter</span>
              {activeExtraFiltersCount > 0 && (
                <span className="rounded-full bg-emerald-500 px-1.5 text-[10px] font-bold text-slate-950">
                  {activeExtraFiltersCount}
                </span>
              )}
            </button>
          </div>

          {/* Position Pills */}
          <div className="grid grid-cols-5 sm:flex items-center gap-1">
            {(['all', 1, 2, 3, 4] as const).map((pos) => (
              <button
                key={pos}
                type="button"
                onClick={() => setPosition(pos)}
                className={`rounded-lg py-2 sm:px-3 sm:py-1.5 text-xs font-semibold transition-colors text-center ${
                  position === pos
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {pos === 'all' ? 'Alla' : POSITION_SHORT[pos]}
              </button>
            ))}
          </div>
        </div>

        {/* Extra Filters (Always visible on md+, collapsible on mobile) */}
        <div
          className={`${
            showMobileFilters ? 'flex' : 'hidden md:flex'
          } flex-wrap items-center gap-2.5 pt-1 border-t border-slate-800/70 md:border-t-0`}
        >
          {/* Team Select */}
          <select
            aria-label="Filtrera på lag"
            value={teamFilter === 'all' ? 'all' : String(teamFilter)}
            onChange={(e) =>
              setTeamFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
            }
            className="flex-1 sm:flex-none h-9 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 text-xs font-medium text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            <option value="all">Alla lag ({teams.length})</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          {/* Min Minutes Filter */}
          <select
            aria-label="Minsta antal minuter"
            value={minMinutes}
            onChange={(e) => setMinMinutes(Number(e.target.value))}
            className="h-9 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 text-xs font-medium text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            <option value={0}>Alla min</option>
            <option value={270}>≥ 270 min</option>
            <option value={450}>≥ 450 min</option>
            <option value={900}>≥ 900 min</option>
            <option value={1350}>≥ 1 350 min</option>
          </select>

          {/* Max Price */}
          <label className="w-full sm:w-auto inline-flex items-center justify-between sm:justify-start gap-2 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-xs text-slate-300">
            <span>Maxpris:</span>
            <input
              type="range"
              min={4.5}
              max={Math.max(12, maxPossiblePrice)}
              step={0.5}
              value={maxPriceMkr}
              onChange={(e) => setMaxPriceMkr(Number(e.target.value))}
              className="flex-1 sm:w-24 accent-emerald-500"
            />
            <span className="font-bold text-white tabular-nums w-16 text-right">
              {maxPriceMkr >= Math.max(12, maxPossiblePrice)
                ? 'Alla'
                : `≤ ${maxPriceMkr.toFixed(1).replace('.', ',')} Mkr`}
            </span>
          </label>

          {/* Available only */}
          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none py-1">
            <input
              type="checkbox"
              checked={onlyAvailable}
              onChange={(e) => setOnlyAvailable(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-emerald-500"
            />
            <span>Endast spelklara</span>
          </label>

          {/* Import CSV/JSON button */}
          <button
            type="button"
            onClick={() => setShowImport((v) => !v)}
            className={`ml-auto inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              customMetrics
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-700 bg-slate-800/80 text-slate-200 hover:border-emerald-500/40'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>
              {customMetrics
                ? `Egen data (${customMetrics.columns.length})`
                : 'Importera xG / CSV'}
            </span>
          </button>
        </div>

        {/* Collapsible CSV/JSON Import Panel */}
        {showImport && (
          <div className="mt-2 rounded-xl border border-slate-700/80 bg-slate-950/70 p-3.5 sm:p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Importera egen statistik (t.ex. FotMob xG, xA, xT, TiB)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Ladda upp eller klistra in CSV eller JSON. Sparas lokalt i webbläsaren och matchas
                  mot spelarnamn.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImport(false)}
                aria-label="Stäng importpanel"
                className="text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.json,.txt,.tsv"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 transition-colors"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Välj fil</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  handleImportText(buildSampleCustomCsv(players, teams), 'exempel-xg-xt.csv')
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition-colors"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                <span>Ladda exempeldata (xG, xA, xT, TiB)</span>
              </button>

              {customMetrics && (
                <button
                  type="button"
                  onClick={() => onSetCustomMetrics(null)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Rensa</span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              <textarea
                rows={3}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'Eller klistra in CSV/JSON direkt, t.ex:\nSpelare;Lag;xG;xA;xT;TiB\nHegland;DIF;6.8;4.1;4.92;42'}
                className="w-full rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-xs font-mono text-slate-200 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              {pasteText.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => handleImportText(pasteText, 'inklistrad-data')}
                  className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-slate-700"
                >
                  Importera inklistrad text
                </button>
              )}
            </div>

            {importError && (
              <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {importError}
              </p>
            )}

            {customMetrics && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200 space-y-1">
                <p>
                  <strong>{customMetrics.sourceName}:</strong> Matchade{' '}
                  <strong>
                    {customMetrics.matchedCount} av {customMetrics.totalRows}
                  </strong>{' '}
                  spelare • Kolumner: {customMetrics.columns.join(', ')}
                </p>
                {customMetrics.unmatchedNames.length > 0 && (
                  <p className="text-amber-300">
                    Ej matchade: {customMetrics.unmatchedNames.join(', ')}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Results count + Mobile Sort & View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 px-0.5">
        <span>
          Visar <strong className="text-slate-200">{filteredPlayers.length}</strong> av{' '}
          {players.length} spelare
        </span>

        {/* Mobile Sort Dropdown + Cards/Table Toggle */}
        <div className="flex md:hidden items-center gap-1.5">
          <select
            aria-label="Sortera spelare"
            value={sortKey}
            onChange={(e) => {
              const next = e.target.value;
              setSortKey(next);
              setSortDir(
                next === 'webName' || next === 'nowCost' || next === 'goalsConceded'
                  ? 'asc'
                  : 'desc',
              );
            }}
            className="h-8 rounded-lg border border-slate-700/80 bg-slate-900 px-2 text-xs font-semibold text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            {activeColumns.map((col) => (
              <option key={col.key} value={col.key}>
                Sortera: {col.label}
              </option>
            ))}
            {customMetrics?.columns.map((col) => (
              <option key={col} value={`custom:${col}`}>
                Sortera: {col}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
            aria-label="Ändra sorteringsriktning"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900 text-emerald-400"
          >
            {sortDir === 'desc' ? (
              <ArrowDown className="h-3.5 w-3.5" />
            ) : (
              <ArrowUp className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileViewMode((m) => (m === 'cards' ? 'table' : 'cards'))}
            aria-label={mobileViewMode === 'cards' ? 'Byt till tabellvy' : 'Byt till kortvy'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-900 text-slate-300"
          >
            {mobileViewMode === 'cards' ? (
              <Table2 className="h-3.5 w-3.5" />
            ) : (
              <LayoutGrid className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        <span className="hidden md:inline">
          Opta-statistik från Fantasy Allsvenskan • Klicka på kolumn för att sortera
        </span>
      </div>

      {/* Mobile Native Card List (Default on < md) */}
      {mobileViewMode === 'cards' && (
        <div className="md:hidden space-y-2.5">
          {filteredPlayers.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#111a2e] p-8 text-center text-sm text-slate-400">
              Inga spelare matchade dina filter.
            </div>
          ) : (
            <>
              {filteredPlayers.slice(0, mobileLimit).map((p) => {
                const team = teamById.get(p.teamId);
                const customRow = customMetrics?.byPlayerId[p.id];
                const primaryStats = renderMobilePrimaryStats(p);
                const secondaryStats = renderMobileSecondaryStats(p);

                return (
                  <div
                    key={p.id}
                    className="rounded-2xl border border-slate-800 bg-[#111a2e] p-3 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}
                          >
                            {POSITION_SHORT[p.position]}
                          </span>
                          <span className="font-bold text-sm text-white truncate">
                            {p.webName}
                          </span>
                          <span className="text-xs text-slate-400">{team?.shortName}</span>
                          <PlayerStatusBadge player={p} compact />
                        </div>
                      </div>
                      <TrackActions
                        inSquad={squadIds.has(p.id)}
                        inWatchlist={watchlistIds.has(p.id)}
                        onToggleSquad={() => onToggleSquad(p.id)}
                        onToggleWatchlist={() => onToggleWatchlist(p.id)}
                      />
                    </div>

                    {/* Primary 4-stat grid */}
                    <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-slate-950/60 border border-slate-800/80 p-2 text-center tabular-nums">
                      {primaryStats.map((st) => (
                        <div key={st.label}>
                          <div className="text-[10px] text-slate-400">{st.label}</div>
                          <div className={`text-xs ${st.cls}`}>{st.val}</div>
                        </div>
                      ))}
                    </div>

                    {/* Secondary compact stats + Custom imported metrics */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 tabular-nums">
                      {secondaryStats.map((item) => (
                        <span key={item}>{item}</span>
                      ))}
                      {customMetrics?.columns.map((col) => {
                        const val = customRow?.[col];
                        if (val === undefined || val === '') return null;
                        return (
                          <span key={col} className="font-semibold text-amber-300">
                            {col}:{' '}
                            {typeof val === 'number'
                              ? formatNumber(val, Number.isInteger(val) ? 0 : 2)
                              : val}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {filteredPlayers.length > mobileLimit && (
                <button
                  type="button"
                  onClick={() => setMobileLimit((n) => n + 80)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-bold text-emerald-300 hover:bg-slate-800"
                >
                  Visa fler ({filteredPlayers.length - mobileLimit} kvar)
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* Desktop Table (and Optional Mobile Table Mode) */}
      <div
        className={`${
          mobileViewMode === 'table' ? 'block' : 'hidden md:block'
        } rounded-2xl border border-slate-800 bg-[#111a2e] overflow-hidden`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-slate-900/80 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="sticky left-0 z-10 bg-slate-900 px-3.5 py-3 min-w-[165px]">
                  <button
                    type="button"
                    onClick={() => handleSort('webName')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    <span>Spelare</span>
                    <SortIcon col="webName" />
                  </button>
                </th>
                {activeColumns.map((col) => (
                  <th key={col.key} title={col.title} className="px-2.5 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort(col.key)}
                      className="inline-flex items-center gap-1 hover:text-white"
                    >
                      <span>{col.label}</span>
                      <SortIcon col={col.key} />
                    </button>
                  </th>
                ))}
                {customMetrics?.columns.map((col) => (
                  <th key={col} className="px-2.5 py-3 text-right text-amber-300">
                    <button
                      type="button"
                      onClick={() => handleSort(`custom:${col}`)}
                      className="inline-flex items-center gap-1 hover:text-amber-200"
                    >
                      <span>{col}</span>
                      <SortIcon col={`custom:${col}`} />
                    </button>
                  </th>
                ))}
                <th className="px-3 py-3 text-right">Bevaka</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-sm">
              {filteredPlayers.length === 0 ? (
                <tr>
                  <td
                    colSpan={activeColumns.length + 2 + (customMetrics?.columns.length ?? 0)}
                    className="px-4 py-10 text-center text-slate-400"
                  >
                    Inga spelare matchade dina filter. Prova att höja maxpriset eller rensa
                    sökningen.
                  </td>
                </tr>
              ) : (
                filteredPlayers.map((p) => {
                  const team = teamById.get(p.teamId);
                  const customRow = customMetrics?.byPlayerId[p.id];
                  return (
                    <tr key={p.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="sticky left-0 z-10 bg-[#111a2e] px-3.5 py-2.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${POSITION_BADGE_CLASS[p.position]}`}
                          >
                            {POSITION_SHORT[p.position]}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-white truncate max-w-[130px] sm:max-w-none">
                                {p.webName}
                              </span>
                              <PlayerStatusBadge player={p} compact />
                            </div>
                            <div className="text-[11px] text-slate-400">{team?.shortName}</div>
                          </div>
                        </div>
                      </td>
                      {activeColumns.map((col) => (
                        <td
                          key={col.key}
                          className="px-2.5 py-2.5 text-right tabular-nums whitespace-nowrap"
                        >
                          {col.render(p)}
                        </td>
                      ))}
                      {customMetrics?.columns.map((col) => {
                        const val = customRow?.[col];
                        return (
                          <td
                            key={col}
                            className="px-2.5 py-2.5 text-right font-medium text-amber-200 tabular-nums"
                          >
                            {val === undefined || val === ''
                              ? '–'
                              : typeof val === 'number'
                                ? formatNumber(val, Number.isInteger(val) ? 0 : 2)
                                : val}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2.5 text-right">
                        <TrackActions
                          inSquad={squadIds.has(p.id)}
                          inWatchlist={watchlistIds.has(p.id)}
                          onToggleSquad={() => onToggleSquad(p.id)}
                          onToggleWatchlist={() => onToggleWatchlist(p.id)}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
