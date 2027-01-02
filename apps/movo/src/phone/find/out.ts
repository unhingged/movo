import * as WebBrowser from 'expo-web-browser';

/** A page of somebody else, over movo. */
export const out = (url: string) => void WebBrowser.openBrowserAsync(url).catch(() => {});
