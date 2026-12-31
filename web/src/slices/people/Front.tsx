import type { CSSProperties, ReactNode } from 'react';
import { Slot, useTitle } from '../../kit';
import { Brand } from '../../kit/Brand';
import { hasSlot } from '../../kit/Slot';
import './people.css';

/** The door: a wall of posters beside one short form. Never the household's own titles: whoever stands here isn't in yet. */
export function Front({ title, children }: { title: string; children: ReactNode }) {
  useTitle(title);
  return (
    <div className="me-door">
      <div className="me-wall" aria-hidden="true">{hasSlot('door-wall') ? <Slot name="door-wall" /> : HUES.map((h) => <span key={h} className="poster" style={{ '--h': h } as CSSProperties} />)}</div>
      <main className="me-in" aria-label="movo">
        <Brand />
        {children}
      </main>
    </div>
  );
}

const HUES = [212, 18, 262, 344, 190, 96, 32, 228, 300, 8, 160, 48];

/** After a refusal the cursor goes to the field to correct. */
export const backTo = (form: HTMLElement | null, field: string) => requestAnimationFrame(() => form?.querySelector<HTMLInputElement>(`[autocomplete="${field}"]`)?.focus());
