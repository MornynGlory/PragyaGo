// Dynamic Expo config — spreads app.json and wires up the react-native-maps
// config plugin so iOS gets its Google Maps API key via the plugin (the
// legacy expo.ios.config.googleMapsApiKey route pulls in react-native-maps'
// `react-native-google-maps` podspec, which upstream no longer ships).
// Android keeps its key in app.json's android.config.googleMaps.apiKey.
const base = require('./app.json');

module.exports = ({ config }) => {
  const expoBase = base.expo || {};
  const iosKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_IOS_KEY;
  const androidKey =
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY ||
    expoBase?.android?.config?.googleMaps?.apiKey;

  // Merge react-native-maps into existing plugins without duplicating it;
  // leave every other plugin exactly as app.json declares it.
  const basePlugins = Array.isArray(expoBase.plugins) ? [...expoBase.plugins] : [];
  const rnMapsIdx = basePlugins.findIndex((p) => {
    if (typeof p === 'string') return p === 'react-native-maps';
    return Array.isArray(p) && p[0] === 'react-native-maps';
  });
  const rnMapsOpts = {};
  if (iosKey) rnMapsOpts.iosGoogleMapsApiKey = iosKey;
  if (androidKey) rnMapsOpts.androidGoogleMapsApiKey = androidKey;
  const rnMapsEntry = ['react-native-maps', rnMapsOpts];
  if (rnMapsIdx >= 0) basePlugins[rnMapsIdx] = rnMapsEntry;
  else basePlugins.push(rnMapsEntry);

  return {
    ...config,
    ...expoBase,
    ios: {
      ...(expoBase.ios || {}),
      // Pin the Apple Developer team so `expo prebuild` keeps paid signing on CI.
      appleTeamId: 'H5VK5T6R3F',
    },
    plugins: basePlugins,
  };
};
