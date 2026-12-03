import AppKit
import ApplicationServices

let args = Array(CommandLine.arguments.dropFirst())
guard AXIsProcessTrusted(),
      let app = NSRunningApplication.runningApplications(withBundleIdentifier: "company.thebrowser.Browser").only,
      NSWorkspace.shared.frontmostApplication?.processIdentifier == app.processIdentifier,
      let rawWindow = ProcessInfo.processInfo.environment["ZENNIA_ARC_WINDOW_ID"],
      let windowID = Int64(rawWindow), windowID > 0,
      let mode = args.first else { exit(2) }

switch mode {
case "probe":
    print("can post global events:", CGPreflightPostEventAccess())
case "position":
    let p = CGEvent(source: nil)!.location
    print("\(p.x) \(p.y)")
case "key":
    guard args.count >= 2, let code = UInt16(args[1]) else { exit(2) }
    for down in [true, false] {
        guard let event = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: down) else { exit(3) }
        if args.count == 3 && args[2] == "cmd" { event.flags = .maskCommand }
        event.postToPid(app.processIdentifier)
        usleep(35000)
    }
default:
    guard args.count == 3, let x = Double(args[1]), let y = Double(args[2]) else { exit(2) }
    let point = CGPoint(x: x, y: y)
    let source = CGEventSource(stateID: .hidSystemState)
    source?.localEventsSuppressionInterval = 0
    let before = CGEvent(source: nil)!.location
    let move = CGEvent(mouseEventSource: source, mouseType: .mouseMoved, mouseCursorPosition: point, mouseButton: .left)!
    move.setIntegerValueField(.mouseEventDeltaX, value: Int64(x - before.x))
    move.setIntegerValueField(.mouseEventDeltaY, value: Int64(y - before.y))
    if mode == "move" {
        move.post(tap: .cghidEventTap)
        exit(0)
    }
    if mode.hasPrefix("hover-") {
        let taps: [String: CGEventTapLocation] = ["hover-hid": .cghidEventTap, "hover-session": .cgSessionEventTap, "hover-annotated": .cgAnnotatedSessionEventTap]
        if let tap = taps[mode] {
            move.post(tap: tap)
        } else {
            CGWarpMouseCursorPosition(point)
            move.postToPid(app.processIdentifier)
        }
        exit(0)
    }
    CGWarpMouseCursorPosition(point)
    move.setIntegerValueField(.mouseEventWindowUnderMousePointer, value: windowID)
    move.setIntegerValueField(.mouseEventWindowUnderMousePointerThatCanHandleThisEvent, value: windowID)
    move.postToPid(app.processIdentifier)
    if mode != "move" {
        let right = mode == "rightclick"
        let types: [CGEventType] = right ? [.rightMouseDown, .rightMouseUp] : [.leftMouseDown, .leftMouseUp]
        usleep(35000)
        for type in types {
            let event = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: point, mouseButton: right ? .right : .left)!
            event.setIntegerValueField(.mouseEventClickState, value: 1)
            event.setIntegerValueField(.mouseEventWindowUnderMousePointer, value: windowID)
            event.setIntegerValueField(.mouseEventWindowUnderMousePointerThatCanHandleThisEvent, value: windowID)
            event.postToPid(app.processIdentifier)
            usleep(55000)
        }
    }
}

extension Array {
    var only: Element? { count == 1 ? first : nil }
}
