/** A TV has no web view: Apple's has none at all, and the trailer opens in YouTube's own app there. So that part stays out of the TV build. */
const no = { platforms: { ios: null, android: null } };
module.exports = { dependencies: process.env.EXPO_TV === '1' ? { 'react-native-webview': no } : {} };
