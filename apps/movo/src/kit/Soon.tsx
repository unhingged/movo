import { Page } from './Page';
import { T } from '../look';

/** A screen that isn't made yet: its name and nothing else. Whoever makes it replaces the whole file of the route. */
export const Soon = ({ name, large }: { name: string; large?: boolean }) => <Page title={name} large={large}><T tone="label2">{name}</T></Page>;
