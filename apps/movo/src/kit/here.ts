import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';

/** Whether this page is the one in front, and stands still. Going away counts at once. Coming back counts when the page over it has gone into its cover: whatever is drawn or starts to move before that takes pictures away from it. */
export function useHere() {
  const on = useIsFocused(), [stands, stand] = useState(on);
  useEffect(() => { if (!on) { stand(false); return; } const n = setTimeout(() => stand(true), LANDS); return () => clearTimeout(n); }, [on]);
  return on && stands;
}
/** An iPhone takes 0.9 s until it says that a page is gone. */
const LANDS = 1000;
