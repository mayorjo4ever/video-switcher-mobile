const { withAndroidManifest, AndroidConfig } = require('expo/config-plugins');

/**
 * Makes the screen follow how the phone is held, even with auto-rotate
 * switched off. The camera frames sent to the desktop are turned to match the
 * screen, so with a locked screen a sideways phone would send upright video.
 * app.json's own `orientation` setting cannot express this.
 */
module.exports = function withSensorOrientation(config) {
  return withAndroidManifest(config, (cfg) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    activity.$['android:screenOrientation'] = 'fullSensor';
    return cfg;
  });
};
