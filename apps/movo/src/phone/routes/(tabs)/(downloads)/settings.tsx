import { useRouter, type Href } from 'expo-router';
import { runs, usePerson } from '@/api/client';
import { faults, useApps, usePlaces, usePlayer, useTags } from '@/api/downloads';
import { useCatalogue, useFolders } from '@/api/library';
import { useSubtitlesView } from '@/api/mine';
import { useNeeds } from '@/api/needs';
import { unwell, useHealth } from '@/api/notes';
import { useBackups, useBusy, useQuality, useScores, useServer } from '@/api/server';
import type { QualitySettings } from '@/api/types';
import { Button, Empty, Group, Page, Row } from '@/kit';
import { ago, list, type IconName, type Tone } from '@/look';

const good = (q: QualitySettings) => {
  const name = (id: string) => q.all.find((x) => x.id === id)?.name ?? '', low = (id: string) => (q.all.find((x) => x.id === id)?.ready ? name(id).toLowerCase().replace('tv', 'TV') : name(id));
  return q.movies === q.series ? name(q.movies) : `${name(q.movies)} for movies, ${low(q.series)} for series`;
};

/** How movo is set up, one line each, after web/src/slices/notify/Settings.tsx. What is changed with a keyboard next to the server leads to the page that says so. */
export default function Settings() {
  const router = useRouter(), me = usePerson(), boss = runs(me), owner = me.role === 'owner', there: Href = '/browser';
  const folders = useFolders().data, tags = useTags().data, places = usePlaces().data, apps = useApps().data, player = usePlayer().data, key = useCatalogue().data?.state, quality = useQuality().data, scores = useScores().data, busy = useBusy().data, subs = useSubtitlesView().data, needs = useNeeds(), health = useHealth().data, backups = useBackups().data, version = useServer().data?.version;
  if (!boss) return <Page title="Settings" large><Empty icon="settings" title="Only for whoever runs movo" action={<Button onPress={() => router.navigate('/')}>Home</Button>}>What is yours to change is under your name.</Empty></Page>;
  const fault = faults(places)[0]?.[1], silent = apps?.find((a) => !a.answers), last = backups?.backups.find((x) => x.here), sick = !!health && unwell(health).length > 0, refused = scores?.omdb.state === 'refused', asks = needs.some((n) => n.icon === 'captions');
  const row = (icon: IconName, title: string, sub: string | undefined, to: Href, tone?: Tone) => <Row key={title} icon={icon} tone={tone} title={title} sub={sub || undefined} onPress={() => router.push(to)} />;
  return (
    <Page title="Settings" large>
      <Group head="Library">
        {row('folder', 'Folders', folders && (folders.map((f) => f.path).join(', ') || 'None yet'), folders?.length ? '/storage' : there)}
        {row('tag', 'Tags and folders', tags && (tags.rules.map((r) => `${r.says} go to ${r.path}`).join('. ') || 'Every download gets tags. No rules yet'), there)}
        {row('arrow', 'Where downloads go', places && apps && (fault?.title ?? (apps.length ? `A film waits in ${places.unfinished.path ?? places.finished.path ?? 'a folder'}, then goes to your library` : 'Nothing downloads yet')), there, fault && 'need')}
        {row('wand', 'Quality', quality && good(quality), there)}
        {(key === 'missing' || key === 'refused') && row('film', 'Movie database', key === 'missing' ? 'Needs a key' : "The key doesn't work any more", there, 'need')}
        {row('captions', 'Subtitles', subs && (subs.service === 'off' ? 'Not set up. movo can find them for everything' : asks ? 'Something needs you' : list(subs.home.map((l) => l.name))), '/subtitles', asks ? 'need' : undefined)}
        {row('star', 'Scores', scores && ([scores.imdb.on && 'IMDb', scores.omdb.on && scores.omdb.key && 'Rotten Tomatoes, Metacritic'].filter(Boolean).join(', ') || 'TMDB only'), there, refused ? 'need' : undefined)}
      </Group>
      <Group head="Watching and downloading">
        {row('play', 'Playing', busy && (!busy.watching ? 'Nobody is watching' : busy.watching === 1 ? '1 person is watching' : `${busy.watching} people are watching`), there)}
        {row('download', 'Download apps', apps && (apps.map((a) => `${a.name}${a.answers ? '' : ", doesn't answer"}`).join('. ') || 'None yet'), silent ? { pathname: '/sheet/connection', params: { what: 'app', id: silent.kind } } : there, silent && 'need')}
        {row('play', 'Jellyfin', player && (!player.connected ? 'Not connected' : player.answers ? 'Connected' : "Doesn't answer"), there)}
      </Group>
      <Group head="This server">
        {row('bell', 'Notifications', 'What reaches the people who run movo', there)}
        {row('health', 'Health', health && (sick ? 'Something needs a look' : 'Everything is fine'), '/health', sick ? 'need' : undefined)}
        {row('backup', 'Backup', backups && (last ? `Last copy ${ago(last.madeAt).toLowerCase()}` : 'No copy yet'), owner ? '/server' : there)}
        {row('info', 'About movo', version && `Version ${version}`, owner ? '/server' : there)}
      </Group>
    </Page>
  );
}
