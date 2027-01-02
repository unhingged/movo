const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const config = getDefaultConfig(__dirname);
// In the TV build, button.tv.tsx takes the place of button.tsx
if (process.env.EXPO_TV === '1') config.resolver.sourceExts = [...config.resolver.sourceExts.map((e) => `tv.${e}`), ...config.resolver.sourceExts];
// The native projects of this app hold copies of many files. Only these folders: packages have folders called ios too
const here = (folder) => new RegExp(`^${path.resolve(__dirname, folder).replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\\/.*`);
config.resolver.blockList = [].concat(config.resolver.blockList ?? [], [here('ios'), here('android'), here('.native')]);
// Test pages, and what a test may ask for, are only in the development app. store/look.ts looks into the finished one for them
if (process.env.APP_VARIANT !== 'development') config.resolver.blockList.push(/\/src\/phone\/routes\/kit[^/]*\.tsx$/);

module.exports = config;
