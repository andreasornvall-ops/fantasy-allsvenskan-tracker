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
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState<PositionId | 'all'>('all');
  const [teamFilter, setTeamFilter] = useState<number | 'all'>('all');
  const [maxPriceMkr, setMaxPriceMkr] = useState<number>(15);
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
    (onlyAvailable ? 1 : 0);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'webName' || key === 'nowCost' ? 'asc' : 'desc');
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

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const maxCostInt = Math.round(maxPriceMkr * 10);

    const list = players.filter((p) => {
      if (position !== 'all' && p.position !== position) return false;
      if (teamFilter !== 'all' && p.teamId !== teamFilter) return false;
      if (p.nowCost > maxCostInt) return false;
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
        case 'valueSeason':
          return p.valueSeason;
        case 'selectedByPercent':
          return p.selectedByPercent;
        case 'minutes':
          return p.minutes;
        case 'goalContrib':
          return p.goalsScored * 100 + p.assists;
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

  return (
    <div className="space-y-3.5 sm:space-y-4">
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

          {/* Position Pills (Full-width grid on mobile) */}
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
                : 'Importera CSV / JSON'}
            </span>
          </button>
        </div>

        {/* Collapsible CSV/JSON Import Panel */}
        {showImport && (
          <div className="mt-2 rounded-xl border border-slate-700/80 bg-slate-950/70 p-3.5 sm:p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Importera egen statistik (xG, xGA, xT, TiB m.m.)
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
                placeholder={'Eller klistra in CSV/JSON direkt, t.ex:\nSpelare;Lag;xG;xT;TiB\nHegland;DIF;6.8;4.92;42'}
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
              setSortDir(next === 'webName' || next === 'nowCost' ? 'asc' : 'desc');
            }}
            className="h-8 rounded-lg border border-slate-700/80 bg-slate-900 px-2 text-xs font-semibold text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            <option value="form">Sortera: Form</option>
            <option value="totalPoints">Sortera: Poäng</option>
            <option value="valueSeason">Sortera: P/Mkr</option>
            <option value="nowCost">Sortera: Pris</option>
            <option value="selectedByPercent">Sortera: Äg %</option>
            <option value="minutes">Sortera: Minuter</option>
            <option value="goalContrib">Sortera: Mål/Assist</option>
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

        <span className="hidden md:inline">Klicka på kolumnrubrik för att sortera</span>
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
                      <div>
                        <div className="text-[10px] text-slate-400">Pris</div>
                        <div className="text-xs font-bold text-white">
                          {formatPrice(p.nowCost).replace(' Mkr', '')}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400">Form</div>
                        <div
                          className={`text-xs font-extrabold ${
                            p.form >= 6.5
                              ? 'text-emerald-300'
                              : p.form >= 4.5
                                ? 'text-slate-100'
                                : 'text-rose-300'
                          }`}
                        >
                          {formatNumber(p.form, 1)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400">Poäng</div>
                        <div className="text-xs font-extrabold text-white">{p.totalPoints}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400">P/Mkr</div>
                        <div className="text-xs font-bold text-emerald-300">
                          {formatNumber(p.valueSeason, 1)}
                        </div>
                      </div>
                    </div>

                    {/* Secondary compact stats + Custom imported metrics */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 tabular-nums">
                      <span>Äg: {formatNumber(p.selectedByPercent, 1)}%</span>
                      <span>Min: {p.minutes}</span>
                      <span>
                        M/A: {p.goalsScored}/{p.assists}
                      </span>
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
                <th className="px-2.5 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('nowCost')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    <span>Pris</span>
                    <SortIcon col="nowCost" />
                  </button>
                </th>
                <th className="px-2.5 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('form')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    <span>Form</span>
                    <SortIcon col="form" />
                  </button>
                </th>
                <th className="px-2.5 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('totalPoints')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    <span>Poäng</span>
                    <SortIcon col="totalPoints" />
                  </button>
                </th>
                <th className="px-2.5 py-3 text-right" title="Totalpoäng per miljon kronor">
                  <button
                    type="button"
                    onClick={() => handleSort('valueSeason')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    <span>P/Mkr</span>
                    <SortIcon col="valueSeason" />
                  </button>
                </th>
                <th className="px-2.5 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('selectedByPercent')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    <span>Äg %</span>
                    <SortIcon col="selectedByPercent" />
                  </button>
                </th>
                <th className="px-2.5 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('minutes')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    <span>Min</span>
                    <SortIcon col="minutes" />
                  </button>
                </th>
                <th className="px-2.5 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('goalContrib')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    <span>M / A</span>
                    <SortIcon col="goalContrib" />
                  </button>
                </th>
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
                    colSpan={9 + (customMetrics?.columns.length ?? 0)}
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
                      <td className="px-2.5 py-2.5 text-right font-semibold text-white tabular-nums whitespace-nowrap">
                        {formatPriceShort(p.nowCost)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right tabular-nums">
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
                      </td>
                      <td className="px-2.5 py-2.5 text-right font-bold text-white tabular-nums">
                        {p.totalPoints}
                      </td>
                      <td className="px-2.5 py-2.5 text-right text-emerald-300 font-medium tabular-nums">
                        {formatNumber(p.valueSeason, 1)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right text-slate-300 tabular-nums">
                        {formatNumber(p.selectedByPercent, 1)}%
                      </td>
                      <td className="px-2.5 py-2.5 text-right text-slate-300 tabular-nums">
                        {p.minutes}
                      </td>
                      <td className="px-2.5 py-2.5 text-right text-slate-200 tabular-nums whitespace-nowrap">
                        {p.goalsScored} / {p.assists}
                      </td>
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
