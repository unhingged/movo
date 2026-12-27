import { useState } from 'react';
import type { AppKind, AppView } from '../../api/types';
import { Group, Load, Page, Row } from '../../kit';
import { useIndexers } from '../indexers/api';
import { APPS, useApps } from './api';
import { AppSheet, Working } from './AppSheet';

export default function Apps() {
  const some = !!useApps().data?.length;
  return (
    <Page title="Download apps">
      <AppList />
      {some && <Group><Row icon="arrow" title="Where downloads go" sub="The temporary folder, and what happens when one is finished" to="/settings/places" /></Group>}
    </Page>
  );
}

/** The connected ones, and what can be added. Also in the setup guide. */
export function AppList() {
  const q = useApps(), sites = useIndexers().data, [open, setOpen] = useState<{ of?: AppView; start?: AppKind }>();
  return (
    <>
      <Load of={q}>{(all) => {
        const has = (k: AppKind) => all.some((a) => a.kind === k), more = (Object.keys(APPS) as AppKind[]).filter((k) => !has(k)), need = !!all.length && sites?.map((x) => x.site.protocol).find((p) => !has(p === 'usenet' ? 'sabnzbd' : 'qBittorrent'));
        return (
          <Group foot={need ? `You have ${need === 'usenet' ? 'a Usenet indexer, which needs SABnzbd' : 'a torrent indexer, which needs qBittorrent'}.` : 'movo picks the release, the download app fetches it, movo puts the file in the library.'}>
            {all.map((a) => <Row key={a.kind} icon="download" title={a.name} sub={`${APPS[a.kind].for}. ${a.answers ? `Version ${a.version}${a.folder && a.folder.ours !== a.folder.theirs ? `, ${a.folder.theirs} is ${a.folder.ours} for movo` : ''}` : "Doesn't answer"}`} trail={<Working on={a.answers} />} onClick={() => setOpen({ of: a })} />)}
            {more[0] && <Row icon="plus" title={all.length ? `Add ${APPS[more[0]].name}` : 'Connect a download app'} sub={all.length ? APPS[more[0]].for : 'qBittorrent or SABnzbd'} onClick={() => setOpen(all.length ? { start: more[0] } : {})} />}
          </Group>
        );
      }}</Load>
      {open && <AppSheet {...open} of={open.of && (q.data?.find((a) => a.kind === open.of!.kind) ?? open.of)} onClose={() => setOpen(undefined)} />}
    </>
  );
}
