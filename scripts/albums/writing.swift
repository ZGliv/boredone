// How much of a picture is writing, by this Mac's own text recognition.
// One base64 picture per line in, one number per line out: the share of it
// covered by text, 0 to 1.
//   swiftc -O scripts/albums/writing.swift -o node_modules/.cache/writing
import Foundation
import ImageIO
import Vision

while let line = readLine() {
  autoreleasepool {
    var share = 0.0
    if let data = Data(base64Encoded: line), let source = CGImageSourceCreateWithData(data as CFData, nil), let image = CGImageSourceCreateImageAtIndex(source, 0, nil) {
      let request = VNRecognizeTextRequest()
      request.recognitionLevel = .fast
      request.usesLanguageCorrection = false
      try? VNImageRequestHandler(cgImage: image).perform([request])
      for found in request.results ?? [] where found.confidence >= 0.3 && (found.topCandidates(1).first?.string.count ?? 0) >= 3 {
        share += Double(found.boundingBox.width * found.boundingBox.height)
      }
    }
    print(share)
    fflush(stdout)
  }
}
