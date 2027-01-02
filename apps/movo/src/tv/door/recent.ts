import * as SecureStore from 'expo-secure-store';
import { onSession, session } from '@/api/session';

/* Who used this TV last. "Who is watching?" begins with them. Only their id, and it goes when they sign out here. */
const KEY = 'movo.recent';
let id: string | null = null;
void SecureStore.getItemAsync(KEY).then((was) => { id ??= was; }).catch(() => {});
onSession(() => {
  const { read, now, seats } = session();
  if (now && now !== id) { id = now; void SecureStore.setItemAsync(KEY, now).catch(() => {}); }
  else if (read && id && !seats.some((s) => s.id === id)) { id = null; void SecureStore.deleteItemAsync(KEY).catch(() => {}); }
});
export const recent = () => id;
