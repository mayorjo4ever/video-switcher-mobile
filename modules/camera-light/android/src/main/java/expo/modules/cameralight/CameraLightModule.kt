package expo.modules.cameralight

import com.facebook.react.bridge.ReactContext
import com.oney.WebRTCModule.WebRTCModule
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.webrtc.VideoCapturer

class CameraLightModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CameraLight")

    // Rejects with ERR_CAMERA_NOT_READY (try again), ERR_NO_LIGHT or ERR_LIGHT.
    AsyncFunction("setLight") { trackId: String, on: Boolean, promise: Promise ->
      val finish = { error: Throwable? ->
        when (error) {
          null -> promise.resolve(null)
          is CameraNotReadyException -> promise.reject("ERR_CAMERA_NOT_READY", error.message, error)
          is NoLightException -> promise.reject("ERR_NO_LIGHT", error.message, error)
          else -> promise.reject("ERR_LIGHT", error.toString(), error)
        }
      }
      try {
        CameraLight.set(findCapturer(trackId), on, done = finish)
      } catch (e: Throwable) {
        finish(e)
      }
    }
  }

  private fun findCapturer(trackId: String): VideoCapturer {
    val context = appContext.reactContext as? ReactContext ?: throw CameraNotReadyException()
    val webrtc = context.getNativeModule(WebRTCModule::class.java) ?: throw CameraNotReadyException()
    val tracks = webrtc.read<Any>("getUserMediaImpl")!!.read<Map<String, Any>>("tracks")!!
    val controller = tracks[trackId]?.read<Any>("videoCaptureController")
    return controller?.read<VideoCapturer>("videoCapturer") ?: throw CameraNotReadyException()
  }
}
