@file:Suppress("DEPRECATION") // android.hardware.Camera, still used by WebRTC on old phones

package expo.modules.cameralight

import android.hardware.Camera
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CameraMetadata
import android.hardware.camera2.CaptureFailure
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.TotalCaptureResult
import android.os.Handler
import android.util.Range
import android.view.Surface
import org.webrtc.CameraEnumerationAndroid.CaptureFormat
import org.webrtc.VideoCapturer

/** The camera is still opening or is being switched: worth trying again. */
class CameraNotReadyException : Exception("The camera is not ready yet")

class NoLightException : Exception("This camera has no light")

/**
 * Turns the phone's light on while WebRTC is using the camera.
 *
 * Android refuses CameraManager.setTorchMode() for a camera that is in use, so
 * the light has to be part of the running camera session's own request. WebRTC
 * has no API for that and keeps the session private, hence the reflection. The
 * names below are those of org.jitsi:webrtc 124; CameraLightTest fails if an
 * update changes them.
 */
object CameraLight {
  fun set(
    capturer: VideoCapturer,
    on: Boolean,
    requireLight: Boolean = true,
    done: (Throwable?) -> Unit
  ) {
    val session: Any
    val handler: Handler
    try {
      session = capturer.read<Any>("currentSession") ?: throw CameraNotReadyException()
      handler = session.read<Handler>("cameraThreadHandler")!!
    } catch (e: Throwable) {
      done(e)
      return
    }
    // The session may only be touched on the camera's own thread.
    val posted = handler.post {
      try {
        if (session.javaClass.name == "org.webrtc.Camera1Session") {
          setOnCamera1(session, on)
          done(null)
        } else {
          setOnCamera2(session, handler, on, requireLight, done)
        }
      } catch (e: IllegalStateException) {
        done(CameraNotReadyException()) // closed in the meantime
      } catch (e: Throwable) {
        done(e)
      }
    }
    if (!posted) done(CameraNotReadyException())
  }

  private fun setOnCamera1(session: Any, on: Boolean) {
    val camera = session.read<Camera>("camera")!!
    val parameters = camera.parameters
    if (parameters.supportedFlashModes?.contains(Camera.Parameters.FLASH_MODE_TORCH) != true) {
      throw NoLightException()
    }
    parameters.flashMode =
      if (on) Camera.Parameters.FLASH_MODE_TORCH else Camera.Parameters.FLASH_MODE_OFF
    camera.parameters = parameters
  }

  /**
   * Replaces the session's repeating request with the same one plus the light.
   * Everything except FLASH_MODE mirrors Camera2Session.onConfigured().
   */
  private fun setOnCamera2(
    session: Any,
    handler: Handler,
    on: Boolean,
    requireLight: Boolean,
    done: (Throwable?) -> Unit
  ) {
    val characteristics = session.read<CameraCharacteristics>("cameraCharacteristics")!!
    if (requireLight && characteristics.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) != true) {
      throw NoLightException()
    }
    val captureSession =
      session.read<CameraCaptureSession>("captureSession") ?: throw CameraNotReadyException()
    val device = session.read<CameraDevice>("cameraDevice") ?: throw CameraNotReadyException()
    val surface = session.read<Surface>("surface") ?: throw CameraNotReadyException()
    val framerate = session.read<CaptureFormat>("captureFormat")!!.framerate
    val fpsUnit = session.read<Int>("fpsUnitFactor")!!

    val request = device.createCaptureRequest(CameraDevice.TEMPLATE_RECORD).apply {
      set(
        CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE,
        Range(framerate.min / fpsUnit, framerate.max / fpsUnit)
      )
      set(CaptureRequest.CONTROL_AE_MODE, CameraMetadata.CONTROL_AE_MODE_ON)
      set(CaptureRequest.CONTROL_AE_LOCK, false)
      set(
        CaptureRequest.FLASH_MODE,
        if (on) CameraMetadata.FLASH_MODE_TORCH else CameraMetadata.FLASH_MODE_OFF
      )
      fun supports(key: CameraCharacteristics.Key<IntArray>, mode: Int) =
        characteristics.get(key)?.contains(mode) == true
      if (supports(
          CameraCharacteristics.LENS_INFO_AVAILABLE_OPTICAL_STABILIZATION,
          CameraMetadata.LENS_OPTICAL_STABILIZATION_MODE_ON
        )
      ) {
        set(
          CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE,
          CameraMetadata.LENS_OPTICAL_STABILIZATION_MODE_ON
        )
        set(
          CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE,
          CameraMetadata.CONTROL_VIDEO_STABILIZATION_MODE_OFF
        )
      } else if (supports(
          CameraCharacteristics.CONTROL_AVAILABLE_VIDEO_STABILIZATION_MODES,
          CameraMetadata.CONTROL_VIDEO_STABILIZATION_MODE_ON
        )
      ) {
        set(
          CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE,
          CameraMetadata.CONTROL_VIDEO_STABILIZATION_MODE_ON
        )
      }
      if (supports(
          CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES,
          CameraMetadata.CONTROL_AF_MODE_CONTINUOUS_VIDEO
        )
      ) {
        set(CaptureRequest.CONTROL_AF_MODE, CameraMetadata.CONTROL_AF_MODE_CONTINUOUS_VIDEO)
      }
      addTarget(surface)
    }

    // Report back once the camera has really taken a picture this way.
    val callback = object : CameraCaptureSession.CaptureCallback() {
      private var reported = false

      override fun onCaptureCompleted(
        s: CameraCaptureSession,
        r: CaptureRequest,
        result: TotalCaptureResult
      ) = report(null)

      override fun onCaptureFailed(
        s: CameraCaptureSession,
        r: CaptureRequest,
        failure: CaptureFailure
      ) = report(CameraNotReadyException())

      override fun onCaptureSequenceAborted(s: CameraCaptureSession, sequenceId: Int) =
        report(CameraNotReadyException())

      private fun report(error: Throwable?) {
        if (reported) return
        reported = true
        done(error)
      }
    }
    captureSession.setRepeatingRequest(request.build(), callback, handler)
  }
}

/** Reads a private field, wherever in the class hierarchy it is declared. */
internal inline fun <reified T> Any.read(name: String): T? = readField(this, name) as T?

@PublishedApi
internal fun readField(target: Any, name: String): Any? {
  var type: Class<*>? = target.javaClass
  while (type != null) {
    val field = type.declaredFields.firstOrNull { it.name == name }
    if (field != null) {
      field.isAccessible = true
      return field.get(target)
    }
    type = type.superclass
  }
  throw NoSuchFieldException("${target.javaClass.name}.$name")
}
