import AppKit
import Foundation

guard CommandLine.arguments.count == 3 else {
    fatalError("Usage: launcher-icon <ICNS output> <SVG file>")
}

let iconPath = URL(fileURLWithPath: CommandLine.arguments[1])
let outputDirectory = iconPath.deletingLastPathComponent().appendingPathComponent("ap.iconset", isDirectory: true)
guard let source = NSImage(contentsOfFile: CommandLine.arguments[2]) else {
    fatalError("Unable to read the AP icon SVG")
}
try FileManager.default.createDirectory(at: outputDirectory, withIntermediateDirectories: true)

let sizes: [(Int, String)] = [
    (16, "icon_16x16.png"), (32, "icon_16x16@2x.png"),
    (32, "icon_32x32.png"), (64, "icon_32x32@2x.png"),
    (128, "icon_128x128.png"), (256, "icon_128x128@2x.png"),
    (256, "icon_256x256.png"), (512, "icon_256x256@2x.png"),
    (512, "icon_512x512.png"), (1024, "icon_512x512@2x.png")
]

for (size, fileName) in sizes {
    guard let bitmap = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: size,
        pixelsHigh: size,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    ), let context = NSGraphicsContext(bitmapImageRep: bitmap) else {
        fatalError("Unable to create icon bitmap")
    }

    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = context
    context.imageInterpolation = .high

    let rect = NSRect(x: 0, y: 0, width: size, height: size)
    source.draw(in: rect, from: NSRect(origin: .zero, size: source.size), operation: .copy, fraction: 1)

    NSGraphicsContext.restoreGraphicsState()
    guard let data = bitmap.representation(using: .png, properties: [:]) else {
        fatalError("Unable to encode icon bitmap")
    }
    try data.write(to: outputDirectory.appendingPathComponent(fileName))
}

let elements: [(String, String)] = [
    ("icp4", "icon_16x16.png"),
    ("icp5", "icon_32x32.png"),
    ("icp6", "icon_32x32@2x.png"),
    ("ic07", "icon_128x128.png"),
    ("ic08", "icon_256x256.png"),
    ("ic09", "icon_512x512.png"),
    ("ic10", "icon_512x512@2x.png")
]

func bigEndian(_ value: Int) -> [UInt8] {
    [UInt8((value >> 24) & 255), UInt8((value >> 16) & 255), UInt8((value >> 8) & 255), UInt8(value & 255)]
}

var chunks = [[UInt8]]()
for (kind, fileName) in elements {
    let image = try Data(contentsOf: outputDirectory.appendingPathComponent(fileName))
    let bytes = Array(kind.utf8) + bigEndian(image.count + 8) + Array(image)
    chunks.append(bytes)
}
let body = chunks.flatMap { $0 }
let icns = Array("icns".utf8) + bigEndian(body.count + 8) + body
try Data(icns).write(to: iconPath)
