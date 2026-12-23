import { useEffect, useMemo, useState } from 'react';
import { Plus, RotateCcw, Search, Sparkles, Wand2, X } from 'lucide-react';
import type { Fixture, GameweekEvent, Player, PositionId, Team } from '../types';
import {
  POSITION_BADGE_CLASS,
  POSITION_FULL,
  POSITION_SHORT,
  formatNumber,
  formatPrice,
} from '../utils/format';
import {
  buildFixtureIndex,
  expectedPointsOverEvents,
  getUpcomingEvents,
  pickBestXI,
} from '../utils/analytics';

const BUDGET_LIMIT = 1000; // 100.0 Mkr in 0.1 Mkr units
const MAX_PER_TEAM = 3;
const POS_QUOTA: Record<PositionId, number> = { 1: 2, 2: 5, 3: 5, 4: 3 };

interface DraftSlot {
  id: string;
  name: string;
  playerIds: number[];
}

function readDrafts(key: string): DraftSlot[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as DraftSlot[]) : [];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // ignore
  }
  return [
    { id: 'draft-a', name: 'Utkast A', playerIds: [] },
    { id: 'draft-b', name: 'Utkast B', playerIds: [] },
  ];
}

interface Props {
  seasonId: string;
  players: Player[];
  teams: Team[];
  fixtures: Fixture[];
  events: GameweekEvent[];
  nextEvent: number | null;
  onOpenPlayer: (id: number) => void;
}

export function DraftBuilderPanel({
  seasonId,
  players,
  teams,
  fixtures,
  events,
  nextEvent,
  onOpenPlayer,
}: Props) {
  const storageKey = `fa_tracker_drafts_v1:${seasonId}`;
  const [drafts, setDrafts] = useState<DraftSlot[]>(() => readDrafts(storageKey));
  const [activeDraftId, setActiveDraftId] = useState<string>('draft-a');
  const [pickPos, setPickPos] = useState<PositionId>(3);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const loaded = readDrafts(storageKey);
    setDrafts(loaded);
    setActiveDraftId(loaded[0]?.id ?? 'draft-a');
  }, [storageKey]);

  const saveDrafts = (next: DraftSlot[]) => {
    setDrafts(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const activeDraft = drafts.find((d) => d.id === activeDraftId) ?? drafts[0];
  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const index = useMemo(
    () => buildFixtureIndex(teams, fixtures, nextEvent),
    [teams, fixtures, nextEvent],
  );
  const refEvents = useMemo(() => {
    const up = getUpcomingEvents(index, events, nextEvent, 5);
    return up.length > 0 ? up : index.allEvents.slice(-5);
  }, [index, events, nextEvent]);

  const selectedPlayers = useMemo(
    () =>
      (activeDraft?.playerIds ?? [])
        .map((id) => playerById.get(id))
        .filter((p): p is Player => Boolean(p)),
    [activeDraft, playerById],
  );

  const selectedIds = useMemo(() => new Set(selectedPlayers.map((p) => p.id)), [selectedPlayers]);
  const totalCost = selectedPlayers.reduce((s, p) => s + p.nowCost, 0);
  const remaining = BUDGET_LIMIT - totalCost;

  const teamCounts = useMemo(() => {
    const m = new Map<number, number>();
    for (const p of selectedPlayers) m.set(p.teamId, (m.get(p.teamId) ?? 0) + 1);
    return m;
  }, [selectedPlayers]);

  const posCounts = useMemo(() => {
    const c: Record<PositionId, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const p of selectedPlayers) c[p.position]++;
    return c;
  }, [selectedPlayers]);

  const draftXp5 = useMemo(() => {
    if (selectedPlayers.length === 0) return 0;
    return pickBestXI(selectedPlayers, (p) => expectedPointsOverEvents(p, index, refEvents)).total;
  }, [selectedPlayers, index, refEvents]);

  const updateActiveIds = (nextIds: number[]) => {
    saveDrafts(drafts.map((d) => (d.id === activeDraft.id ? { ...d, playerIds: nextIds } : d)));
  };

  const addPlayer = (p: Player) => {
    if (selectedIds.has(p.id)) return;
    if (posCounts[p.position] >= POS_QUOTA[p.position]) return;
    if ((teamCounts.get(p.teamId) ?? 0) >= MAX_PER_TEAM) return;
    updateActiveIds([...activeDraft.playerIds, p.id]);
  };

  const removePlayer = (id: number) => {
    updateActiveIds(activeDraft.playerIds.filter((x) => x !== id));
  };

  // Auto-fill valid 15-player draft under 100.0 Mkr optimizing value + xP
  const handleAutoFill = () => {
    const chosen: Player[] = [];
    const tCount = new Map<number, number>();
    const pCount: Record<PositionId, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    let budgetLeft = BUDGET_LIMIT;

    const scored = players
      .filter((p) => p.status === 'a' && p.minutes >= 270)
      .map((p) => ({
        p,
        val: expectedPointsOverEvents(p, index, refEvents) / Math.max(4, p.nowCost / 10),
      }))
      .sort((a, b) => b.val - a.val);

    const minSlotCost = 42; // reserve at least 4.2 Mkr per remaining slot
    for (const pos of [1, 2, 3, 4] as PositionId[]) {
      const pool = scored.filter((x) => x.p.position === pos);
      for (const { p } of pool) {
        if (pCount[pos] >= POS_QUOTA[pos]) break;
        if ((tCount.get(p.teamId) ?? 0) >= MAX_PER_TEAM) continue;
        const slotsAfter = 15 - chosen.length - 1;
        if (p.nowCost > budgetLeft - slotsAfter * minSlotCost) continue;
        chosen.push(p);
        pCount[pos]++;
        tCount.set(p.teamId, (tCount.get(p.teamId) ?? 0) + 1);
        budgetLeft -= p.nowCost;
      }
    }
    updateActiveIds(chosen.map((p) => p.id));
  };

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return players
      .filter((p) => p.position === pickPos && !selectedIds.has(p.id))
      .filter((p) => {
        if (!q) return p.minutes >= 90;
        const tm = teamById.get(p.teamId);
        return `${p.webName} ${p.firstName} ${p.secondName} ${tm?.shortName ?? ''}`
          .toLowerCase()
          .includes(q);
      })
      .map((p) => ({
        p,
        xp5: expectedPointsOverEvents(p, index, refEvents),
        teamFull: (teamCounts.get(p.teamId) ?? 0) >= MAX_PER_TEAM,
      }))
      .sort((a, b) => b.xp5 - a.xp5)
      .slice(0, 12);
  }, [players, pickPos, selectedIds, query, teamById, index, refEvents, teamCounts]);

  return (
    <div className="space-y-4">
      {/* Top Draft Switcher & Budget Header */}
      <div className="rounded-2xl border border-amber-400/30 bg-[#0e1f40] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Wand2 className="h-4 w-4 text-amber-400" />
              Frikorts- &amp; Säsongsstart-byggare (100,0 Mkr)
            </h3>
            <p className="text-xs text-slate-400">
              Bygg och jämför 15-mannautkast med officiella regler (max 3/lag, 2 MV • 5 FÖR • 5 MIT
              • 3 ANF).
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            {drafts.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setActiveDraftId(d.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                  d.id === activeDraft.id
                    ? 'bg-amber-400 text-slate-950'
                    : 'border border-[#244075] bg-[#060f21] text-slate-300 hover:text-white'
                }`}
              >
                {d.name} ({d.playerIds.length}/15)
              </button>
            ))}
          </div>
        </div>

        {/* Budget / KPI bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs tabular-nums">
          <div className="rounded-xl border border-[#1b325c] bg-[#060f21]/80 p-2.5">
            <div className="text-[10px] text-slate-400">Spelare</div>
            <div className="text-base font-extrabold text-white">{selectedPlayers.length} / 15</div>
          </div>
          <div className="rounded-xl border border-[#1b325c] bg-[#060f21]/80 p-2.5">
            <div className="text-[10px] text-slate-400">Kvar i budget</div>
            <div
              className={`text-base font-extrabold ${
                remaining < 0 ? 'text-rose-400' : 'text-emerald-300'
              }`}
            >
              {formatPrice(remaining)}
            </div>
          </div>
          <div className="rounded-xl border border-[#1b325c] bg-[#060f21]/80 p-2.5">
            <div className="text-[10px] text-slate-400">Est. xP ({refEvents.length} omg)</div>
            <div className="text-base font-extrabold text-amber-300">
              {formatNumber(draftXp5, 0)} p
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleAutoFill}
              className="flex-1 h-full inline-flex items-center justify-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
            >
              <Sparkles className="h-3.5 w-3.5" /> Auto-fyll
            </button>
            {selectedPlayers.length > 0 && (
              <button
                type="button"
                onClick={() => updateActiveIds([])}
                title="Rensa utkast"
                aria-label="Rensa utkast"
                className="h-full inline-flex items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-2.5 text-slate-300 hover:text-rose-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Left: Current Draft Squad by Position */}
        <section className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-3.5 space-y-3">
          <h4 className="text-xs font-bold text-white">{activeDraft.name} – Vald trupp</h4>
          {([1, 2, 3, 4] as PositionId[]).map((pos) => {
            const group = selectedPlayers.filter((p) => p.position === pos);
            return (
              <div key={pos} className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-slate-300">
                    {POSITION_FULL[pos]} ({group.length}/{POS_QUOTA[pos]})
                  </span>
                  {group.length < POS_QUOTA[pos] && (
                    <button
                      type="button"
                      onClick={() => setPickPos(pos)}
                      className="text-amber-300 hover:underline font-semibold"
                    >
                      + Lägg till {POSITION_SHORT[pos]}
                    </button>
                  )}
                </div>
                {group.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#244075] px-3 py-1.5 text-[11px] text-slate-500">
                    Inga valda ännu
                  </div>
                ) : (
                  <div className="space-y-1">
                    {group.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#1b325c] bg-[#060f21]/80 px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className={`rounded border px-1 text-[9px] font-bold ${POSITION_BADGE_CLASS[p.position]}`}>
                            {POSITION_SHORT[p.position]}
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenPlayer(p.id)}
                            className="font-bold text-white hover:text-amber-300 truncate"
                          >
                            {p.webName}
                          </button>
                          <span className="text-[10px] text-slate-400">
                            {teamById.get(p.teamId)?.shortName}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span className="text-slate-300 font-semibold">{formatPrice(p.nowCost)}</span>
                          <button
                            type="button"
                            onClick={() => removePlayer(p.id)}
                            aria-label={`Ta bort ${p.webName}`}
                            className="text-slate-500 hover:text-rose-400"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </section>

        {/* Right: Player Picker */}
        <section className="rounded-2xl border border-[#1b325c] bg-[#0e1f40] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-white">Välj spelare</h4>
            <div className="flex gap-1">
              {([1, 2, 3, 4] as PositionId[]).map((pos) => (
                <button
                  key={pos}
                  type="button"
                  onClick={() => setPickPos(pos)}
                  className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                    pickPos === pos
                      ? 'bg-amber-400 text-slate-950'
                      : 'border border-[#244075] bg-[#060f21] text-slate-300'
                  }`}
                >
                  {POSITION_SHORT[pos]} ({posCounts[pos]}/{POS_QUOTA[pos]})
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Sök ${POSITION_FULL[pickPos].toLowerCase()}...`}
              className="w-full rounded-xl border border-[#244075] bg-[#060f21] pl-8 pr-3 py-1.5 text-xs text-white focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            {candidates.map(({ p, xp5, teamFull }) => {
              const posFull = posCounts[p.position] >= POS_QUOTA[p.position];
              const disabled = posFull || teamFull;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => addPlayer(p)}
                  className="w-full flex items-center justify-between gap-2 rounded-xl border border-[#1b325c] bg-[#060f21]/80 px-3 py-2 text-xs hover:border-amber-400/50 disabled:opacity-40 transition-colors"
                >
                  <div className="min-w-0 text-left">
                    <div className="font-bold text-white truncate">
                      {p.webName}{' '}
                      <span className="font-normal text-slate-400">
                        {teamById.get(p.teamId)?.shortName}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 tabular-nums">
                      Form {formatNumber(p.form, 1)} • {p.totalPoints} p •{' '}
                      <strong className="text-emerald-300">{formatNumber(xp5, 1)} xP</strong>
                      {teamFull ? ' • Max 3 från samma lag' : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span
                      className={`font-bold ${
                        p.nowCost <= remaining ? 'text-white' : 'text-rose-400'
                      }`}
                    >
                      {formatPrice(p.nowCost)}
                    </span>
                    <Plus className="h-3.5 w-3.5 text-amber-400" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

    </div>
  );
}
