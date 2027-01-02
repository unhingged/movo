/* Reading a picture small while pages show it large. On an iPhone and an Apple TV the small copy lies in memory under the address of the whole picture, and an <Image> that looks there first (cachePolicy memory-disk, as every Poster does) shows it: a cover with 96 pixels across a phone. Read from its file it has another address, and nobody shows that one. */
import { Image, type ImageSource } from 'expo-image';
import { Platform } from 'react-native';

/** The same picture as a file on the device, fetched first if it isn't there. For loadAsync() with a size. */
export async function onDevice(of: ImageSource & { uri: string }): Promise<ImageSource> {
  if (Platform.OS !== 'ios') return of;
  const there = () => Image.getCachePathAsync(of.uri), file = (await there()) ?? ((await Image.prefetch(of.uri, { headers: of.headers, cachePolicy: 'disk' })) ? await there() : null);
  if (!file) throw new Error('The picture did not come');
  return { uri: `file://${file}` };
}
