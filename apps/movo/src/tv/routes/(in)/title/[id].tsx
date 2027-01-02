import { useLocalSearchParams } from 'expo-router';
import { TitlePage } from '@/tv/title';

/** ?season=2 opens that season. */
export default function Screen() { const { id, season } = useLocalSearchParams<{ id: string; season?: string }>(); return <TitlePage key={id} id={id} season={season ? Number(season) : undefined} />; }
