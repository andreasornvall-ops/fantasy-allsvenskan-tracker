import { AlertTriangle, Ban, HelpCircle, XCircle } from 'lucide-react';
import type { Player } from '../types';

interface Props {
  player: Pick<Player, 'status' | 'chanceOfPlayingNextRound' | 'news'>;
  compact?: boolean;
}

export function PlayerStatusBadge({ player, compact = false }: Props) {
  if (player.status === 'a') return null;

  const config: Record<
    string,
    { label: string; shortLabel: string; className: string; Icon: typeof AlertTriangle }
  > = {
    d: {
      label:
        player.chanceOfPlayingNextRound !== null
          ? `Tveksam (${player.chanceOfPlayingNextRound}%)`
          : 'Tveksam',
      shortLabel:
        player.chanceOfPlayingNextRound !== null
          ? `${player.chanceOfPlayingNextRound}%`
          : 'Tvek',
      className: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      Icon: HelpCircle,
    },
    i: {
      label: 'Skadad',
      shortLabel: 'Skad',
      className: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
      Icon: AlertTriangle,
    },
    s: {
      label: 'Avstängd',
      shortLabel: 'Avst',
      className: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
      Icon: Ban,
    },
    u: {
      label: 'Otillgänglig',
      shortLabel: 'Ej tillg',
      className: 'bg-slate-600/40 text-slate-300 border-slate-500/40',
      Icon: XCircle,
    },
    n: {
      label: 'Ej i trupp',
      shortLabel: 'Ej trupp',
      className: 'bg-slate-600/40 text-slate-300 border-slate-500/40',
      Icon: XCircle,
    },
  };

  const info = config[player.status] ?? config.u;
  const Icon = info.Icon;

  return (
    <span
      title={player.news || info.label}
      className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] font-semibold leading-none ${info.className}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span>{compact ? info.shortLabel : info.label}</span>
    </span>
  );
}
