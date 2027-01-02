import { useLocalSearchParams } from 'expo-router';
import { usePad } from '@/look';
import { PersonPage } from '@/phone/find/folk';
import { PadPerson } from '@/phone/pad/title/folk';

/** Somebody who makes films or is in them, and what of theirs is here. An account of movo has its page in people/. */
export default function Somebody() { const { id = '', name = '', pic, from } = useLocalSearchParams<{ id: string; name?: string; pic?: string; from?: string }>(); return usePad() ? <PadPerson id={id} name={name} pic={pic === '1'} from={from} /> : <PersonPage id={id} name={name} pic={pic === '1'} from={from} />; }
