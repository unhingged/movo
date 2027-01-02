import { useLocalSearchParams } from 'expo-router';
import { EpisodesPage } from '@/phone/pad/title/episodes';

/** All episodes of a series, on a tablet. A phone has them in a sheet over the page of the series. ?season=2 opens that season. */
export default function Episodes() { const { id = '', season } = useLocalSearchParams<{ id: string; season?: string }>(); return <EpisodesPage id={id} season={season ? Number(season) : undefined} />; }
