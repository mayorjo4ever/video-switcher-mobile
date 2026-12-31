import CoreMotion
import ExpoModulesCore
import UIKit

/// With Portrait Orientation Lock on, iOS stops telling apps that the phone was
/// turned, so WebRTC would send a sideways picture. This follows the motion
/// sensors instead, and turns the picture and the screen with the phone.
public class UprightVideoModule: Module {
  private let motion = CMMotionManager()
  private let queue = OperationQueue()
  private var tilt: Tilt? // only touched on `queue`
  private var turnedScreen = false // only touched on the main thread

  public func definition() -> ModuleDefinition {
    Name("UprightVideo")

    Function("start") {
      UprightFrames.install()
      self.start()
    }

    Function("stop") {
      self.stop()
    }

    OnDestroy {
      self.stop()
    }
  }

  private func start() {
    // The simulator has no motion sensors: frames then stay as WebRTC made them.
    guard motion.isDeviceMotionAvailable, !motion.isDeviceMotionActive else { return }
    queue.maxConcurrentOperationCount = 1
    motion.deviceMotionUpdateInterval = 0.1
    motion.startDeviceMotionUpdates(to: queue) { [weak self] data, _ in
      guard let self, let gravity = data?.gravity else { return }
      let now = Tilt.from(x: gravity.x, y: gravity.y, previous: self.tilt)
      guard let now, now != self.tilt else { return }
      self.tilt = now
      UprightFrames.setBackCameraRotation(now.rawValue)
      // Leaves iOS the time to turn the screen by itself when it is not locked.
      DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { [weak self] in
        self?.turnScreen(to: now)
      }
    }
  }

  private func stop() {
    motion.stopDeviceMotionUpdates()
    queue.addOperation { [weak self] in
      self?.tilt = nil
      UprightFrames.setBackCameraRotation(-1)
    }
    DispatchQueue.main.async { [weak self] in
      guard let self, self.turnedScreen else { return }
      self.turnedScreen = false
      self.request(.portrait)
    }
  }

  private func turnScreen(to tilt: Tilt) {
    guard motion.isDeviceMotionActive else { return }
    // The interface turns the opposite way to the phone, hence left is right.
    let wanted: UIInterfaceOrientation
    let mask: UIInterfaceOrientationMask
    switch tilt {
    case .upright: (wanted, mask) = (.portrait, .portrait)
    case .topLeft: (wanted, mask) = (.landscapeRight, .landscapeRight)
    case .topRight: (wanted, mask) = (.landscapeLeft, .landscapeLeft)
    case .upsideDown: return // iPhone screens do not turn upside down
    }
    guard let scene = activeScene, scene.interfaceOrientation != wanted else { return }
    turnedScreen = true
    request(mask)
  }

  private func request(_ mask: UIInterfaceOrientationMask) {
    // Refused on an iPad that shows several apps; the picture is still upright.
    activeScene?.requestGeometryUpdate(.iOS(interfaceOrientations: mask)) { error in
      NSLog("[UprightVideo] The screen did not turn: %@", error.localizedDescription)
    }
  }

  private var activeScene: UIWindowScene? {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    return scenes.first { $0.activationState == .foregroundActive } ?? scenes.first
  }
}
