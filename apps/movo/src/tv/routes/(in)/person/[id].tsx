import { useLocalSearchParams } from 'expo-router';
import { PersonPage } from '@/tv/folk';

/** Somebody who made a title or is in it. */
export default function Screen() { const { id = '', name = '', pic } = useLocalSearchParams<{ id: string; name?: string; pic?: string }>(); return <PersonPage key={id} id={id} name={name} pic={!!pic} />; }
