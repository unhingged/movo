import { useMe } from '../../api/me';
import type { IndexerView } from '../../api/types';
import { Button, CopyLine, Sheet } from '../../kit';
import { useSites } from './api';

const long = (at: string) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** What somebody can pass on so that a site gets mended for everyone. movo itself sends nothing. */
export function ReportSheet({ of: x, onClose }: { of: IndexerView; onClose: () => void }) {
  const version = useMe().data?.version, shelf = useSites().data?.list, page = shelf?.report?.replace('{site}', encodeURIComponent(x.site.id === 'file' ? '' : x.site.id));
  return (
    <Sheet title="Report it" onClose={onClose} cancel="Done">
      <p className="soft co-gap">{page ? 'This opens a public page at GitHub, so that somebody can mend it for everyone. Everybody there can see which site you use. You can read and change it before you send it.' : 'Copy these lines and pass them on to the people who make movo, so that somebody can mend it for everyone.'}</p>
      <CopyLine label="Site" value={x.name} />
      <CopyLine label="What is wrong" value={x.trouble?.repair ? 'The results come back, but without names and sizes' : x.trouble?.title ?? 'The results can no longer be read'} />
      <CopyLine label="Versions" value={`movo ${version ?? ''}${shelf?.at ? `, list of ${long(shelf.at)}` : ''}`} />
      {page && <p className="si-send"><Button icon="open" href={page}>Open the report page</Button></p>}
      <p className="soft co-gap">It doesn't hold your name, your sign-in there, or anything you searched for.</p>
    </Sheet>
  );
}
