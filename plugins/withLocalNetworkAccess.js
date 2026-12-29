const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

/**
 * The desktop app is reached over plain ws:// on the local network. Android
 * blocks unencrypted connections in release builds unless the app opts in,
 * so without this only debug builds could pair.
 */
module.exports = function withLocalNetworkAccess(config) {
  return withAndroidManifest(config, (cfg) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    application.$['android:usesCleartextTraffic'] = 'true';
    return cfg;
  });
};
