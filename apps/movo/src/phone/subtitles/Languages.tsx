import { useState } from 'react';
import type { SubtitleLanguage } from '@/api/types';
import { Chip, Chips } from '@/phone/parts/Chip';
import { few, inOrder } from './words';

/** Languages to switch. The last one stays, because without any there is nothing to look for. */
export function LanguageChips({ all, chosen, onChange }: { all: SubtitleLanguage[]; chosen: string[]; onChange: (codes: string[]) => void }) {
  const [more, setMore] = useState(false), shown = more ? inOrder(all) : few(all, chosen);
  return (
    <Chips label="Languages">
      {shown.map((l) => { const on = chosen.includes(l.code); return <Chip key={l.code} on={on} onPress={() => { if (!on || chosen.length > 1) onChange(on ? chosen.filter((c) => c !== l.code) : [...chosen, l.code]); }}>{l.name}</Chip>; })}
      {!more && shown.length < all.length && <Chip icon="plus" onPress={() => setMore(true)}>More languages</Chip>}
    </Chips>
  );
}
