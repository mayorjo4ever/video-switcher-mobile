// Usage: swift read-screen.swift <screenshot>. Prints the words in the picture.
import AppKit
import Vision

let image = NSImage(contentsOfFile: CommandLine.arguments[1])!
let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
try VNImageRequestHandler(cgImage: image.cgImage(forProposedRect: nil, context: nil, hints: nil)!).perform([request])
print((request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: " "))
