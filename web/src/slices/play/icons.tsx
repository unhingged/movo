import { Icon, type IconName } from '../../kit';

/* The player's own signs, drawn for movo in the same weight as the others. */
const ten = (back: boolean) => `<path d="${back ? 'M12 4.5a8.5 8.5 0 1 1-8.5 8.5' : 'M12 4.5a8.5 8.5 0 1 0 8.5 8.5'}"/><path d="${back ? 'M14.9 1.6 12 4.5l2.9 2.9' : 'M9.1 1.6 12 4.5 9.1 7.4'}"/><path stroke-width="1.5" d="M8.3 11.4l1.8-1.3v5.9"/><rect stroke-width="1.5" x="12.5" y="10.1" width="3.7" height="5.9" rx="1.85"/>`;
const OWN = {
  back10: ten(true), on10: ten(false),
  sound: '<path d="M11 5 6.5 9H3v6h3.5L11 19z"/><path d="M15 9a4.2 4.2 0 0 1 0 6M17.8 6a8.4 8.4 0 0 1 0 12"/>', mute: '<path d="M11 5 6.5 9H3v6h3.5L11 19z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>',
  full: '<path d="M8.5 3.5h-5v5M15.5 3.5h5v5M8.5 20.5h-5v-5M15.5 20.5h5v-5"/>', unfull: '<path d="M3.5 8.5h5v-5M20.5 8.5h-5v-5M3.5 15.5h5v5M20.5 15.5h-5v5"/>',
  small: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><rect x="12" y="11.5" width="6.5" height="5" rx="1" fill="currentColor"/>',
  wave: '<path d="M3 10.500v3M7.500 7v10M12 3.500v17M16.500 8v8M21 10.500v3"/>',
};
export type Sign = keyof typeof OWN | IconName;

export function I({ name }: { name: Sign }) {
  const own = OWN[name as keyof typeof OWN];
  return own ? <svg className="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: own }} /> : <Icon name={name as IconName} />;
}
