import type { OldFile } from '../../api/types';
import { Code, gb } from '../../kit';

/* A film from before movo. It goes only when somebody who runs movo says so after reading this, only that one file, and only once the new one is in its place.
   What goes back to the server is the file as this page showed it, so a yes never counts for another one */
const name = (o: OldFile) => o.path.split(/[\\/]/).at(-1);
const END = "This can't be undone. Subtitles you added yourself stay, and may not fit the new film.";

export const replaceOld = (o: OldFile, why = '') => ({ title: 'Replace the film you have?', text: `${why}movo deletes ${name(o)}, ${gb(o.size)}, once the new one is in its place. ${END}`, ok: 'Replace it', danger: true });
export const deleteOld = (o: OldFile) => ({ title: 'Delete the old one?', text: `movo deletes ${name(o)}, ${gb(o.size)}. ${END}`, ok: 'Delete it', danger: true });
export const OldPath = ({ of }: { of: OldFile }) => <><Code>{of.path}</Code>, {gb(of.size)}</>;
