import type { ComponentProps } from 'react';
import { I, type Sign } from './icons';

/** A round button of the player: its name comes under the pointer, with the key that does the same. */
export const B = ({ name, sign, cap, press, className = '', ...more }: { name: string; sign: Sign; cap?: string; press?: string } & Omit<ComponentProps<'button'>, 'name'>) => (
  <button type="button" className={`wp-b ${className}`} aria-label={name} aria-keyshortcuts={press} {...more}><I name={sign} /><i className="wp-tip" aria-hidden="true">{name}{cap && <kbd>{cap}</kbd>}</i></button>
);
