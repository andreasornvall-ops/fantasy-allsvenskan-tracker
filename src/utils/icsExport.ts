import type { GameweekEvent } from '../types';

function toIcsUtc(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

/** Generate and download an .ics calendar file for all gameweek deadlines with 1-hour reminder. */
export function downloadDeadlinesIcs(events: GameweekEvent[], seasonId: string): number {
  const withDeadline = events.filter((e) => Boolean(e.deadlineTime));
  if (withDeadline.length === 0) return 0;

  const nowStamp = toIcsUtc(new Date().toISOString()) ?? '20260101T000000Z';
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Fantasy Allsvenskan Tracker//Deadlines//SV',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:Fantasy Allsvenskan ${seasonId} Deadlines`,
  ];

  let count = 0;
  for (const ev of withDeadline) {
    if (!ev.deadlineTime) continue;
    const start = toIcsUtc(ev.deadlineTime);
    if (!start) continue;
    const endDate = new Date(new Date(ev.deadlineTime).getTime() + 15 * 60000);
    const end = toIcsUtc(endDate.toISOString()) ?? start;
    count++;

    lines.push(
      'BEGIN:VEVENT',
      `UID:fa-tracker-${seasonId}-gw-${ev.id}@fantasy-allsvenskan-tracker`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${start}`,
      `DTEND:${end}`,
      `SUMMARY:Fantasy Allsvenskan – Deadline Omgång ${ev.id}`,
      `DESCRIPTION:Spelstopp för ${ev.name} (Säsong ${seasonId}). Glöm inte kapten, byten och chips!`,
      'BEGIN:VALARM',
      'TRIGGER:-PT60M',
      'ACTION:DISPLAY',
      `DESCRIPTION:1 timme kvar till Fantasy Allsvenskan deadline (Omgång ${ev.id})!`,
      'END:VALARM',
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `fantasy-allsvenskan-${seasonId}-deadlines.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return count;
}
