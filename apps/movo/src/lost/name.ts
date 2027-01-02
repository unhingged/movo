import { useEffect } from 'react';
import { useMe } from '@/api/client';
import { useMyNews } from '@/api/mine';
import { knowHome, session } from '@/api/session';

/** What a home is called. Somebody who never named their movo has "Home" there, and with two of them that says nothing. */
export const homeName = (server?: string | null, owner?: string | null, or = 'movo') => (server && server !== 'Home' && server !== 'movo' ? server : owner ? `${owner}'s home` : or);

/** For whatever is there while somebody is in: keeps the name of this home for the list of homes, which also has to work when this one is out of reach. */
export function useHomeName() {
  const me = useMe().data, owner = useMyNews().data?.owner, name = homeName(me?.serverName, owner), role = me?.person?.role;
  useEffect(() => { if (role) knowHome(owner || name !== 'movo' ? name : session().name ?? name, role); }, [name, owner, role]);
}
