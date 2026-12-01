// Dynamic Expo config — spreads app.json and injects the iOS Google Maps API
// key from EXPO_PUBLIC_GOOGLE_MAPS_IOS_KEY so the key isn't hard-coded in
// source. The Android key stays in app.json for now.
const base = require('./app.json');

module.exports = ({ config }) => {
  const expoBase = base.expo || {};
  const iosKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_IOS_KEY;

  return {
    ...config,
    ...expoBase,
    ios: {
      ...(expoBase.ios || {}),
      // Pin the Apple Developer team so `expo prebuild` keeps paid signing on CI.
      appleTeamId: 'H5VK5T6R3F',
      config: {
        ...((expoBase.ios && expoBase.ios.config) || {}),
        ...(iosKey ? { googleMapsApiKey: iosKey } : {}),
      },
    },
  };
};
