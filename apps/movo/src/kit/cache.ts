/*
 * The pictures that movo keeps on an iPhone, an iPad or an Apple TV, so that nothing has to be fetched twice.
 * The device's side of expo-image has no limit of its own: it keeps everything that somebody looked at in the last week. On a test iPhone that became 5.7 GB in a day.
 * 1. Above KEPT, whatever nobody looked at for the longest time goes, down to half of it. That happens whenever somebody leaves the app.
 * 2. loadAsync() with a size stores the smaller copy as well, at full quality: 12 MB for a picture of 2. So a large picture is never read with a size (cache.test.ts).
 * 250 MB is the same as Android has by itself. There this call does nothing. The server keeps 1 GB (Art.cs).
 */
import { Image } from 'expo-image';
import { Platform } from 'react-native';

export const KEPT = 250_000_000;
if (Platform.OS === 'ios') Image.configureCache({ maxDiskSize: KEPT });
