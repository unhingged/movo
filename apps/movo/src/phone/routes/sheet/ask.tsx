import { useLocalSearchParams } from 'expo-router';
import type { ComponentType } from 'react';
import type { WrongKind } from '@/api/types';
import { About, Ask, Better, What, type Of } from '@/phone/find/sheets';

const WHAT: Record<string, ComponentType<Of>> = { ask: Ask, about: About, wrong: What, better: Better };

/** Over the page of a title: asking for it, all about it, something is wrong, another copy. ?id=…&what=better&season=2&kind=language, and seasons=1,2 for asking. */
export default function AskSheet() {
  const { id = '', what = 'ask', seasons, season, kind } = useLocalSearchParams<{ id: string; what?: string; seasons?: string; season?: string; kind?: WrongKind }>(), One = WHAT[what] ?? Ask;
  return <One id={id} seasons={seasons?.split(',').map(Number)} season={season == null ? null : Number(season)} kind={kind ?? null} />;
}
