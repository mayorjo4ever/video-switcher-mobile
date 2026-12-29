import { requireOptionalNativeModule } from 'expo';

interface CameraLightModule {
  setLight(trackId: string, on: boolean): Promise<void>;
}

/** From modules/camera-light. Android only. */
const native = requireOptionalNativeModule<CameraLightModule>('CameraLight');

export const canControlLight = native !== null;

const RETRY_DELAY_MS = 300;
const MAX_ATTEMPTS = 10;

/** Waits for a camera that is still opening. */
export async function setCameraLight(trackId: string, on: boolean): Promise<void> {
  if (!native) throw new Error('The light cannot be controlled on this phone');
  for (let attempt = 1; ; attempt++) {
    try {
      await native.setLight(trackId, on);
      return;
    } catch (err) {
      if ((err as { code?: string }).code !== 'ERR_CAMERA_NOT_READY' || attempt === MAX_ATTEMPTS) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }
}
