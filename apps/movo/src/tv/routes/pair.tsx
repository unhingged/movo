import { useLocalSearchParams } from 'expo-router';
import { In } from '@/tv/door/In';

/** The TV knows where movo is, and nobody is signed in. at=code: from "Somebody else", straight to the code. */
export default function Pair() { return <In begin={useLocalSearchParams<{ at?: string }>().at === 'code' ? 'code' : 'first'} />; }
