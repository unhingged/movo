import { useLocalSearchParams } from 'expo-router';
import { EpisodesSheet } from '@/phone/find/after';

/** Over the page of a series: every episode of a season as a list. */
export default function EpisodesRoute() { const { id = '', season } = useLocalSearchParams<{ id: string; season?: string }>(); return <EpisodesSheet id={id} season={season == null ? null : Number(season)} />; }
