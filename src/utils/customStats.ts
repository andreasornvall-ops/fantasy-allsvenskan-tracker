import type { CustomMetricsState, Player, Team } from '../types';
import { normalizeName } from './format';

const NAME_KEYS = new Set([
  'name',
  'namn',
  'spelare',
  'player',
  'web_name',
  'webname',
  'player_name',
  'playername',
  'full_name',
]);

const TEAM_KEYS = new Set(['team', 'lag', 'club', 'klubb', 'team_name', 'short_name']);

const IGNORED_KEYS = new Set(['id', 'player_id', 'playerid', 'pos', 'position']);

function detectDelimiter(headerLine: string): string {
  const semicolons = (headerLine.match(/;/g) || []).length;
  const commas = (headerLine.match(/,/g) || []).length;
  const tabs = (headerLine.match(/\t/g) || []).length;
  if (tabs > commas && tabs > semicolons) return '\t';
  if (semicolons > commas) return ';';
  return ',';
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

function parseCellValue(raw: unknown): number | string {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const str = String(raw ?? '').trim();
  if (!str) return '';
  // Accept Swedish comma decimal (e.g. "4,25") as number when it looks purely numeric
  const normalizedNum = str.replace(/\s+/g, '').replace(',', '.');
  if (/^-?\d+(\.\d+)?$/.test(normalizedNum)) {
    const n = Number(normalizedNum);
    if (Number.isFinite(n)) return n;
  }
  return str;
}

function parseRawRows(text: string): Record<string, unknown>[] {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('Filen är tom.');
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      return parsed.filter((row): row is Record<string, unknown> => Boolean(row && typeof row === 'object'));
    }
    if (parsed && typeof parsed === 'object') {
      if (Array.isArray((parsed as Record<string, unknown>).players)) {
        return (parsed as { players: Record<string, unknown>[] }).players;
      }
      if (Array.isArray((parsed as Record<string, unknown>).data)) {
        return (parsed as { data: Record<string, unknown>[] }).data;
      }
      // Map format: { "Besara": { xG: 5.2, xT: 3.1 } }
      return Object.entries(parsed as Record<string, unknown>)
        .filter(([, val]) => val && typeof val === 'object' && !Array.isArray(val))
        .map(([name, val]) => ({
          name,
          ...(val as Record<string, unknown>),
        }));
    }
    throw new Error('Ogiltigt JSON-format. Förväntar en lista av spelarobjekt.');
  }

  // CSV / TSV
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    throw new Error('CSV-filen måste innehålla minst en rubrikrad och en datarad.');
  }

  const delimiter = detectDelimiter(lines[0]);
  const headers = splitCsvLine(lines[0], delimiter).map((h) => h.replace(/^\uFEFF/, '').trim());
  const rows: Record<string, unknown>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i], delimiter);
    const row: Record<string, unknown> = {};
    headers.forEach((header, idx) => {
      if (header) {
        row[header] = cells[idx] ?? '';
      }
    });
    rows.push(row);
  }
  return rows;
}

function matchPlayer(
  rawName: string,
  rawTeam: string,
  players: Player[],
  teamById: Map<number, Team>,
): Player | null {
  const query = normalizeName(rawName);
  if (!query) return null;
  const teamQuery = normalizeName(rawTeam);

  const filterByTeam = (candidates: Player[]): Player[] => {
    if (!teamQuery || candidates.length <= 1) return candidates;
    const filtered = candidates.filter((p) => {
      const t = teamById.get(p.teamId);
      if (!t) return false;
      const tName = normalizeName(t.name);
      const tShort = normalizeName(t.shortName);
      return tShort === teamQuery || tName.includes(teamQuery) || teamQuery.includes(tShort);
    });
    return filtered.length > 0 ? filtered : candidates;
  };

  // 1. Exact webName or full name match
  const exact = players.filter((p) => {
    const web = normalizeName(p.webName);
    const full = normalizeName(`${p.firstName} ${p.secondName}`);
    const second = normalizeName(p.secondName);
    return web === query || full === query || second === query;
  });
  if (exact.length > 0) return filterByTeam(exact)[0];

  // 2. Partial containment match (e.g. "I. Kiese Thelin" -> "Kiese Thelin")
  const tokens = query.split(' ').filter((t) => t.length >= 3);
  const partial = players.filter((p) => {
    const web = normalizeName(p.webName);
    const full = normalizeName(`${p.firstName} ${p.secondName}`);
    if (full.includes(query) || query.includes(web)) return true;
    return tokens.length > 0 && tokens.every((tok) => full.includes(tok));
  });
  if (partial.length > 0) return filterByTeam(partial)[0];

  return null;
}

export function importCustomStats(
  rawText: string,
  sourceName: string,
  players: Player[],
  teams: Team[],
): CustomMetricsState {
  const rows = parseRawRows(rawText);
  if (rows.length === 0) {
    throw new Error('Hittade inga rader att importera.');
  }

  const allKeys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const nameKey =
    allKeys.find((k) => NAME_KEYS.has(k.toLowerCase().trim())) ||
    allKeys.find((k) => typeof rows[0][k] === 'string' && String(rows[0][k]).trim().length > 0);

  if (!nameKey) {
    throw new Error('Hittade ingen spelarnamnskolumn (t.ex. "Spelare", "Namn" eller "name").');
  }

  const teamKey = allKeys.find((k) => TEAM_KEYS.has(k.toLowerCase().trim()));
  const metricKeys = allKeys.filter((k) => {
    const low = k.toLowerCase().trim();
    return k !== nameKey && k !== teamKey && !IGNORED_KEYS.has(low);
  });

  if (metricKeys.length === 0) {
    throw new Error('Hittade inga statistikkolumner att lägga till (t.ex. xG, xGA, xT, TiB).');
  }

  const teamById = new Map(teams.map((t) => [t.id, t]));
  const byPlayerId: Record<number, Record<string, number | string>> = {};
  const unmatchedNames: string[] = [];
  let matchedCount = 0;

  for (const row of rows) {
    const rawName = String(row[nameKey] ?? '').trim();
    if (!rawName) continue;
    const rawTeam = teamKey ? String(row[teamKey] ?? '').trim() : '';
    const matched = matchPlayer(rawName, rawTeam, players, teamById);

    if (!matched) {
      unmatchedNames.push(rawName);
      continue;
    }

    const metrics: Record<string, number | string> = {};
    for (const key of metricKeys) {
      metrics[key] = parseCellValue(row[key]);
    }
    byPlayerId[matched.id] = metrics;
    matchedCount++;
  }

  return {
    columns: metricKeys,
    byPlayerId,
    sourceName,
    importedAt: new Date().toISOString(),
    matchedCount,
    totalRows: rows.length,
    unmatchedNames: unmatchedNames.slice(0, 12),
  };
}

export function buildSampleCustomCsv(players: Player[], teams: Team[]): string {
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const top = [...players]
    .filter((p) => p.minutes > 0)
    .sort((a, b) => b.totalPoints - a.totalPoints)
    .slice(0, 12);

  if (top.length === 0) {
    return `Spelare;Lag;xG;xA;xT;TiB\nBesara;HAM;6.8;5.4;4.92;42`;
  }

  const lines = ['Spelare;Lag;xG;xA;xT;TiB'];
  for (const p of top) {
    const teamShort = teamById.get(p.teamId)?.shortName ?? '';
    const xg = Math.max(0.2, p.goalsScored * 0.88 + 0.4).toFixed(1);
    const xa = Math.max(0.1, p.assists * 0.85 + 0.3).toFixed(1);
    const xt = Math.max(0.4, (p.goalsScored * 0.25 + p.assists * 0.55 + p.form * 0.22)).toFixed(2);
    const tib = Math.max(8, Math.round(p.goalsScored * 6.5 + p.assists * 4 + (p.position === 4 ? 22 : 12)));
    lines.push(`${p.webName};${teamShort};${xg};${xa};${xt};${tib}`);
  }
  return lines.join('\n');
}
