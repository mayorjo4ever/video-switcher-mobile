// Compiled together with modules/upright-video/ios/Tilt.swift.
@main
struct TiltCheck {
  static func main() {
    func expect(_ x: Double, _ y: Double, _ previous: Tilt?, _ wanted: Tilt?) {
      let got = Tilt.from(x: x, y: y, previous: previous)
      precondition(got == wanted, "gravity \(x),\(y): got \(String(describing: got))")
    }
    expect(0, -1, nil, .upright)
    expect(-1, 0, .upright, .topLeft)
    expect(1, 0, .upright, .topRight)
    expect(0, 1, .upright, .upsideDown)
    expect(-0.7, -0.7, .upright, .upright) // near the diagonal
    expect(-0.7, -0.7, .topLeft, .topLeft)
    expect(0.1, -0.1, .topRight, .topRight) // flat on a table
    expect(0, 0, nil, nil)
    print("ok")
  }
}
