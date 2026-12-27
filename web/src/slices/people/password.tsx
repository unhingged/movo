import { useState } from 'react';
import { Button, Field, Icon } from '../../kit';

/** What the server refuses too (Words.cs), so somebody knows while they type. */
const USUAL = /^(?:(?:my|the)?(?:password|passw0rd|jelszo|jelszó|qwert[a-z]*|asdf[a-z]*|letmein|welcome|iloveyou|admin|movo|abc|abcd)+[\d\W_]*|\d{1,11}|(.)\1+)$/i;
const plain = (s: string) => s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export const usual = (password: string) => USUAL.test(password);
export const hasName = (password: string, name: string) => plain(name).length > 2 && plain(password).includes(plain(name));

/** "At least 8 characters, 3 more to go." */
export const atLeast8 = (password: string) => (password && password.length < 8 ? `At least 8 characters, ${8 - password.length} more to go.` : 'At least 8 characters.');

interface SecretProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  help?: string;
  /** It is being chosen, so a password manager offers a new one. */
  fresh?: boolean;
  autoFocus?: boolean;
  /** The larger eye of the setup guide. */
  big?: boolean;
}

/** A password, with an eye to look at it. */
export function Secret({ fresh, big, ...rest }: SecretProps) {
  const [seen, setSeen] = useState(false), icon = seen ? 'eyeoff' : 'eye', label = seen ? 'Hide the password' : 'Show the password', turn = () => setSeen(!seen);
  return <Field {...rest} type={seen ? 'text' : 'password'} auto={fresh ? 'new-password' : 'current-password'} end={big ? <Button plain icon={icon} label={label} onClick={turn} /> : <button type="button" className="me-eye" aria-label={label} onClick={turn}><Icon name={icon} /></button>} />;
}
