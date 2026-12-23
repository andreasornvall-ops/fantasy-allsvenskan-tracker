import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Flame, Loader2, Snowflake, Star, Trophy } from 'lucide-react';
import type { ManagerEventsData, Player, PlayerGwData, PositionId, Team } from '../types';
import {
  POSITION_BADGE_CLASS,
  POSITION_SHORT,
  formatNumber,
  formatPrice,
} from '../utils/format';
import { pickBestXI } from '../utils/analytics';
import { useLazyJson } from '../hooks/useLazyJson';

interface Props {
  players: Player[];
  teams: Team[];
  currentEvent: number | null;
  playerGwPath?: string;
  managerEventsPath?: string;
  squadIds: Set<number>;
  onOpenPlayer: (id: number) => void;
}

export function DreamTeamPanel({
  players,
  teams,
  currentEvent,
  playerGwPath,
  managerEventsPath,
  squadIds,
  onOpenPlayer,
}: Props) {
  const { data: gwData, loading } = useLazyJson<PlayerGwData>(playerGwPath);
  const { data: managerEvents } = useLazyJson<ManagerEventsData>(managerEventsPath);

  const availableEvents = useMemo(() => {
    if (!gwData?.byEvent) return [];
    return Object.keys(gwData.byEvent)
      .map(Number)
      .filter((n) => n > 0)
      .sort((a, b) => a - b);
  }, [gwData]);

  const [selectedEvent, setSelectedEvent] = useState<number>(currentEvent ?? 30);

  useEffect(() => {
    if (availableEvents.length > 0 && !availableEvents.includes(selectedEvent)) {
      setSelectedEvent(availableEvents[availableEvents.length - 1]);
    }
  }, [availableEvents, selectedEvent]);

  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const teamById = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);

  const myGwIds = useMemo(() => {
    const snap = managerEvents?.events?.[String(selectedEvent)];
    if (snap && snap.picks.length > 0) {
      return new Set(snap.picks.map((p) => p.playerId));
    }
    return squadIds;
  }, [managerEvents, selectedEvent, squadIds]);

  const roundAnalysis = useMemo(() => {
    const rows = gwData?.byEvent?.[String(selectedEvent)];
    if (!rows || rows.length === 0) return null;

    const statsById = new Map<
      number,
      { pts: number; min: number; goals: number; assists: number; cs: number; bonus: number }
    >();
    const activePlayers: Player[] = [];
    for (const r of rows) {
      const p = playerById.get(r[0]);
      if (!p) continue;
      statsById.set(r[0], {
        pts: r[1],
        min: r[2],
        goals: r[3],
        assists: r[4],
        cs: r[5],
        bonus: r[6],
      });
      activePlayers.push(p);
    }

    const xi = pickBestXI(activePlayers, (p) => statsById.get(p.id)?.pts ?? 0);
    const dreamPlayers = activePlayers
      .filter((p) => xi.ids.has(p.id))
      .map((p) => ({ player: p, st: statsById.get(p.id)! }));

    const ownedCount = dreamPlayers.filter((x) => myGwIds.has(x.player.id)).length;

    // Best bargain (points per Mkr among players with >= 8 pts)
    const bargain = activePlayers
      .filter((p) => (statsById.get(p.id)?.pts ?? 0) >= 6 && p.nowCost > 0)
      .map((p) => ({
        player: p,
        st: statsById.get(p.id)!,
        ppm: (statsById.get(p.id)!.pts / (p.nowCost / 10)),
      }))
      .sort((a, b) => b.ppm - a.ppm || b.st.pts - a.st.pts)[0] ?? null;

    // Biggest flop (highly owned >= 10%, played minutes, scored <= 2 pts)
    const flop = activePlayers
      .filter((p) => p.selectedByPercent >= 10 && (statsById.get(p.id)?.min ?? 0) > 0 && (statsById.get(p.id)?.pts ?? 99) <= 2)
      .map((p) => ({ player: p, st: statsById.get(p.id)! }))
      .sort((a, b) => b.player.selectedByPercent - a.player.selectedByPercent)[0] ?? null;

    return {
      dreamPlayers,
      totalPoints: xi.total,
      mvpId: xi.captainId,
      ownedCount,
      bargain,
      flop,
    };
  }, [gwData, selectedEvent, playerById, myGwIds]);

  const idx = availableEvents.indexOf(selectedEvent);

  return (
    <div className="space-y-4">
      {/* Header & GW navigator */}
      <div className="rounded-2xl border border-amber-400/30 bg-[#0e1f40] p-3.5 sm:p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" />
            Omgångens Drömelva
          </h3>
          <p className="text-xs text-slate-400">
            Bästa giltiga 11-mannaelvan för varje spelad omgång + omgångens fynd &amp; flopp.
          </p>
        </div>

        {availableEvents.length > 0 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={idx <= 0}
              onClick={() => idx > 0 && setSelectedEvent(availableEvents[idx - 1])}
              aria-label="Föregående omgång"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#244075] bg-[#060f21] text-slate-200 disabled:opacity-35"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <select
              aria-label="Välj omgång för drömelva"
              value={selectedEvent}
              onChange={(e) => setSelectedEvent(Number(e.target.value))}
              className="h-9 rounded-lg border border-[#244075] bg-[#060f21] px-3 text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
            >
              {[...availableEvents].reverse().map((ev) => (
                <option key={ev} value={ev}>
                  Omgång {ev}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={idx === -1 || idx >= availableEvents.length - 1}
              onClick={() =>
                idx >= 0 &&
                idx < availableEvents.length - 1 &&
                setSelectedEvent(availableEvents[idx + 1])
              }
              aria-label="Nästa omgång"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#244075] bg-[#060f21] text-slate-200 disabled:opacity-35"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs text-amber-300">
          <Loader2 className="h-4 w-4 animate-spin" /> Laddar omgångsdata...
        </div>
      ) : !roundAnalysis ? (
        <div className="rounded-2xl border border-dashed border-[#244075] p-8 text-center text-xs text-slate-400">
          Ingen omgångsstatistik tillgänglig för denna säsong (välj Säsong 2026).
        </div>
      ) : (
        <>
          {/* Summary Pills */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3">
              <div className="text-[10px] font-bold uppercase text-amber-300 flex items-center gap-1">
                <Star className="h-3.5 w-3.5" /> Drömelvans poäng (Omg {selectedEvent})
              </div>
              <div className="mt-1 text-lg font-black text-white tabular-nums">
                {roundAnalysis.totalPoints} p
              </div>
              <div className="text-[11px] text-slate-300">
                Du hade <strong className="text-emerald-300">{roundAnalysis.ownedCount}/11</strong>{' '}
                i din trupp denna omgång
              </div>
            </div>

            {roundAnalysis.bargain && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                <div className="text-[10px] font-bold uppercase text-emerald-300 flex items-center gap-1">
                  <Flame className="h-3.5 w-3.5" /> Omgångens fynd (Poäng/Mkr)
                </div>
                <button
                  type="button"
                  onClick={() => onOpenPlayer(roundAnalysis.bargain!.player.id)}
                  className="mt-1 text-sm font-extrabold text-white hover:text-amber-300 text-left block"
                >
                  {roundAnalysis.bargain.player.webName} ({teamById.get(roundAnalysis.bargain.player.teamId)?.shortName}) —{' '}
                  {roundAnalysis.bargain.st.pts} p
                </button>
                <div className="text-[11px] text-slate-300 tabular-nums">
                  {formatPrice(roundAnalysis.bargain.player.nowCost)} •{' '}
                  {formatNumber(roundAnalysis.bargain.ppm, 2)} p/Mkr
                </div>
              </div>
            )}

            {roundAnalysis.flop && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3">
                <div className="text-[10px] font-bold uppercase text-rose-300 flex items-center gap-1">
                  <Snowflake className="h-3.5 w-3.5" /> Omgångens flopp
                </div>
                <button
                  type="button"
                  onClick={() => onOpenPlayer(roundAnalysis.flop!.player.id)}
                  className="mt-1 text-sm font-extrabold text-white hover:text-amber-300 text-left block"
                >
                  {roundAnalysis.flop.player.webName} ({teamById.get(roundAnalysis.flop.player.teamId)?.shortName}) —{' '}
                  {roundAnalysis.flop.st.pts} p
                </button>
                <div className="text-[11px] text-slate-300 tabular-nums">
                  {formatNumber(roundAnalysis.flop.player.selectedByPercent, 1)}% ägarskap •{' '}
                  {roundAnalysis.flop.st.min}&apos; spelade
                </div>
              </div>
            )}
          </div>

          {/* Dream Team Tactical Pitch */}
          <div className="relative rounded-2xl border border-emerald-500/30 bg-gradient-to-b from-emerald-950/85 via-[#0d2d22] to-emerald-950/85 p-3 sm:p-4 space-y-3 sm:space-y-4 overflow-hidden">
            <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-emerald-400/15" />
            <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-24 w-24 rounded-full border border-emerald-400/15" />

            {([1, 2, 3, 4] as PositionId[]).map((pos) => {
              const row = roundAnalysis.dreamPlayers.filter((x) => x.player.position === pos);
              if (row.length === 0) return null;
              return (
                <div key={pos} className="relative z-10 flex justify-center gap-1.5 sm:gap-3 flex-wrap">
                  {row.map(({ player, st }) => {
                    const isMine = myGwIds.has(player.id);
                    const isMvp = roundAnalysis.mvpId === player.id;
                    const tm = teamById.get(player.teamId);
                    return (
                      <button
                        key={player.id}
                        type="button"
                        onClick={() => onOpenPlayer(player.id)}
                        className={`relative flex flex-col items-center rounded-xl border p-1.5 sm:p-2 w-[78px] sm:w-[116px] text-center transition-all hover:scale-[1.03] ${
                          isMine
                            ? 'border-amber-400 bg-slate-950/90 shadow-md shadow-amber-500/15'
                            : 'border-emerald-500/30 bg-slate-950/85 hover:border-emerald-400'
                        }`}
                      >
                        {isMvp && (
                          <span
                            title="Omgångens MVP"
                            className="absolute -top-1.5 -right-1.5 rounded-full bg-amber-400 px-1.5 py-0.2 text-[8px] font-black text-slate-950"
                          >
                            MVP
                          </span>
                        )}
                        {isMine && (
                          <span
                            title="Fanns i ditt lag denna omgång"
                            className="absolute -top-1.5 -left-1.5 rounded-full bg-emerald-400 px-1 py-0.2 text-[8px] font-black text-slate-950"
                          >
                            DU
                          </span>
                        )}
                        <span className="text-[9px] font-bold text-emerald-300/80 uppercase">
                          {tm?.shortName}
                        </span>
                        <span className="w-full truncate text-[11px] sm:text-xs font-bold text-white mt-0.5">
                          {player.webName}
                        </span>
                        <span className="mt-1 rounded-lg bg-emerald-500 px-2 py-0.5 text-xs sm:text-sm font-black text-slate-950 tabular-nums">
                          {st.pts} p
                        </span>
                        <span className="mt-1 text-[9px] text-slate-300 tabular-nums">
                          {st.goals > 0 ? `⚽${st.goals} ` : ''}
                          {st.assists > 0 ? `A${st.assists} ` : ''}
                          {st.cs > 0 && pos <= 2 ? 'CS ' : ''}
                          {st.bonus > 0 ? `+${st.bonus}B` : `${st.min}'`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-400 text-center">
            <span className={`inline-block rounded border px-1 py-0.2 text-[9px] font-bold mr-1 ${POSITION_BADGE_CLASS[3]}`}>
              {POSITION_SHORT[3]}
            </span>
            Spelare markerade med <strong className="text-emerald-300">DU</strong> fanns i din trupp i Omg {selectedEvent}. Tryck på valfri spelare för fullt spelarkort.
          </p>
        </>
      )}
    </div>
  );
}
