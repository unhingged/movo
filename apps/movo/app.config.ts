import type { ExpoConfig } from 'expo/config';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { AndroidConfig, type ConfigPlugin, withAndroidManifest, withAppBuildGradle, withDangerousMod, withGradleProperties, withMainActivity } from 'expo/config-plugins';
import { expo, name, version } from './store/app.json';

/**
 * One project, two builds. EXPO_TV=1 makes the one for Apple TV and Android TV, with its own screens (src/tv/routes);
 * without it, the one for phones and tablets (src/phone/routes). APP_VARIANT=development gives an app of its own next to
 * the one from the store. Without that, it is the one for the store: its test pages stay out (metro.config.js), and MOVO_BUILD says
 * the number of the build (store/number.ts). The name and the version stand in store/app.json.
 * Expo's computers make the ones for the stores (eas.json, store/send.ts). Expo keeps one of Apple's profiles for each app id, and the iPhone and the Apple TV share ours, so the Apple TV has a project of its own there: MOVO_EXPO=appletv.
 */
const tv = process.env.EXPO_TV === '1', dev = process.env.APP_VARIANT === 'development';
const id = dev ? 'com.unhingged.movo.dev' : 'com.unhingged.movo', build = Number(process.env.MOVO_BUILD ?? 1);
const appletv = process.env.MOVO_EXPO === 'appletv', projectId = expo[appletv ? 'appletv' : 'movo'], groups = { 'com.apple.security.application-groups': [`group.${id}`] }, shelf = tv && process.env.MOVO_SHELF !== '0';
// eas.json says so for every store app. Without a number of its own, a store would refuse it only at the very end
if (process.env.MOVO_STORE && !process.env.MOVO_BUILD) throw new Error('An app for a store needs MOVO_BUILD. store/send.ts and the workflows in .eas give it one');
if (!Number.isInteger(build) || build < 1) throw new Error(`MOVO_BUILD has to be a whole number, and not ${process.env.MOVO_BUILD}`);
const at = (w: number, h: number, what: string) => `./assets/tv/${what}-${w}x${h}.png`;

/** Android starts an app anew when somebody changes the size of the text. The layout follows by itself, so a page or a film that is open stays open */
const keepsOpen: ConfigPlugin = (c) => withAndroidManifest(c, (m) => {
  const main = AndroidConfig.Manifest.getMainActivityOrThrow(m.modResults).$, all = new Set((main['android:configChanges'] ?? '').split('|').filter(Boolean));
  // The same when a remote or a keyboard is connected to a TV in the middle of a film
  main['android:configChanges'] = [...all.add('fontScale').add('navigation').add('touchscreen')].join('|');
  return m;
});

/** The store shows an app only to TVs that have everything it says it needs, and Android adds needs by itself: Wi-Fi, though many TVs hang on a cable, and an upright screen, because of one window in a package. */
const needsLittle: ConfigPlugin = (c) => withAndroidManifest(c, (m) => {
  const has = (m.modResults.manifest['uses-feature'] ??= []);
  for (const name of ['android.hardware.wifi', 'android.hardware.screen.portrait', 'android.hardware.screen.landscape', 'android.hardware.camera', 'android.hardware.microphone']) if (!has.some((f) => f.$['android:name'] === name)) has.push({ $: { 'android:name': name, 'android:required': 'false' } });
  return m;
});

/** What movo's window doesn't take goes on to the media session of the film, and then one press on the play key counts twice. A spoken "pause" still reaches the session. */
const ownsPlayKeys: ConfigPlugin = (c) => withMainActivity(c, (m) => {
  const before = '  override fun getMainComponentName()', at = m.modResults.contents.lastIndexOf('  /**', m.modResults.contents.indexOf(before)), keys = ['PLAY_PAUSE', 'PLAY', 'PAUSE', 'STOP', 'NEXT', 'PREVIOUS', 'FAST_FORWARD', 'REWIND'].map((k) => `android.view.KeyEvent.KEYCODE_MEDIA_${k}`);
  if (at < 0) throw new Error('MainActivity looks different now, so the play keys would count twice');
  if (!m.modResults.contents.includes('fun dispatchKeyEvent')) m.modResults.contents = `${m.modResults.contents.slice(0, at)}  override fun dispatchKeyEvent(event: android.view.KeyEvent): Boolean =\n    super.dispatchKeyEvent(event) || event.keyCode in setOf(${keys.join(', ')})\n\n${m.modResults.contents.slice(at)}`;
  return m;
});

/** Expo makes the picture for the start in several sizes and loses the note that its colours are sRGB. Apple's devices then show them stronger than the app does, and the colour jumps when the app takes over. It has to be asked for before Expo's own step, because the last one asked for runs first. */
const trueColours: ConfigPlugin = (c) => withDangerousMod(c, ['ios', (m) => {
  const dir = `${m.modRequest.platformProjectRoot}/${m.modRequest.projectName}/Images.xcassets/SplashScreenLogo.imageset`, all = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.png')) : [];
  if (!all.length) throw new Error('The picture for the start is not there yet, so its colours would be wrong');
  // Right behind the head of a PNG, which is 33 bytes long: one byte of data, and its check sum
  for (const f of all) { const png = readFileSync(`${dir}/${f}`); if (!png.includes('sRGB')) writeFileSync(`${dir}/${f}`, Buffer.concat([png.subarray(0, 33), Buffer.from('0000000173524742' + '00' + 'aece1ce9', 'hex'), png.subarray(33)])); }
  return m;
}]);

/** Expo signs a finished Android app with a key that everybody has. Google takes none of those, so an app for the store stays unsigned until a key of our own signs it. */
const unsigned: ConfigPlugin = (c) => withAppBuildGradle(c, (m) => {
  const before = m.modResults.contents, at = before.indexOf('        release {'), line = '            signingConfig signingConfigs.debug\n', from = before.indexOf(line, at);
  if (at < 0 || from < 0) throw new Error('build.gradle looks different now, so the app for the store would get the key for testing');
  m.modResults.contents = before.slice(0, from) + before.slice(from + line.length);
  return m;
});

/** The camera brings a scanner for paper along, which is Google's and tells Google how it is doing. movo only reads codes. */
const noPaper: ConfigPlugin = (c) => withGradleProperties(c, (m) => {
  const key = 'expo.camera.document-scanner-enabled';
  m.modResults = [...m.modResults.filter((x) => x.type !== 'property' || x.key !== key), { type: 'property', key, value: 'false' }];
  return m;
});

const config: ExpoConfig = {
  name: dev ? `${name} Dev` : name,
  slug: appletv ? 'movo-appletv' : 'movo',
  owner: 'unhingged',
  version,
  scheme: 'movo',
  // Every picture of the icon is made by scripts/icon/make.mjs
  icon: './assets/images/icon.png',
  platforms: ['ios', 'android'],
  orientation: 'default',
  userInterfaceStyle: tv ? 'dark' : 'automatic',
  ios: {
    bundleIdentifier: id,
    buildNumber: String(build),
    supportsTablet: true,
    // Only the shelf of an Apple TV needs the group. But Apple keeps one list of rights for an app id, and Expo makes that list like the app it is building: an iPhone without the group would take it away from the Apple TV
    ...(!dev && { entitlements: groups }),
    // An Apple TV has layers instead, see below
    ...(!tv && { icon: { light: './assets/images/icon.png', dark: './assets/images/icon-dark.png', tinted: './assets/images/icon-tinted.png' } }),
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSLocalNetworkUsageDescription: 'movo runs on a computer in your home. This app looks for it on your Wi-Fi and talks to nothing else there.',
      // Plain http only inside the home. src/api/address.ts refuses it everywhere else
      NSAppTransportSecurity: {
        NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: true,
        // That covers addresses in numbers, .local and names without a dot. These endings are given out by routers at home too
        NSExceptionDomains: Object.fromEntries(['lan', 'home', 'internal', 'home.arpa'].map((end) => [end, { NSIncludesSubdomains: true, NSExceptionAllowsInsecureHTTPLoads: true }])),
      },
    },
  },
  android: {
    package: id,
    versionCode: build,
    adaptiveIcon: { foregroundImage: './assets/images/icon-front.png', monochromeImage: './assets/images/icon-mono.png', backgroundColor: '#fff4e6' },
    // Expo adds these for every package that could use them. A TV has no camera, and the store would hide the app from TVs because of it
    blockedPermissions: ['RECORD_AUDIO', 'SYSTEM_ALERT_WINDOW', 'READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE', ...(tv ? ['CAMERA', 'POST_NOTIFICATIONS', 'RECEIVE_BOOT_COMPLETED'] : [])].map((p) => `android.permission.${p}`),
  },
  // Expo has to know before it begins that there is a second part to sign. The plugin below makes it
  extra: { eas: { ...(projectId && { projectId }), ...(shelf && { build: { experimental: { ios: { appExtensions: [{ targetName: 'TopShelf', bundleIdentifier: `${id}.TopShelf`, entitlements: groups }] } } } }) } },
  plugins: [
    ['expo-router', { root: tv ? './src/tv/routes' : './src/phone/routes' }],
    // The opening begins with the same picture, in the same size and place (src/opening). A TV is always dark, and an Apple TV has twice as many points as an Android TV
    trueColours as unknown as string,
    ['expo-splash-screen', { image: `./assets/images/splash${tv ? '-dark' : ''}.png`, imageWidth: 160, backgroundColor: tv ? '#0b0c0e' : '#f3f3f5', dark: { image: './assets/images/splash-dark.png', backgroundColor: '#0b0c0e' }, ...(tv && { ios: { imageWidth: 320 } }) }],
    ['expo-font', { fonts: ['Regular', 'SemiBold', 'Bold', 'Heavy'].map((n) => `./assets/fonts/MovoSans-${n}.ttf`) }],
    // Android has no list of home addresses for this, so address.ts looks at them there too. The store wants 64 bit, and many TVs and sticks only have 32. The other two kinds are for emulators
    ['expo-build-properties', { android: { usesCleartextTraffic: true, ...(!dev && { buildArchs: ['armeabi-v7a', 'arm64-v8a'] }) } }],
    ['expo-video', { supportsBackgroundPlayback: !tv, supportsPictureInPicture: !tv }],
    // Its code could ask for a face, so Apple wants a sentence, although movo never asks. An Apple TV has nothing that could look
    ['expo-secure-store', { faceIDPermission: tv ? false : 'movo never asks for your face. Only the part that keeps your sign-in safe could.' }],
    ...([keepsOpen, noPaper, ...(dev ? [] : [unsigned]), ...(tv ? [needsLittle, ownsPlayKeys, ...(shelf ? ['./plugins/top-shelf/app.plugin.ts'] : [])] : [])] as unknown as NonNullable<ExpoConfig['plugins']>),
    // Expo takes the camera along without being asked, with sentences of its own, so a TV has to say no. What reads the codes on Android is Google's too, and stays out of TVs.
    // A camera can also hear. movo never does, but Apple looks for a sentence wherever the code for it is
    ['expo-camera', tv ? { cameraPermission: false, microphonePermission: false, recordAudioAndroid: false, barcodeScannerEnabled: false } : { cameraPermission: 'movo reads the code in an invite or on a TV with the camera. It keeps no pictures.', recordAudioAndroid: false, microphonePermission: 'movo never listens. Only the part that reads codes with the camera could.' }],
    // expo-notifications waits in package.json, under "autolinking": nothing uses it yet, and it brings Google's Firebase and twenty permissions along. When messages come to phones, it leaves that list and gets
    // { icon: './assets/images/notification.png', color: '#e67f2e', mode: 'production' } here. Then the answers about privacy change too (docs/privacy.md)
    ...(tv ? [] : ['expo-web-browser']),
    ['@react-native-tvos/config-tv', {
      isTV: tv,
      androidTVRequired: tv,
      androidTVBanner: './assets/tv/banner.png',
      appleTVImages: {
        iconLayers: { front: at(1280, 768, 'front'), middle: at(1280, 768, 'middle'), back: at(1280, 768, 'back') },
        iconSmallLayers: { front: at(400, 240, 'front'), middle: at(400, 240, 'middle'), back: at(400, 240, 'back') },
        iconSmall2xLayers: { front: at(800, 480, 'front'), middle: at(800, 480, 'middle'), back: at(800, 480, 'back') },
        topShelf: at(1920, 720, 'shelf'), topShelf2x: at(3840, 1440, 'shelf'), topShelfWide: at(2320, 720, 'shelf'), topShelfWide2x: at(4640, 1440, 'shelf'),
      },
    }],
  ],
};

export default config;
