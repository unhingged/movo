import { Platform } from 'react-native';

/** Whether a layer can be mixed into what lies under it (mixBlendMode). An Android before 10 draws it over everything like paint, so there it's left out. */
export const MIXES = Platform.OS !== 'android' || Number(Platform.Version) >= 29;
