import { Linking } from 'react-native';

/** YouTube's own app when it is there, otherwise the browser. */
export const outside = (url: string) => void Linking.openURL(url).catch(() => {});
