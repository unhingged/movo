import { arrive } from '@/shelf/arrive';

/** Links that open the app. On a TV they come from the Home Screen: Play and More Info on what movo shows there. movo://test is what a test hands over, and src/api/lent.ts reads it, only while building. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try { return new URL(path, 'movo://app').host === 'test' ? '/' : arrive(path); } catch { return '/'; }
}
