/**
 * Skia is for the iPhone poster only (src/components/poster/renderPoster.ios.js). Android gets the poster
 * from the server (renderPoster.js) and must NOT compile Skia: its native code pushed the Android store
 * build past the EAS 45-minute limit (owner 2026-12-16: "keep it as 2 separate codes").
 */
module.exports = {
  dependencies: {
    '@shopify/react-native-skia': { platforms: { android: null } },
  },
};
