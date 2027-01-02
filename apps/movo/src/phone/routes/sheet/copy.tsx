import { useLocalSearchParams } from 'expo-router';
import { CopySheet } from '@/phone/find/after';

/** Over the page of a title: all about the copy that is here. */
export default function CopyRoute() { const { id = '' } = useLocalSearchParams<{ id: string }>(); return <CopySheet id={id} />; }
