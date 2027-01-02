import { Redirect } from 'expo-router';
import { useSession } from '@/api/session';

/** An address this app doesn't have, from an old link. Nobody can do anything with an error here, so it goes to the first screen. While nobody is signed in, "/" is closed, and going there would leave the TV black. */
export default function Lost() { const { base, now } = useSession(); return <Redirect href={base && now ? '/' : '/find'} />; }
