import type { PositionId, SeasonMilestone, SeasonReviewSummary } from '../types';
import { POSITION_SHORT, formatNumber } from './format';

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function deliverCanvasPng(canvas: HTMLCanvasElement, filename: string): Promise<void> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png'),
  );
  if (!blob) return;

  // Prefer native Web Share API on mobile when file sharing is supported
  const file = new File([blob], filename, { type: 'image/png' });
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file], title: 'Fantasy Allsvenskan Tracker' });
      return;
    } catch {
      // Fall back to direct download if user dismissed or share failed
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface ShareSquadPlayer {
  name: string;
  teamShort: string;
  position: PositionId;
  points: number;
  isCaptain?: boolean;
  isViceCaptain?: boolean;
  multiplier?: number;
}

export async function exportSquadAsPng(opts: {
  teamName: string;
  event: number | null;
  totalPoints: number;
  benchPoints: number;
  chipLabel?: string | null;
  starters: ShareSquadPlayer[];
  bench: ShareSquadPlayer[];
}): Promise<void> {
  const W = 900;
  const H = 1120;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background gradient (Allsvenskan Royal Navy)
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#060f21');
  bg.addColorStop(1, '#0e1f40');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Top gold accent bar
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, W, 8);

  // Header
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 34px system-ui, -apple-system, sans-serif';
  ctx.fillText(opts.teamName || 'Min Trupp', 44, 68);

  ctx.fillStyle = '#93c5fd';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  const sub = `${opts.event ? `Omgång ${opts.event}` : 'Startelva'}${opts.chipLabel ? `  •  Chip: ${opts.chipLabel}` : ''}`;
  ctx.fillText(sub, 44, 100);

  // Total points badge
  drawRoundRect(ctx, W - 210, 32, 166, 74, 16);
  ctx.fillStyle = 'rgba(16, 185, 129, 0.2)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#6ee7b7';
  ctx.font = '900 34px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${opts.totalPoints} p`, W - 127, 74);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 13px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Bänk: ${opts.benchPoints} p`, W - 127, 96);
  ctx.textAlign = 'left';

  // Pitch box
  const px = 36;
  const py = 130;
  const pw = W - 72;
  const ph = 750;
  drawRoundRect(ctx, px, py, pw, ph, 24);
  const pitchGrad = ctx.createLinearGradient(0, py, 0, py + ph);
  pitchGrad.addColorStop(0, '#064e3b');
  pitchGrad.addColorStop(0.5, '#0d3b2e');
  pitchGrad.addColorStop(1, '#064e3b');
  ctx.fillStyle = pitchGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Midfield line + circle
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.18)';
  ctx.beginPath();
  ctx.moveTo(px, py + ph / 2);
  ctx.lineTo(px + pw, py + ph / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W / 2, py + ph / 2, 74, 0, Math.PI * 2);
  ctx.stroke();

  // Draw 4 position rows
  const positions: PositionId[] = [1, 2, 3, 4];
  const rowYs = [py + 100, py + 280, py + 465, py + 645];
  positions.forEach((pos, rowIdx) => {
    const row = opts.starters.filter((p) => p.position === pos);
    if (row.length === 0) return;
    const cardW = 142;
    const cardH = 112;
    const gap = 18;
    const totalW = row.length * cardW + (row.length - 1) * gap;
    const startX = (W - totalW) / 2;
    const cy = rowYs[rowIdx] - cardH / 2;

    row.forEach((p, idx) => {
      const cx = startX + idx * (cardW + gap);
      drawRoundRect(ctx, cx, cy, cardW, cardH, 14);
      ctx.fillStyle = 'rgba(6, 15, 33, 0.9)';
      ctx.fill();
      ctx.strokeStyle = p.isCaptain ? '#facc15' : 'rgba(52, 211, 153, 0.45)';
      ctx.lineWidth = p.isCaptain ? 2.5 : 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#6ee7b7';
      ctx.font = '700 13px system-ui, -apple-system, sans-serif';
      ctx.fillText(p.teamShort, cx + cardW / 2, cy + 24);

      ctx.fillStyle = '#ffffff';
      ctx.font = '700 16px system-ui, -apple-system, sans-serif';
      ctx.fillText(p.name.slice(0, 12), cx + cardW / 2, cy + 50);

      drawRoundRect(ctx, cx + 30, cy + 64, cardW - 60, 32, 8);
      ctx.fillStyle = p.points >= 8 ? '#10b981' : '#1e293b';
      ctx.fill();
      ctx.fillStyle = p.points >= 8 ? '#020617' : '#ffffff';
      ctx.font = '900 18px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${p.points} p`, cx + cardW / 2, cy + 86);

      if (p.isCaptain || (p.isViceCaptain && (p.multiplier ?? 1) > 1)) {
        ctx.beginPath();
        ctx.arc(cx + cardW - 8, cy + 8, 14, 0, Math.PI * 2);
        ctx.fillStyle = '#facc15';
        ctx.fill();
        ctx.fillStyle = '#020617';
        ctx.font = '900 12px system-ui, -apple-system, sans-serif';
        ctx.fillText(p.isCaptain ? 'C' : 'VC', cx + cardW - 8, cy + 12);
      }
      ctx.textAlign = 'left';
    });
  });

  // Bench section
  const by = 905;
  drawRoundRect(ctx, 36, by, W - 72, 148, 18);
  ctx.fillStyle = 'rgba(10, 23, 48, 0.9)';
  ctx.fill();
  ctx.strokeStyle = '#1b325c';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('AVBYTARE', 58, by + 30);

  opts.bench.slice(0, 4).forEach((p, idx) => {
    const bw = 186;
    const bx = 56 + idx * (bw + 16);
    drawRoundRect(ctx, bx, by + 44, bw, 84, 12);
    ctx.fillStyle = '#060f21';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${POSITION_SHORT[p.position]} • ${p.teamShort}`, bx + bw / 2, by + 66);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(p.name.slice(0, 14), bx + bw / 2, by + 90);
    ctx.fillStyle = '#6ee7b7';
    ctx.font = '800 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${p.points} p`, bx + bw / 2, by + 114);
    ctx.textAlign = 'left';
  });

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = '600 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('Fantasy Allsvenskan Tracker', 44, H - 26);

  const safeSlug = (opts.teamName || 'trupp').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  await deliverCanvasPng(canvas, `${safeSlug}-omg-${opts.event ?? 'elva'}.png`);
}

export async function exportSeasonSummaryAsPng(
  season: SeasonMilestone,
  summary: SeasonReviewSummary,
): Promise<void> {
  const W = 960;
  const H = 980;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#060f21');
  bg.addColorStop(1, '#0e1f40');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, W, 8);

  // Title
  ctx.fillStyle = '#facc15';
  ctx.font = '800 15px system-ui, -apple-system, sans-serif';
  ctx.fillText('FANTASY ALLSVENSKAN • SÄSONGSSUMMERING', 44, 52);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 38px system-ui, -apple-system, sans-serif';
  ctx.fillText(`${season.teamName} — Säsong ${season.season}`, 44, 98);

  ctx.fillStyle = '#93c5fd';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    `${formatNumber(season.totalPoints)} poäng  •  Totalrank #${season.finalRank ? formatNumber(season.finalRank) : '–'}${season.rankPercentage ? ` (Topp ${season.rankPercentage}%)` : ''}`,
    44,
    132,
  );

  // 4 KPI Cards
  const kpis = [
    {
      label: 'KAPTENSPOÄNG',
      val: summary.captaincy ? `${summary.captaincy.totalPoints} p` : '–',
      sub: summary.captaincy ? `${formatNumber(summary.captaincy.sharePercent, 1)}% av totalen` : '',
      color: '#facc15',
    },
    {
      label: 'GRÖNA / RÖDA PILAR',
      val: `${summary.arrows.green} ↑  /  ${summary.arrows.red} ↓`,
      sub: summary.arrows.bestGreenStreak ? `Bästa svit: ${summary.arrows.bestGreenStreak.count} gröna` : '',
      color: '#34d399',
    },
    {
      label: 'VÅR VS HÖST',
      val: `${formatNumber(summary.halves.firstHalfAvg, 1)} vs ${formatNumber(summary.halves.secondHalfAvg, 1)}`,
      sub: 'Snittpoäng per omgång',
      color: '#ffffff',
    },
    {
      label: 'BÄNKPOÄNG',
      val: `${summary.bench.totalPoints} p`,
      sub: `${formatNumber(summary.bench.avgPoints, 1)} p/omg`,
      color: '#fda4af',
    },
  ];

  kpis.forEach((k, i) => {
    const cw = 206;
    const cx = 44 + i * (cw + 16);
    drawRoundRect(ctx, cx, 160, cw, 112, 16);
    ctx.fillStyle = '#0a1730';
    ctx.fill();
    ctx.strokeStyle = '#1b325c';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(k.label, cx + 16, 188);
    ctx.fillStyle = k.color;
    ctx.font = '900 26px system-ui, -apple-system, sans-serif';
    ctx.fillText(k.val, cx + 16, 226);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(k.sub, cx + 16, 252);
  });

  // Two columns: Bra vs Mindre bra
  const mvp = summary.topContributors[0];
  const bestChip =
    summary.chips.length > 0
      ? summary.chips.reduce((b, c) => (c.points > b.points ? c : b), summary.chips[0])
      : null;

  const goodLines = [
    mvp ? `MVP i ditt lag: ${mvp.webName} (${mvp.points} p på ${mvp.starts} starter)` : null,
    season.bestEventPoints !== null ? `Bästa omgång: ${season.bestEventPoints} p (Omg ${season.bestEvent})` : null,
    summary.captaincy?.bestCaptain
      ? `Bästa kapten: ${summary.captaincy.bestCaptain.webName} ${summary.captaincy.bestCaptain.points} p (Omg ${summary.captaincy.bestCaptain.event})`
      : null,
    bestChip ? `Bästa chip: ${bestChip.points} p i Omg ${bestChip.event}` : null,
    summary.arrows.biggestClimb
      ? `Största gröna pilen: +${formatNumber(summary.arrows.biggestClimb.delta)} platser (Omg ${summary.arrows.biggestClimb.event})`
      : null,
  ].filter((x): x is string => Boolean(x));

  const badLines = [
    season.worstEventPoints !== null ? `Tyngsta omgång: ${season.worstEventPoints} p (Omg ${season.worstEvent})` : null,
    `Poäng kvar på bänken: ${summary.bench.totalPoints} p (${summary.bench.over10Rounds} omg ≥10 p)`,
    summary.captaincy ? `Kaptens-floppar (≤4 p): ${summary.captaincy.blanksCount} omgångar` : null,
    summary.captaincy?.biggestMiss
      ? `Största kaptensmiss: −${summary.captaincy.biggestMiss.diff} p i Omg ${summary.captaincy.biggestMiss.event}`
      : null,
    summary.arrows.biggestDrop
      ? `Största röda pilen: −${formatNumber(summary.arrows.biggestDrop.delta)} platser (Omg ${summary.arrows.biggestDrop.event})`
      : null,
  ].filter((x): x is string => Boolean(x));

  const drawBox = (
    x: number,
    title: string,
    lines: string[],
    borderColor: string,
    titleColor: string,
  ) => {
    drawRoundRect(ctx, x, 300, 428, 360, 18);
    ctx.fillStyle = '#0a1730';
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = titleColor;
    ctx.font = '800 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(title, x + 22, 338);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 15px system-ui, -apple-system, sans-serif';
    lines.forEach((line, idx) => {
      ctx.fillText(`•  ${line}`, x + 22, 382 + idx * 52, 384);
    });
  };

  drawBox(44, 'DET SOM GICK BRA', goodLines, 'rgba(16, 185, 129, 0.5)', '#34d399');
  drawBox(488, 'DET SOM GICK MINDRE BRA', badLines, 'rgba(244, 63, 94, 0.5)', '#fb7185');

  // Top 5 MVPs bar at bottom
  drawRoundRect(ctx, 44, 688, W - 88, 224, 18);
  ctx.fillStyle = '#0a1730';
  ctx.fill();
  ctx.strokeStyle = '#1b325c';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#facc15';
  ctx.font = '800 16px system-ui, -apple-system, sans-serif';
  ctx.fillText('TOPP 5 POÄNGPLOCKARE I DITT LAG', 68, 724);

  summary.topContributors.slice(0, 5).forEach((p, idx) => {
    const y = 760 + idx * 30;
    ctx.fillStyle = idx === 0 ? '#facc15' : '#94a3b8';
    ctx.font = '800 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${idx + 1}.`, 68, y);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${p.webName} (${p.teamShort})`, 102, y);

    ctx.fillStyle = '#6ee7b7';
    ctx.font = '800 15px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${p.points} p (${p.starts} starter)`, W - 68, y);
    ctx.textAlign = 'left';
  });

  ctx.fillStyle = '#64748b';
  ctx.font = '600 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('Fantasy Allsvenskan Tracker', 44, H - 24);

  const safeSlug = (season.teamName || 'sasong').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  await deliverCanvasPng(canvas, `${safeSlug}-sasong-${season.season}.png`);
}
