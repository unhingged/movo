import { runs, useMe } from '../../api/me';
import { Button } from '../../kit';
import type { Need } from '../../slice';
import { useCatalogue, useFolders } from './api';

/** Without folders movo has nowhere to look. */
export function useLibraryNeeds(): Need[] {
  const on = runs(useMe().data?.person), folders = useFolders().data, key = useCatalogue().data?.state;
  if (!on) return [];
  return [
    ...(key === 'missing' || key === 'refused' ? [{ id: 'no-key', order: 5, tone: 'need', icon: 'film', title: key === 'missing' ? 'No key for the movie database' : "The movie database doesn't accept the key", text: "movo can't find titles or posters without it.", acts: <Button to="/settings/tmdb">{key === 'missing' ? 'Add a key' : 'Put in a new one'}</Button> } satisfies Need] : []),
    ...(folders && !folders.length ? [{ id: 'no-folders', order: 10, tone: 'need', icon: 'folder', title: 'movo has no folders yet', text: 'It needs to know where your movies and series are.', acts: <Button to="/settings/folders">Add a folder</Button> } satisfies Need] : []),
  ];
}
