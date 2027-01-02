import { useState, type ReactNode } from 'react';
import { View as Box } from 'react-native';
import { problem } from '@/api/client';
import { useChange, useEpisodes } from '@/api/requests';
import type { RequestPage, RequestWish, SeasonPick } from '@/api/types';
import { Button, Pick, Press } from '@/kit';
import { CORNER, haptic, Icon, LIFT, many, SIZE, T, useColours, useDark, useLarge, usePad } from '@/look';
import { asked, seasonsOf, useChoices, type Choice as Line } from './model';
import { Path, type View } from './view';
import { day } from './words';

// ---------- One choice, with what each answer gets under its name ----------

function Pills<V extends string>({ label, value, items, onChange }: { label: string; value: V; items: { value: V; name: string; sub?: string; none?: boolean }[]; onChange: (v: V) => void }) {
  // When nothing fits whatever is pressed, saying so under each one is noise
  const c = useColours(), large = useLarge(), pad = usePad(), dead = items.every((x) => x.none), two = !large && items.length > 3;
  return (
    <Box accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: large ? 'column' : 'row', flexWrap: two ? 'wrap' : 'nowrap', padding: 3, borderRadius: CORNER.card(16), backgroundColor: c.fill }}>
      {items.map(({ value: v, name, sub, none }) => {
        const on = v === value;
        return (
          <Press key={v} role="radio" label={[name, !dead && sub].filter(Boolean).join(', ')} state={{ selected: on, checked: on }} round={CORNER.card(13, -3)} onPress={() => { if (!on) { haptic.choose(); onChange(v); } }} style={large ? undefined : two ? { width: '50%' } : { flex: 1 }}>
            <Box collapsable={false} style={{ minHeight: pad ? 48 : 54, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, paddingVertical: 5, borderRadius: CORNER.card(13, -3), backgroundColor: on ? c.chosen : 'transparent', ...(on ? { shadowColor: '#0e0f12', shadowOpacity: 0.14, shadowRadius: 5, shadowOffset: { width: 0, height: 1 }, elevation: 2 } : {}) }}>
              <T kind="smallStrong" center numberOfLines={large ? undefined : 1} adjustsFontSizeToFit={!large} minimumFontScale={0.85} tone={none && !on && !dead ? 'label2' : 'label'} style={{ lineHeight: pad ? 21 : 22, fontWeight: on ? '700' : '600' }}>{name}</T>
              {!!sub && !dead && <T kind="tiny" center num numberOfLines={large ? undefined : 1} adjustsFontSizeToFit={!large} minimumFontScale={0.85} tone={none && on ? 'need' : on ? 'label' : 'label2'} style={{ lineHeight: pad ? 15 : 16, ...(pad ? { fontSize: 12 } : {}), letterSpacing: 0, fontWeight: '500' }}>{sub}</T>}
            </Box>
          </Press>
        );
      })}
    </Box>
  );
}

const Bad = ({ children }: { children: string }) => <Box accessibilityRole="alert" style={{ flexDirection: 'row', gap: 7, marginTop: 9 }}><Icon name="warn" size={SIZE.iconSmall} tone="need" grows /><T kind="small" tone="need" style={{ flex: 1 }}>{children}</T></Box>;
/** Lines on one card, with a hairline between them. inset: where that begins. */
export function Card({ children, inset = 16 }: { children: ReactNode[]; inset?: number }) {
  const c = useColours(), dark = useDark(), all = children.flat().filter(Boolean);
  return <Box style={{ borderRadius: SIZE.card, backgroundColor: c.card, overflow: 'hidden', boxShadow: LIFT.card[dark ? 'dark' : 'light'] }}>{all.map((x, i) => <Box key={i}>{i > 0 && <Box style={{ height: 1, marginBottom: -1, zIndex: 1, marginLeft: inset, backgroundColor: c.sep }} />}{x}</Box>)}</Box>;
}
/** On a tablet the name of a choice stands at its left. low: beside something that is lower than the others. */
function Choice({ label, bad, low, children }: { label: string; bad?: string; low?: boolean; children: ReactNode }) {
  const pad = usePad(), large = useLarge(), inside = <>{children}{!!bad && <Bad>{bad}</Bad>}</>;
  if (pad && !large) return <Box style={{ flexDirection: 'row', gap: 14, paddingHorizontal: 16, paddingVertical: 14 }}><T style={{ width: 74, paddingTop: low ? 8 : 14, fontWeight: '600' }}>{label}</T><Box style={{ flex: 1, minWidth: 0 }}>{inside}</Box></Box>;
  return <Box style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16, gap: 9 }}><T style={{ fontWeight: '600' }}>{label}</T><Box>{inside}</Box></Box>;
}
const last = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

export function Choices({ sheet: _, ...v }: View) {
  const { p, admin, changed } = v, pad = usePad(), r = p.request, { head, lines, seasons, reset, ...all } = useChoices(v), to = useChange(r.id), wrong = all.wrong ?? problem(to.error, 'folderId') ?? problem(to.error);
  return (
    <Box>
      <Box style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', minHeight: 25, marginHorizontal: 4, marginBottom: 10 }}>
        <T kind={pad ? 'strong' : 'head'} accessibilityRole="header">{head}</T>
        {reset && <Button plain icon="undo" busy={reset.busy} onPress={reset.press} style={{ marginVertical: -10, marginRight: -10 }}>{reset.label}</Button>}
      </Box>
      {!!wrong && <Box style={{ marginHorizontal: 4, marginBottom: 12 }}><Bad>{wrong}</Bad></Box>}
      <Card>{[
        r.kind === 'series' && <Choice key="seasons" label="Seasons"><Seasons p={p} onChange={seasons} /></Choice>,
        ...lines.map(({ key, label, value, items, set, bad }: Line) => (
          <Choice key={key} label={label} bad={bad}>
            {key === 'sound' && items.length > 4 ? <Pick label={label} value={value} items={items.map((x): [string, string] => [x.value, x.name])} onChange={set} /> : <Pills label={label} value={value} items={items} onChange={set} />}
          </Choice>
        )),
        admin && p.folders.length > 0 && (
          <Choice low key="folder" label="Folder">
            <Box style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 6 }}><Pick label="Folder" value={p.wish.folderId ?? ''} items={[['', 'movo chooses'], ...p.folders.map((f): [string, string] => [f.id, last(f.path)])]} onChange={(f) => { changed('folder'); to.mutate({ folderId: f }); }} />{p.goes && <Path>{p.goes}</Path>}</Box>
          </Choice>
        ),
      ]}</Card>
    </Box>
  );
}

// ---------- Seasons and episodes ----------

const GAP = 8;

function Seasons({ p, onChange }: { p: RequestPage; onChange: (...picks: SeasonPick[]) => void }) {
  const c = useColours(), large = useLarge(), pad = usePad(), [open, setOpen] = useState(false), [room, setRoom] = useState(0), { cells, chosen, count, all } = seasonsOf(p, onChange);
  const columns = Math.max(1, Math.floor((room + GAP) / ((large ? 170 : 96) + GAP))), width = Math.floor((room - GAP * (columns - 1)) / columns);
  return (
    <>
      <Box accessibilityLabel="Seasons" onLayout={(e) => setRoom(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP, minHeight: 54 }}>
        {room > 0 && cells.map(({ season: s, name, sub, label, here, on: is, alone, flip }) => {
          const inside = (
            <Box style={{ minHeight: 54, justifyContent: 'center', paddingHorizontal: is ? 10.25 : 11, paddingVertical: is ? 5.25 : 6, borderRadius: 13, backgroundColor: is || here ? 'transparent' : c.fill, borderWidth: is ? 1.75 : 1, borderColor: is ? c.key : here ? c.sep : 'transparent' }}>
              <T kind="strong" num style={{ fontSize: 18, ...(pad ? { lineHeight: 22 } : {}) }}>{name}</T>
              <T kind="tiny" num tone={here ? 'ready' : 'label2'} style={pad ? undefined : { fontSize: 14, lineHeight: 19 }}>{sub}</T>
              {here ? <Box style={{ position: 'absolute', top: 9, right: 9 }}><Icon name="check" size={15} tone="ready" bold={3} /></Box> : is && <Box style={{ position: 'absolute', top: 7, right: 7, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: c.key }}><Icon name="check" size={11} color={c.onkey} bold={3.6} /></Box>}
            </Box>
          );
          // The last one stays: a request for nothing is a declined request
          return here ? <Box key={s.number} accessible accessibilityLabel={label} style={{ width }}>{inside}</Box>
            : <Press key={s.number} role="checkbox" round={13} label={label} state={{ checked: is }} hint={alone ? 'At least one season stays' : undefined} disabled={alone} onPress={() => { haptic.choose(); flip(); }} style={{ width }}>{inside}</Press>;
        })}
      </Box>
      <Box style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 6, marginBottom: -8, marginRight: -9, marginLeft: 2 }}>
        <T kind="small" tone="label2" num style={{ marginRight: 'auto' }}>{many(count, 'episode')}</T>
        <Small onPress={() => setOpen(!open)}>{open ? 'Close episodes' : 'Pick episodes'}</Small>
        {all && <Small onPress={() => { haptic.choose(); all(); }}>All seasons</Small>}
      </Box>
      {open && chosen.map((s) => <Episodes key={s.number} titleId={p.request.titleId} season={s.number} value={p.wish} onChange={onChange} />)}
    </>
  );
}
const Small = ({ children, onPress }: { children: string; onPress: () => void }) => <Press label={children} onPress={onPress} round={22}>{({ pressed }) => <Box style={{ minHeight: SIZE.hit, justifyContent: 'center', paddingHorizontal: 9, opacity: pressed ? 0.5 : 1 }}><T kind="smallStrong" tone="label2">{children}</T></Box>}</Press>;

/** Single episodes of one season, each a small button with its number. */
function Episodes({ titleId, season, value: w, onChange }: { titleId: string; season: number; value: RequestWish; onChange: (pick: SeasonPick) => void }) {
  const c = useColours(), eps = useEpisodes(titleId, season), can = eps.data?.filter((e) => !e.here).map((e) => e.number) ?? [], some = w.episodes.filter((e) => e.season === season).map((e) => e.number), now = w.seasons.includes(season) ? can : some;
  const flip = (n: number) => {
    haptic.choose();
    const next = now.includes(n) ? now.filter((x) => x !== n) : [...now, n].sort((a, b) => a - b);
    // Nothing left to ask for would be another thing than asking for less
    if (next.length || w.episodes.some((e) => e.season !== season) || w.seasons.some((s) => s !== season)) onChange({ season, episodes: next.length === can.length ? null : next });
  };
  return (
    <Box style={{ marginTop: 14, gap: 6 }}>
      <T kind="tiny" tone="label2">{season ? `Season ${season}` : 'Specials'}</T>
      {eps.error ? <Bad>{problem(eps.error) ?? "The episodes didn't load."}</Bad> : (
        <Box style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {(eps.data ?? []).map((e) => {
            const on = now.includes(e.number), says = `${e.name}${e.here ? ', here already' : !e.out && e.airs ? `, out ${day(e.airs)}` : ''}`;
            return <Press key={e.number} role="checkbox" round={10} disabled={e.here} state={{ checked: on }} label={`Season ${season}, episode ${e.number}${says && `, ${says.replace(/^, /, '')}`}`} onPress={() => flip(e.number)}><Box style={{ minWidth: SIZE.hit, minHeight: SIZE.hit, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, backgroundColor: on || e.here ? 'transparent' : c.fill, borderWidth: 1.5, borderColor: on ? c.key : e.here ? c.sep : 'transparent' }}><T kind="smallStrong" num tone={e.here ? 'ready' : on ? 'label' : 'label2'}>{e.number}</T></Box></Press>;
          })}
        </Box>
      )}
    </Box>
  );
}

// ---------- Afterwards: the same lines, without the controls ----------

const Fact = ({ label, children }: { label: string; children: ReactNode }) => { const large = useLarge(); return <Box accessible style={{ flexDirection: large ? 'column' : 'row', gap: large ? 2 : 12, paddingHorizontal: 16, paddingVertical: 12 }}><T tone="label2" style={{ width: large ? undefined : 84 }}>{label}</T><Box style={{ flex: large ? undefined : 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 10 }}>{children}</Box></Box>; };
const B = ({ children }: { children: string }) => <T style={{ fontWeight: '600' }}>{children}</T>;

export function Summary({ sheet: _, ...v }: View) {
  return (
    <Box>
      <T kind={usePad() ? 'strong' : 'head'} accessibilityRole="header" style={{ marginHorizontal: 4, marginBottom: 10 }}>What was asked for</T>
      <Card>{asked(v).map(({ key, label, value, more, path }) => <Fact key={key} label={label}>{path ? <Path>{value}</Path> : <B>{value}</B>}{!!more && <T kind="small" tone="label2">{more}</T>}</Fact>)}</Card>
    </Box>
  );
}
