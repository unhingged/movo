import { afterAll, describe, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import eas from '../eas.json';
import app from './app.json';
import { APPS } from './send';
import { onMain, TAGS, told } from './tag';

const flow = (name: string) => Bun.YAML.parse(readFileSync(join(import.meta.dirname, '../.eas/workflows', name), 'utf8')) as any;

describe('A tag', () => {
  test('has the app made that it names, however it is written', () => {
    expect(told('ios/0.8.0', '0.8.0')).toEqual(['iphone']);
    expect(told('iOS/0.8.0', '0.8.0')).toEqual(['iphone']);
    expect(told('tvOS/0.8.0', '0.8.0')).toEqual(['appletv']);
    expect(told('Android/0.8.0', '0.8.0')).toEqual(['android']);
    expect(told('AndroidTV/0.8.0', '0.8.0')).toEqual(['androidtv']);
    expect(told('apps/0.8.0', '0.8.0')).toEqual(['iphone', 'appletv', 'android', 'androidtv']);
  });
  test('may ask for the same version once more', () => expect(told('ios/0.8.0-2', '0.8.0')).toEqual(['iphone']));
  test('with another number than the app has makes nothing', () => expect(told('ios/0.8.1', '0.8.0')).toContain('0.8.1'));
  test('that is none of ours makes nothing', () => {
    for (const tag of ['', 'v0.8.0', 'ios', 'ios/', 'ios/0.8', 'ios/0.8.0-', 'ios/0.8.0-0', 'ios/0.8.0/2', 'windows/0.8.0', 'constructor/0.8.0', 'ios/0.8.0\napps=[]', 'x ios/0.8.0']) expect(typeof told(tag, '0.8.0')).toBe('string');
  });
  test('reaches every app, and each one alone', () => {
    for (const name of Object.keys(APPS) as (keyof typeof APPS)[]) expect(Object.values(TAGS)).toContainEqual([name]);
  });
});

describe('A commit', () => {
  const dir = mkdtempSync(join(tmpdir(), 'movo-tag-test-')), git = (...args: string[]) => execFileSync('git', ['-C', dir, '-c', 'user.name=x', '-c', 'user.email=x@example.com', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  git('init', '-b', 'main'); git('commit', '--allow-empty', '-m', 'one'); const first = git('rev-parse', 'HEAD');
  git('commit', '--allow-empty', '-m', 'two'); git('checkout', '-b', 'beside'); git('commit', '--allow-empty', '-m', 'three'); const beside = git('rev-parse', 'HEAD');
  test('on main may be tagged, an older one too', () => expect(onMain(first, dir)).toBe(true));
  test('on another branch may not', () => expect(onMain(beside, dir)).toBe(false));
});

describe('The workflows at Expo', () => {
  const all = { movo: flow('build.yml'), 'movo-appletv': flow('build-appletv.yml') }, jobs = Object.values(all).flatMap((w) => Object.entries(w.jobs as Record<string, any>).map(([id, j]) => ({ id, w, ...j })));
  const builds = jobs.filter((j) => j.type === 'build');
  test('begin with the tags that are known here, and with no other', () => {
    const begins = (w: any) => (w.on.push.tags as string[]).map((t) => { expect(t).toEndWith('/*'); const apps = told(t.replace('*', app.version)); expect(typeof apps).toBe('object'); return [t.toLowerCase(), apps as string[]] as const; });
    expect([...new Set(Object.values(all).flatMap(begins).map(([t]) => t))].sort()).toEqual(Object.keys(TAGS).map((t) => `${t}/*`).sort());
    // Each one only with tags that have something for it
    for (const w of Object.values(all)) for (const [, apps] of begins(w)) expect(Object.values(w.jobs as Record<string, any>).some((j) => j.type === 'build' && apps.includes(j.params.profile))).toBe(true);
  });
  test('keep to their own project, because both see every tag', () => { for (const [slug, w] of Object.entries(all)) expect(w.on.push.if).toBe(`\${{ app.slug == '${slug}' }}`); });
  test('make every app once, when the tag names it and after the tests', () => {
    expect(builds.map((j) => j.params.profile).sort()).toEqual(Object.keys(APPS).sort());
    for (const j of builds) {
      const one = APPS[j.params.profile as keyof typeof APPS];
      expect([j.id, j.needs, j.if, j.params.platform]).toEqual([j.params.profile, ['check'], `\${{ contains(fromJSON(needs.check.outputs.apps), '${j.params.profile}') }}`, one.on]);
      expect(j.env).toEqual({ MOVO_BUILD: `\${{ needs.check.outputs.${one.tv ? 'tv' : 'phone'} }}` });
      expect(JSON.stringify(j.w.jobs.check.steps)).toContain('bun run test');
    }
  });
  test('give nothing to a store that nobody has looked into', () => {
    const gives = jobs.filter((j) => j.type === 'submit' || j.type === 'testflight');
    // A second try for each, which only comes when the first one failed
    expect(gives.filter((j) => !j.if).map((j) => j.params.profile).sort()).toEqual(['appletv', 'iphone']);
    expect(gives.filter((j) => j.if).map((j) => [j.params.profile, j.after, j.if]).sort()).toEqual(['appletv', 'iphone'].map((of) => [of, ['testflight'], "${{ after.testflight.status == 'failure' }}"]));
    for (const j of gives) {
      const of = j.params.profile as string;
      // The other type asks for a paid plan at Expo
      expect(j.type).toBe('submit');
      expect(j.needs).toEqual([of, `look_${of}`]); expect(j.params.build_id).toBe(`\${{ needs.${of}.outputs.build_id }}`);
      expect(j.w.jobs[`look_${of}`].needs).toEqual([of]); expect(JSON.stringify(j.w.jobs[`look_${of}`].steps)).toContain('store/look.ts');
    }
  });
  test('ask for the tag where Expo fills it in: for a whole job, and not for one step', () => {
    for (const j of jobs) for (const s of j.steps ?? []) expect('env' in s).toBe(false);
    for (const w of Object.values(all)) expect(Object.keys(w.jobs.check.env)).toEqual(['TAG', 'COMMIT']);
  });
  test('use the same bun as the builds', () => { for (const w of Object.values(all)) expect(JSON.stringify(w.jobs.check.steps)).toContain(`bun@${eas.build.store.bun}`); });
});
