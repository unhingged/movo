import type { ComponentType, ReactNode } from 'react';
import type { Role } from './api/types';
import type { IconName } from './kit/icons';

export interface SliceRoute {
  path: `/${string}`;
  /** () => import('./People'), a file with the page as its default export. It loads when somebody goes there. */
  element: () => Promise<{ default: ComponentType }>;
  /** Without the sidebar, and open to somebody who isn't signed in. */
  bare?: boolean;
  /** Without the sidebar as well, and only for somebody who is signed in. */
  alone?: boolean;
  /** Who may see it. Everybody who is signed in, when left out. */
  roles?: Role[];
  /** The path of the sidebar entry this page belongs to. The page then has a back button. */
  parent?: `/${string}`;
  /** For a page that several entries lead to: the one somebody came from, by what the address asks. */
  under?: (asked: URLSearchParams) => `/${string}` | undefined;
}

export interface SliceNav {
  path: `/${string}`;
  label: string;
  icon: IconName;
  /** Low comes first. The first entry a person sees is also their home page. */
  order: number;
  /** A heading in the sidebar. In a narrow window everything in a group is behind More. */
  group?: string;
  roles?: Role[];
  /** How many wait for this person. A hook, so it may use useQuery. */
  badge?: () => number;
  /** A key that leads here from every page, as Ctrl or Cmd plus K does then. So only one entry has it: the search. */
  key?: string;
}

export interface Slice {
  routes: SliceRoute[];
  nav?: SliceNav[];
  setup?: SetupStep[];
  settings?: SettingsRow[];
  /** What this part draws in a page of another part: <Slot name="title-action" titleId={id} />. Each slot has its own props. */
  slots?: Record<string, ComponentType<any>>;
  /** What needs somebody who runs movo right now, for "Needs you" on the overview. A hook that is always called, so ask the server only when this person runs movo. */
  needs?: () => Need[];
}

/** One line under "Needs you". Its buttons act right there, as in problems() of the prototype's admin.js. */
export interface Need {
  id: string;
  /** Low comes first. Lines that fail stand before the requests that wait for a yes, all others after them. */
  order: number;
  tone?: 'fail' | 'need';
  icon?: IconName;
  /** In place of the icon, when the line is about one title. */
  poster?: { id: string; name: string };
  title: string;
  text: string;
  /** Where its title leads. */
  to?: string;
  acts?: ReactNode;
  /** Requests this line speaks for, so they aren't also shown as on their way. */
  requestIds?: string[];
  /** It doesn't count in the number next to Overview. */
  quiet?: boolean;
}

/** One step of the setup guide. The People slice draws the frame around it. */
export interface SetupStep {
  id: string;
  order: number;
  title: string;
  /** It can be skipped and done later. */
  optional?: boolean;
  /** Whether it is done already. A hook, so it may use useQuery. */
  useDone: () => boolean;
  /** False leaves the step out on this movo, such as a key that was given when it started. It mustn't change while somebody is on it. Undefined: not known yet. A hook. */
  useShown?: () => boolean | undefined;
  element: () => Promise<{ default: ComponentType<SetupStepProps> }>;
}

export interface SetupStepProps {
  onDone(): void;
  onSkip(): void;
}

/** One row on the settings page, which the Notify slice draws. */
export interface SettingsRow {
  path: `/${string}`;
  label: string;
  /** What it is set to now, such as "Good on a TV". A hook, so it may use useQuery. */
  sub?: () => string;
  icon: IconName;
  group: string;
  order: number;
  roles?: Role[];
  /** False leaves the row out for now. A hook, so it may use useQuery. Always shown, when left out. */
  useShown?: () => boolean;
  /** 'need' colours its icon while something about it needs a look. A hook, so it may use useQuery. */
  useTone?: () => 'fail' | 'need' | undefined;
}
