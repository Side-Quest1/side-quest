module.exports = ({ config }) => {
  const androidGoogleMapsApiKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;
  const iosGoogleMapsApiKey = process.env.GOOGLE_MAPS_IOS_API_KEY;
  const hasAndroid = Boolean(androidGoogleMapsApiKey);
  const hasIOS = Boolean(iosGoogleMapsApiKey);
  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      ...(hasAndroid || hasIOS ? [["react-native-maps", { androidGoogleMapsApiKey, iosGoogleMapsApiKey }]] : []),
    ],
    extra: { ...config.extra, googleMaps: { android: hasAndroid, ios: hasIOS } },
  };
};
