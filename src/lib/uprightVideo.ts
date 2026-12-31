import { requireOptionalNativeModule } from 'expo';

interface UprightVideoModule {
  start(): void;
  stop(): void;
}

/** From modules/upright-video. iPhone only: Android turns the screen itself. */
const native = requireOptionalNativeModule<UprightVideoModule>('UprightVideo');

/** Call for each new camera track, or it is sent sideways when rotation is locked. */
export function keepUpright(track: { _setVideoEffects(names: string[]): void }): void {
  if (!native) return;
  native.start();
  track._setVideoEffects(['upright']);
}

export function stopKeepingUpright(): void {
  native?.stop();
}
