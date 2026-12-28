import { useState } from 'react';
import { Page } from '../../kit';
import { Questions } from './Questions';

/** Everything movo asks about files and downloads, one question at a time. */
export default function Asks() {
  const [lit, setLit] = useState<string | null>(null);
  return <Page title="movo asks" light={lit ? [lit, 0.5] : null}><Questions onLight={setLit} /></Page>;
}
