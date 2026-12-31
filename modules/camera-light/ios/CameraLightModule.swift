import AVFoundation
import ExpoModulesCore

/// Unlike on Android, the light can be set directly while WebRTC is using the
/// camera. The track is not needed: the light belongs to the back camera, and
/// iOS switches it off by itself when that camera stops.
public class CameraLightModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CameraLight")

    // Same error codes as on Android.
    AsyncFunction("setLight") { (_: String, on: Bool, promise: Promise) in
      // The camera WebRTC picks for "environment".
      guard
        let camera = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
        camera.hasTorch
      else {
        promise.reject("ERR_NO_LIGHT", "This phone has no light")
        return
      }
      // False while the phone is too hot, for example.
      guard camera.isTorchAvailable || !on else {
        promise.reject("ERR_LIGHT", "The light is not available right now. The phone may be too hot.")
        return
      }
      do {
        try camera.lockForConfiguration()
        camera.torchMode = on ? .on : .off
        camera.unlockForConfiguration()
        promise.resolve(nil)
      } catch {
        promise.reject("ERR_LIGHT", error.localizedDescription)
      }
    }
  }
}
