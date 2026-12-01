import Vision
import AppKit
// OCR (Vision, macOS) para catálogos PDF sem texto. Uso: ocr <png>... → uma linha JSON por imagem: {"file":..., "items":[{"t":texto,"b":[x0,y0,x1,y1] em fração, origem no topo}]}
for path in CommandLine.arguments.dropFirst() {
    guard let img = NSImage(contentsOfFile: path), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { continue }
    let req = VNRecognizeTextRequest()
    req.recognitionLevel = .accurate
    req.usesLanguageCorrection = false
    req.recognitionLanguages = ["pt-BR", "en-US"]
    req.minimumTextHeight = 0.004
    try? VNImageRequestHandler(cgImage: cg, options: [:]).perform([req])
    let items: [[String: Any]] = (req.results ?? []).compactMap { o in
        guard let c = o.topCandidates(1).first else { return nil }
        let r = o.boundingBox
        return ["t": c.string, "b": [r.minX, 1 - r.maxY, r.maxX, 1 - r.minY]]
    }
    let data = try! JSONSerialization.data(withJSONObject: ["file": path, "items": items] as [String: Any])
    print(String(data: data, encoding: .utf8)!)
}
