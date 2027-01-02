import { useLocalSearchParams } from 'expo-router';
import { runs, usePerson } from '@/api/client';
import { Note, Sheet } from '@/kit';
import { ClearSheet } from '@/phone/asks/ClearSheet';
import { AppSheet, DownloadSheet, FiledSheet, OrderSheet, RemoveSheet, RoomSheet, SpaceSheet } from '@/phone/downloads/Sheets';
import { AddSheet } from '@/phone/indexers/AddSheet';
import { EditSheet } from '@/phone/indexers/EditSheet';
import { ReportSheet } from '@/phone/indexers/ReportSheet';
import { TrySheet } from '@/phone/indexers/TrySheet';
import { HistorySheet, LanguagesSheet, LockedSheet, ServiceSheet } from '@/phone/subtitles/Sheets';

/**
 * Whatever has to be put right between movo and the world: a program that doesn't answer, no room, a download that has to go, a site to add or to sign in to again.
 * ?what=app&id=qBittorrent, room, order, space, remove, download, filed, add, edit, try, report, clear, languages, service, locked, subtitle-history
 */
export default function Connection() {
  const { what, id = '', now, check } = useLocalSearchParams<{ what: string; id?: string; now?: string; check?: string }>();
  if (!runs(usePerson())) return <Sheet title="Not for you" cancel="Close"><Note title="Only whoever runs movo can do this" /></Sheet>;
  switch (what) {
    case 'app': return <AppSheet id={id} />;
    case 'room': return <RoomSheet />;
    case 'order': return <OrderSheet />;
    case 'space': return <SpaceSheet id={id} />;
    case 'remove': return <RemoveSheet id={id} check={check === '1'} />;
    case 'download': return <DownloadSheet id={id} />;
    case 'filed': return <FiledSheet id={id} />;
    case 'edit': return <EditSheet id={id} now={now === '1'} />;
    case 'try': return <TrySheet id={id || undefined} />;
    case 'report': return <ReportSheet id={id} />;
    case 'clear': return <ClearSheet />;
    case 'languages': return <LanguagesSheet />;
    case 'service': return <ServiceSheet />;
    case 'locked': return <LockedSheet path={id} />;
    case 'subtitle-history': return <HistorySheet />;
    default: return <AddSheet />;
  }
}
