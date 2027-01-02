import { focusOn, last } from '@/tv/stage/focus';

/** An Apple TV gives the focus to nothing that something else lies over, so the first page may have asked for it in vain while the opening was there. Whoever has it already keeps it. */
export const opened = () => { for (const ms of [40, 240]) setTimeout(() => { if (!last.view) focusOn(last.begin); }, ms); };
