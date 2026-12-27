import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { api } from '../../api/client';
import type { Addresses } from '../../api/types';
import { Button, Field, Note } from '../../kit';
import { parts, said } from './api';
import type { Test } from './pieces';

/** The address of a program at home, with a button that looks for it, and with what is wrong with it under it. onFix: press it with an address that works. */
export function AddressField({ name, port, look, value, test, onChange, onFix }: { name: string; port: number; look: `/${string}`; value: string; test: Test; onChange: (value: string) => void; onFix: (address: string) => void }) {
  const [found, setFound] = useState(false), find = useMutation({ mutationFn: () => api<Addresses>('POST', look), onSuccess: ({ found: all }) => { if (all[0]) { setFound(true); onChange(all[0]); } } });
  const error: ReactNode = test.bad('address', value), works = error ? test.fail?.fix : null, [title, text] = find.error ? parts(said(find.error)!) : find.data && !find.data.found.length ? [`movo didn't find ${name}`, `Start it, or type its address: the name or number of the computer it runs on, and its port, which is usually ${port}.`] : [];
  return (
    <>
      <Field label="Address" value={value} onChange={onChange} mode="url" hint={`http://${location.hostname === 'localhost' ? '192.168.1.20' : location.hostname}:${port}`} error={error} help={found ? `Found ${name} on this network.` : undefined} />
      {works && <div className="co-fix"><Button icon="wand" onClick={() => onFix(works)}>{fixes(value, works)}</Button></div>}
      {!value && <div className="co-fix"><Button icon="wifi" disabled={find.isPending} onClick={() => find.mutate()}>{find.isPending ? 'Looking' : 'Look on this network'}</Button></div>}
      {title && !value && <Note tone="need" title={title}>{text}</Note>}
    </>
  );
}

const url = (address: string) => { try { return new URL(/^https?:\/\//.test(address.trim()) ? address.trim() : `http://${address.trim()}`); } catch { return null; } };
/** "Use port 8080 and test" when only the port was wrong. */
function fixes(typed: string, works: string) {
  const a = url(typed), b = url(works);
  return a && b && a.hostname === b.hostname && b.port ? `Use port ${b.port} and test` : `Use ${b?.host ?? works} and test`;
}
