import { lazy, type ComponentType } from 'react';
import type { Role } from './api/types';
import { give } from './kit/Slot';
import type { Need, SettingsRow, SetupStep, SetupStepProps, Slice } from './slice';

/* Every folder in slices/ with an index.tsx is part of the app. Nothing here changes when one is added. */
const slices = Object.values(import.meta.glob<{ default: Slice }>('./slices/*/index.tsx', { eager: true })).map((m) => m.default);
const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;

export const routes = slices.flatMap((s) => s.routes);
export const nav = slices.flatMap((s) => s.nav ?? []).sort(byOrder);
give(slices.map((s) => s.slots ?? {}));

const steps: (SetupStep & { Body: ComponentType<SetupStepProps> })[] = slices.flatMap((s) => s.setup ?? []).sort(byOrder).map((s) => ({ ...s, Body: lazy(s.element) }));
const rows: SettingsRow[] = slices.flatMap((s) => s.settings ?? []).sort(byOrder);

/** The setup guide's steps from every part, in order. Draw <step.Body onDone onSkip /> inside a <Suspense>. */
export const setupSteps = () => steps;

/** Everything that needs somebody now, from every part, in order. The list of parts never changes, so the hooks keep their order. */
export const useNeeds = (): Need[] => slices.flatMap((s) => s.needs?.() ?? []).sort(byOrder);

/** The settings page's rows from every part, in order. With a role: only what that person may open. */
export const settingsRows = (role?: Role) => rows.filter((r) => !role || !r.roles || r.roles.includes(role));
