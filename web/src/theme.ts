/* Light, dark and less movement come from the system. There is no switch for them in movo, as Apple advises. */
const root = document.documentElement;
const follow = (query: string, set: (on: boolean) => void) => {
  const media = matchMedia(query);
  set(media.matches);
  media.addEventListener('change', () => set(media.matches));
};

follow('(prefers-color-scheme: dark)', (on) => (root.dataset.theme = on ? 'dark' : 'light'));
follow('(prefers-reduced-motion: reduce)', (on) => (root.dataset.motion = on ? 'less' : 'on'));

export const calm = () => root.dataset.motion !== 'on';
