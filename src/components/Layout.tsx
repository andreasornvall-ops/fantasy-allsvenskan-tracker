import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Activity,
  AlertCircle,
  Award,
  BarChart3,
  Calendar,
  CalendarDays,
  CalendarPlus,
  Clock,
  HardDrive,
  RefreshCw,
  Search,
  Shield,
  TrendingUp,
  WifiOff,
  Wrench,
} from 'lucide-react';
import type { DataMeta, GameweekEvent, SeasonOption, TabId } from '../types';
import { formatDateTime } from '../utils/format';
import { downloadDeadlinesIcs } from '../utils/icsExport';
import { AppLogo } from './AppLogo';

interface LayoutProps {
  activeTab: TabId;
  onChangeTab: (tab: TabId) => void;
  meta: DataMeta | null;
  events?: GameweekEvent[];
  seasons: SeasonOption[];
  selectedSeasonId: string;
  onSelectSeason: (seasonId: string) => void;
  squadCount: number;
  watchlistCount: number;
  alertCount: number;
  milestonesCount: number;
  loading: boolean;
  onReload: () => void;
  onOpenSearch?: () => void;
  onOpenBackup?: () => void;
  onPrefetchTab?: (tab: TabId) => void;
  children: ReactNode;
}

const NAV_ITEMS: {
  id: TabId;
  label: string;
  mobileTitle: string;
  shortLabel: string;
  Icon: typeof TrendingUp;
}[] = [
  { id: 'prices', label: 'Prisrörelser', mobileTitle: 'Prisrörelser', shortLabel: 'Priser', Icon: TrendingUp },
  { id: 'stats', label: 'Form & Stats', mobileTitle: 'Form & Stats', shortLabel: 'Form', Icon: BarChart3 },
  { id: 'fixtures', label: 'Spelschema', mobileTitle: 'Spelschema', shortLabel: 'Schema', Icon: CalendarDays },
  { id: 'squad', label: 'Min Trupp & Ligor', mobileTitle: 'Min Trupp', shortLabel: 'Trupp', Icon: Shield },
  { id: 'tools', label: 'Verktyg & Analys', mobileTitle: 'Verktyg', shortLabel: 'Verktyg', Icon: Wrench },
  { id: 'milestones', label: 'Milstolpar', mobileTitle: 'Milstolpar', shortLabel: 'Milstolp.', Icon: Award },
];

function formatCountdown(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  return `${h}h ${m}m`;
}

/** Isolated countdown component so 30s ticks never re-render Layout or main views. */
function DeadlineBadge({
  events,
  nextEvent,
}: {
  events: GameweekEvent[];
  nextEvent: number | null | undefined;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const nextDeadline = useMemo(() => {
    const nextEv =
      events.find((e) => e.id === nextEvent) ?? events.find((e) => !e.finished && e.deadlineTime);
    if (!nextEv?.deadlineTime) return null;
    const t = new Date(nextEv.deadlineTime).getTime();
    if (Number.isNaN(t) || t <= nowMs) return null;
    return { eventId: nextEv.id, remainingMs: t - nowMs };
  }, [events, nextEvent, nowMs]);

  useEffect(() => {
    if (!nextDeadline) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, [Boolean(nextDeadline)]);

  if (nextDeadline) {
    return (
      <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-1 text-xs font-bold text-amber-300 tabular-nums">
        <Clock className="h-3.5 w-3.5 text-amber-400" />
        Deadline O{nextDeadline.eventId}: {formatCountdown(nextDeadline.remainingMs)}
      </span>
    );
  }
  if (nextEvent) {
    return (
      <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#244075] bg-[#0e1f40] px-3 py-1 text-xs font-semibold text-amber-300">
        <Activity className="h-3.5 w-3.5 text-amber-400" />
        Nästa: Omg {nextEvent}
      </span>
    );
  }
  return null;
}

export function Layout({
  activeTab,
  onChangeTab,
  meta,
  events = [],
  seasons,
  selectedSeasonId,
  onSelectSeason,
  squadCount,
  watchlistCount,
  alertCount,
  milestonesCount,
  loading,
  onReload,
  onOpenSearch,
  onOpenBackup,
  onPrefetchTab,
  children,
}: LayoutProps) {
  const isFallback = meta?.source === 'mock-fallback';
  const [isOffline, setIsOffline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false,
  );

  useEffect(() => {
    const goOffline = () => setIsOffline(true);
    const goOnline = () => {
      setIsOffline(false);
      onReload();
    };
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, [onReload]);

  return (
    <div className="min-h-screen bg-[#060f21] text-slate-100 md:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-[#1b325c] bg-[#0a1730]">
        <div className="flex items-center gap-3 px-4 py-4 border-b border-[#1b325c]">
          <AppLogo className="h-11 w-11 shrink-0 drop-shadow-[0_4px_12px_rgba(250,204,21,0.2)]" />
          <div className="min-w-0">
            <h1 className="text-sm font-extrabold tracking-tight text-white truncate">
              Fantasy Allsvenskan
            </h1>
            <p className="text-xs text-amber-400 font-semibold">Tracker &amp; Analys</p>
          </div>
        </div>

        {/* Season Selector (Desktop Sidebar) */}
        {seasons.length > 0 && (
          <div className="px-4 pt-4 pb-1">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-blue-200/60 mb-1.5">
              Aktuell säsong
            </label>
            <div className="relative">
              <Calendar className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-amber-400" />
              <select
                aria-label="Välj säsong"
                value={selectedSeasonId}
                onChange={(e) => onSelectSeason(e.target.value)}
                className="w-full rounded-xl border border-[#244075] bg-[#0e1f40] pl-8 pr-3 py-2 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none cursor-pointer"
              >
                {seasons.map((s) => (
                  <option key={s.id} value={s.id} className="bg-[#0a1730]">
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Huvudmeny">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            const badge =
              id === 'squad' && squadCount + watchlistCount > 0
                ? `${squadCount}/${watchlistCount}`
                : id === 'prices' && alertCount > 0
                  ? String(alertCount)
                  : id === 'milestones' && milestonesCount > 0
                    ? String(milestonesCount)
                    : null;

            return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeTab(id)}
                  onPointerEnter={() => onPrefetchTab?.(id)}
                  className={`w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                  active
                    ? 'bg-amber-400/15 text-amber-300 border border-amber-400/40 shadow-sm shadow-amber-500/10'
                    : 'text-slate-300 hover:bg-[#132952] hover:text-white border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </span>
                {badge && (
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      active
                        ? 'bg-amber-400/25 text-amber-200'
                        : 'bg-[#132952] text-blue-200'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Data Status */}
        <div className="border-t border-[#1b325c] p-4 space-y-2.5">
          <div className="rounded-xl bg-[#0e1f40] border border-[#1b325c] p-3 text-xs space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-blue-200/60">Datakälla</span>
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  isFallback ? 'text-amber-300' : 'text-emerald-400'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isFallback ? 'bg-amber-400' : 'bg-emerald-400'
                  }`}
                />
                {isFallback ? 'Exempeldata' : 'Live API'}
              </span>
            </div>
            {meta?.currentEvent && (
              <div className="flex items-center justify-between">
                <span className="text-blue-200/60">Aktuell omgång</span>
                <span className="font-semibold text-white">Omg {meta.currentEvent}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-blue-200/60">Uppdaterad</span>
              <span className="text-slate-200">{formatDateTime(meta?.updatedAt)}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!loading) onReload();
            }}
            aria-busy={loading}
            className="w-full flex items-center justify-center gap-2 rounded-xl border border-[#244075] bg-[#132952] px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-[#1a366b] transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-amber-400' : ''}`} />
            <span>{loading ? 'Uppdaterar...' : 'Ladda om data'}</span>
          </button>

          {events.some((e) => Boolean(e.deadlineTime)) && (
            <button
              type="button"
              onClick={() => downloadDeadlinesIcs(events, selectedSeasonId || 'allsvenskan')}
              className="w-full flex items-center justify-center gap-2 rounded-xl border border-[#1b325c] bg-[#0e1f40] px-3 py-1.5 text-[11px] font-semibold text-blue-200 hover:border-amber-400/40 hover:text-amber-300 transition-colors"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              <span>Deadlines till kalender (.ics)</span>
            </button>
          )}

          {onOpenBackup && (
            <button
              type="button"
              onClick={onOpenBackup}
              className="w-full flex items-center justify-center gap-2 rounded-xl border border-[#1b325c] bg-[#0e1f40] px-3 py-1.5 text-[11px] font-semibold text-blue-200 hover:border-amber-400/40 hover:text-amber-300 transition-colors"
            >
              <HardDrive className="h-3.5 w-3.5" />
              <span>Backup &amp; 2027-guide</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 md:pl-64">
        {/* Top Mobile Header + Desktop Compact Bar */}
        <header className="sticky top-0 z-30 border-b border-[#1b325c] bg-[#060f21]/95 backdrop-blur-md">
          {/* Thin Swedish gold-to-blue accent bar at very top */}
          <div className="h-0.5 w-full bg-gradient-to-r from-blue-600 via-amber-400 to-blue-600 opacity-85" />
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3.5 py-2.5 sm:px-6 sm:py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <AppLogo className="md:hidden h-9 w-9 shrink-0 drop-shadow-[0_2px_8px_rgba(250,204,21,0.2)]" />
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-white truncate">
                  <span className="md:hidden">
                    {NAV_ITEMS.find((n) => n.id === activeTab)?.mobileTitle}
                  </span>
                  <span className="hidden md:inline">
                    {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
                  </span>
                </h2>
                <p className="text-[11px] text-blue-200/65 md:hidden truncate">
                  {meta?.currentEvent ? `Omg ${meta.currentEvent}` : 'Fantasy Allsvenskan'} •{' '}
                  {formatDateTime(meta?.updatedAt)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onOpenSearch && (
                <button
                  type="button"
                  onClick={onOpenSearch}
                  aria-label="Snabbsök spelare"
                  title="Snabbsök spelare (Ctrl+K)"
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-[#244075] bg-[#0e1f40] px-2.5 sm:px-3 text-xs font-semibold text-blue-100 hover:border-amber-400/50 hover:text-amber-300 transition-colors"
                >
                  <Search className="h-4 w-4 shrink-0" />
                  <span className="hidden sm:inline text-slate-300">Sök spelare...</span>
                  <kbd className="hidden lg:inline rounded bg-[#060f21] border border-[#1b325c] px-1.5 py-0.5 text-[10px] text-slate-400">
                    Ctrl+K
                  </kbd>
                </button>
              )}
              {seasons.length > 0 && (
                <select
                  aria-label="Välj säsong"
                  value={selectedSeasonId}
                  onChange={(e) => onSelectSeason(e.target.value)}
                  className="md:hidden max-w-[116px] h-9 rounded-lg border border-[#244075] bg-[#0e1f40] px-2 text-xs font-semibold text-white focus:border-amber-400 focus:outline-none"
                >
                  {seasons.map((s) => (
                    <option key={s.id} value={s.id} className="bg-[#0a1730]">
                      {s.id === 'demo-2027' ? '2027 Demo' : s.label}
                    </option>
                  ))}
                </select>
              )}
              <DeadlineBadge events={events} nextEvent={meta?.nextEvent} />
              {onOpenBackup && (
                <button
                  type="button"
                  onClick={onOpenBackup}
                  aria-label="Backup och inställningar"
                  title="Backup & 2027-guide"
                  className="md:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#244075] bg-[#0e1f40] text-blue-100 hover:text-amber-300"
                >
                  <HardDrive className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!loading) onReload();
                }}
                aria-label="Ladda om data"
                aria-busy={loading}
                className="md:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#244075] bg-[#0e1f40] text-blue-100 hover:text-amber-300 active:scale-95 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-amber-400' : ''}`} />
              </button>
            </div>
          </div>

          {isOffline && (
            <div className="border-t border-rose-500/30 bg-rose-500/15 px-4 py-1.5 sm:px-6">
              <div className="mx-auto flex max-w-7xl items-center gap-2 text-xs font-semibold text-rose-200">
                <WifiOff className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span>Offline-läge – visar lokalt sparad data. Uppdateras automatiskt när du är online.</span>
              </div>
            </div>
          )}

          {isFallback && meta?.statusMessage && (
            <div className="border-t border-amber-400/25 bg-amber-400/10 px-4 py-2 sm:px-6">
              <div className="mx-auto flex max-w-7xl items-start gap-2 text-xs text-amber-100">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                <p>
                  <span className="font-semibold text-amber-300">Demo / Fallback-läge:</span>{' '}
                  {meta.statusMessage}
                </p>
              </div>
            </div>
          )}
        </header>

        <main className="flex-1 mx-auto w-full max-w-7xl px-3.5 py-4 pb-24 sm:px-6 sm:py-6 md:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobilnavigering"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[#1b325c] bg-[#0a1730]/95 backdrop-blur-lg pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-6 h-16">
          {NAV_ITEMS.map(({ id, shortLabel, Icon }) => {
            const active = activeTab === id;
            const showDot =
              (id === 'squad' && alertCount > 0) ||
              (id === 'prices' && alertCount > 0);
            return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeTab(id)}
                  onTouchStart={() => onPrefetchTab?.(id)}
                  className={`relative flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
                  active ? 'text-amber-400' : 'text-blue-200/60 hover:text-white'
                }`}
              >
                {active && (
                  <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-amber-400" />
                )}
                <div className="relative">
                  <Icon className="h-5 w-5" />
                  {showDot && (
                    <span className="absolute -top-1 -right-1.5 h-2 w-2 rounded-full bg-amber-400" />
                  )}
                </div>
                <span className="truncate max-w-full px-0.5">{shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
