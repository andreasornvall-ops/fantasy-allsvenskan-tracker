import { useCallback, useState } from 'react';

const TAGS_STORAGE_KEY = 'fa_tracker_player_tags_v1';

export const PRESET_PLAYER_TAGS = [
  { id: 'penalties', label: 'Straffläggare', short: 'STR', cls: 'border-amber-400/50 bg-amber-400/15 text-amber-300' },
  { id: 'setpieces', label: 'Hörnor / Frispark', short: 'FAST', cls: 'border-sky-400/50 bg-sky-400/15 text-sky-300' },
  { id: 'captain', label: 'Kaptenskandidat', short: 'KAP', cls: 'border-emerald-400/50 bg-emerald-400/15 text-emerald-300' },
  { id: 'rotation', label: 'Rotationsrisk', short: 'ROT', cls: 'border-rose-400/50 bg-rose-400/15 text-rose-300' },
  { id: 'target', label: 'Köp-mål', short: 'MÅL', cls: 'border-purple-400/50 bg-purple-400/15 text-purple-300' },
] as const;

export type PresetTagId = (typeof PRESET_PLAYER_TAGS)[number]['id'];

export interface PlayerAnnotation {
  tags: PresetTagId[];
  note: string;
}

export type PlayerAnnotationsMap = Record<number, PlayerAnnotation>;

function readAnnotations(): PlayerAnnotationsMap {
  try {
    const raw = localStorage.getItem(TAGS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PlayerAnnotationsMap) : {};
  } catch {
    return {};
  }
}

function persistAnnotations(map: PlayerAnnotationsMap) {
  try {
    localStorage.setItem(TAGS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function usePlayerTags() {
  const [annotations, setAnnotations] = useState<PlayerAnnotationsMap>(() => readAnnotations());

  const toggleTag = useCallback((playerId: number, tag: PresetTagId) => {
    setAnnotations((prev) => {
      const cur = prev[playerId] ?? { tags: [], note: '' };
      const has = cur.tags.includes(tag);
      const nextTags = has ? cur.tags.filter((t) => t !== tag) : [...cur.tags, tag];
      const next = { ...prev };
      if (nextTags.length === 0 && !cur.note.trim()) {
        delete next[playerId];
      } else {
        next[playerId] = { ...cur, tags: nextTags };
      }
      persistAnnotations(next);
      return next;
    });
  }, []);

  const setNote = useCallback((playerId: number, note: string) => {
    setAnnotations((prev) => {
      const cur = prev[playerId] ?? { tags: [], note: '' };
      const trimmed = note.trim();
      const next = { ...prev };
      if (cur.tags.length === 0 && !trimmed) {
        delete next[playerId];
      } else {
        next[playerId] = { ...cur, note };
      }
      persistAnnotations(next);
      return next;
    });
  }, []);

  return { annotations, toggleTag, setNote };
}
