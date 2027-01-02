import type { ReactNode } from 'react';
import type { PageProps } from './props';

/** A TV has none of it. */
export const PadPage = (_: PageProps): ReactNode => null;
export const PadFrame = (_: { title: string; children: unknown }): ReactNode => null;
export const useBarOver = (_title: string, _past: boolean) => {};
