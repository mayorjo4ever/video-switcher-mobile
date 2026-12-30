/// How the phone is held. Raw values are the clockwise turn, in degrees, that
/// makes the back camera's picture upright (WebRTC's RTCVideoRotation).
enum Tilt: Int {
  case topLeft = 0 // sideways, top of the phone to the left
  case upright = 90
  case topRight = 180 // sideways, top of the phone to the right
  case upsideDown = 270

  /// From the direction of gravity along the phone's short (x, to the right)
  /// and long (y, to the top) side, in g. Keeps the previous answer while the
  /// phone lies flat or is held near a diagonal, so the picture does not flicker.
  static func from(x: Double, y: Double, previous: Tilt?) -> Tilt? {
    guard x * x + y * y > 0.25 else { return previous }
    if abs(x) > abs(y) * 1.3 { return x < 0 ? .topLeft : .topRight }
    if abs(y) > abs(x) * 1.3 { return y < 0 ? .upright : .upsideDown }
    return previous
  }
}
