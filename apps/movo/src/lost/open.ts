import { router } from 'expo-router';
import { Platform } from 'react-native';
import { tell, type View } from './flow';

/** An iPhone's own sheet lies over everything, so there it is a route. Android draws its sheets with the pages, under the page that speaks, so there it is a window of its own (Sheets.tsx). */
export const ROUTE = Platform.OS === 'ios';

export function openWays(view: View, alone = false) { if (ROUTE) router.push({ pathname: '/sheet/ways', params: { view, ...(alone ? { alone: '1' } : {}) } }); else tell({ sheet: { view, alone } }); }
