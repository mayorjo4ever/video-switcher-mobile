package expo.modules.cameralight

import android.Manifest
import android.hardware.camera2.CameraCharacteristics
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.rule.GrantPermissionRule
import com.oney.WebRTCModule.WebRTCModule
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.webrtc.Camera2Enumerator
import org.webrtc.CameraVideoCapturer
import org.webrtc.CapturerObserver
import org.webrtc.EglBase
import org.webrtc.PeerConnectionFactory
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoFrame

/** Runs against the real WebRTC library and a real camera session. */
class CameraLightTest {
  @get:Rule
  val permission: GrantPermissionRule = GrantPermissionRule.grant(Manifest.permission.CAMERA)

  private val context = InstrumentationRegistry.getInstrumentation().targetContext

  @Test
  fun lightChangesWhileVideoKeepsRunning() {
    PeerConnectionFactory.initialize(
      PeerConnectionFactory.InitializationOptions.builder(context).createInitializationOptions()
    )
    val log = CopyOnWriteArrayList<String>()
    val cameras = Camera2Enumerator(context)
    val name = cameras.deviceNames.first { cameras.isBackFacing(it) }
    val capturer = cameras.createCapturer(name, object : CameraVideoCapturer.CameraEventsHandler {
      override fun onCameraError(error: String) { log.add("error: $error") }
      override fun onCameraDisconnected() { log.add("disconnected") }
      override fun onCameraFreezed(error: String) { log.add("frozen: $error") }
      override fun onCameraOpening(camera: String) { log.add("opening $camera") }
      override fun onFirstFrameAvailable() { log.add("first frame") }
      override fun onCameraClosed() { log.add("closed") }
    })
    val egl = EglBase.create()
    val helper = SurfaceTextureHelper.create("light-test", egl.eglBaseContext)
    val frames = AtomicInteger()
    val firstFrames = CountDownLatch(5)
    capturer.initialize(helper, context, object : CapturerObserver {
      override fun onCapturerStarted(success: Boolean) {}
      override fun onCapturerStopped() {}
      override fun onFrameCaptured(frame: VideoFrame) {
        frames.incrementAndGet()
        firstFrames.countDown()
      }
    })

    fun set(on: Boolean, requireLight: Boolean): Throwable? {
      val result = LinkedBlockingQueue<List<Throwable?>>()
      CameraLight.set(capturer, on, requireLight) { result.put(listOf(it)) }
      val answer = result.poll(10, TimeUnit.SECONDS)
      assertNotNull("no answer from the camera", answer)
      return answer!!.first()
    }

    try {
      assertTrue("before the camera opens", set(true, true) is CameraNotReadyException)

      capturer.startCapture(1280, 720, 30)
      val gotVideo = firstFrames.await(20, TimeUnit.SECONDS)
      assertTrue("no video, camera said $log", gotVideo)

      val manager = context.getSystemService(android.hardware.camera2.CameraManager::class.java)
      val hasLight =
        manager.getCameraCharacteristics(name).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
      val answer = set(true, true)
      if (hasLight) assertEquals(null, answer) else assertTrue("$answer", answer is NoLightException)

      // Emulated cameras may have no light; the request itself must still work.
      for (on in listOf(true, false)) {
        assertEquals(null, set(on, false))
        val before = frames.get()
        Thread.sleep(1500)
        assertTrue("video stopped after light=$on", frames.get() > before + 3)
      }
    } finally {
      capturer.stopCapture()
      capturer.dispose()
      helper.dispose()
      egl.release()
    }
  }

  /** CameraLightModule walks these private fields to find the camera. */
  @Test
  fun reactNativeWebrtcStillHasTheFieldsWeRead() {
    fun type(owner: Class<*>, name: String): Class<*> =
      generateSequence(owner) { it.superclass }
        .flatMap { it.declaredFields.asSequence() }
        .first { it.name == name }
        .type

    val media = type(WebRTCModule::class.java, "getUserMediaImpl")
    assertTrue(Map::class.java.isAssignableFrom(type(media, "tracks")))
    val track = Class.forName("${media.name}\$TrackPrivate")
    val controller = type(track, "videoCaptureController")
    assertEquals("org.webrtc.VideoCapturer", type(controller, "videoCapturer").name)
  }
}
