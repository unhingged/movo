import { useLocalSearchParams, useRouter } from 'expo-router';
import type { View } from '@/lost/flow';
import { Ways } from '@/lost/Ways';

/** The ways out while movo doesn't answer, on an iPhone and an iPad. It is there with and without a sign-in. On Android lost/Sheets.tsx draws it, over the page that speaks. */
export default function WaysSheet() {
  const { view = 'ways', alone } = useLocalSearchParams<{ view?: View; alone?: string }>(), router = useRouter();
  return <Ways view={view} alone={alone === '1'} close={() => { if (router.canGoBack()) router.back(); }} />;
}
