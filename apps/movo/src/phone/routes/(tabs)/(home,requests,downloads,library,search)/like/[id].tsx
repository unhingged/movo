import { useLocalSearchParams } from 'expo-router';
import { useAlike } from '@/api/titles';
import { Whole } from '@/phone/find/whole';

/** Everything that is like a title. Its page opens this: { pathname: '/like/[id]', params: { id, name } } */
export default function Like() {
  const { id = '', name } = useLocalSearchParams<{ id: string; name?: string }>();
  return <Whole title="More like this" under={name && `Titles like ${name}`} of={useAlike(id)} />;
}
