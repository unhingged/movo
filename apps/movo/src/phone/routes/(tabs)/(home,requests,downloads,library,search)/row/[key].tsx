import { useLocalSearchParams } from 'expo-router';
import { useRow } from '@/api/titles';
import { Whole } from '@/phone/find/whole';

/** A row of Home as a page. */
export default function Row() {
  const { key = '', name = '' } = useLocalSearchParams<{ key: string; name: string }>();
  return <Whole title={name} of={useRow(key)} soon={key === 'soon'} plain={key === 'new'} places={key === 'trending'} />;
}
