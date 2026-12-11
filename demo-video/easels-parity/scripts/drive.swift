import Foundation
import CoreGraphics
// Real pointer and keyboard input for the Easels parity recordings. Extends
// demo-video/easels/scripts/drive.swift with ctrl, right-click, shift-click, more keys and an
// `origin` so step files use window coordinates (a pixel in the 1440x900 clip = a step coordinate).
//
// Reads commands from argv[1] (or stdin), one per line; `#` starts a comment.
//   origin X Y            add X,Y to every later coordinate (record.sh passes the window origin)
//   at X Y                jump the pointer
//   move X Y [MS]         glide the pointer (eased)
//   drag X Y [MS]         press, glide, release
//   down | up             press / release the left button where the pointer is
//   click | dbl | rclick  left click, double click, right click
//   sclick | cclick       shift-click, cmd-click
//   sleep MS
//   key NAME [cmd] [shift] [alt] [ctrl]
//   type TEXT             types TEXT character by character
//   scroll DY [DX]        pixel scroll wheel (DX scrolls sideways)
var origin = CGPoint(x: 0, y: 0)
var cur = CGEvent(source: nil)!.location
var pressed = false
let src = CGEventSource(stateID: .hidSystemState)
func post(_ t: CGEventType, _ p: CGPoint, clicks: Int64 = 1, button: CGMouseButton = .left, flags: CGEventFlags = []) {
  let e = CGEvent(mouseEventSource: src, mouseType: t, mouseCursorPosition: p, mouseButton: button)!
  e.setIntegerValueField(.mouseEventClickState, value: clicks)
  if !flags.isEmpty { e.flags = flags }
  e.post(tap: .cghidEventTap)
}
func ease(_ t: Double) -> Double { t < 0.5 ? 4*t*t*t : 1 - pow(-2*t+2, 3)/2 }
func glide(to p: CGPoint, ms: Double) {
  let start = cur; let steps = max(1, Int(ms / 8))
  for i in 1...steps {
    let k = ease(Double(i)/Double(steps))
    let q = CGPoint(x: start.x + (p.x-start.x)*k, y: start.y + (p.y-start.y)*k)
    post(pressed ? .leftMouseDragged : .mouseMoved, q); cur = q
    usleep(useconds_t(ms*1000/Double(steps)))
  }
}
let keycodes: [String: CGKeyCode] = [
  "a":0,"s":1,"d":2,"f":3,"h":4,"g":5,"z":6,"x":7,"c":8,"v":9,"b":11,"q":12,"w":13,"e":14,"r":15,
  "y":16,"t":17,"1":18,"2":19,"3":20,"4":21,"6":22,"5":23,"=":24,"equal":24,"9":25,"7":26,"-":27,"minus":27,
  "8":28,"0":29,"]":30,"o":31,"u":32,"[":33,"i":34,"p":35,"l":37,"j":38,"'":39,"k":40,";":41,"\\":42,
  ",":43,"/":44,"n":45,"m":46,".":47,"`":50,
  "return":36,"enter":36,"tab":48,"space":49,"delete":51,"escape":53,"forwarddelete":117,
  "down":125,"up":126,"left":123,"right":124]
let modifierKeys: [(String, CGEventFlags, CGKeyCode)] = [
  ("cmd", .maskCommand, 55), ("shift", .maskShift, 56), ("alt", .maskAlternate, 58), ("ctrl", .maskControl, 59)]
func modKey(_ code: CGKeyCode, _ down: Bool, _ flags: CGEventFlags) {
  let e = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: down)!; e.flags = flags; e.post(tap: .cghidEventTap); usleep(15000)
}
// Presses the modifiers in order, runs body with the combined flags, then releases them.
func withModifiers(_ names: [String], _ body: (CGEventFlags) -> Void) {
  var flags: CGEventFlags = []
  let used = modifierKeys.filter { names.contains($0.0) }
  for (_, flag, code) in used { flags.insert(flag); modKey(code, true, flags) }
  body(flags)
  var remaining = flags
  for (_, flag, code) in used.reversed() { remaining.remove(flag); modKey(code, false, remaining) }
}
func key(_ code: CGKeyCode, _ names: [String]) {
  withModifiers(names) { flags in
    let d = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: true)!; d.flags = flags; d.post(tap: .cghidEventTap)
    usleep(20000)
    let u = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: false)!; u.flags = flags; u.post(tap: .cghidEventTap)
    usleep(15000)
  }
}
func modClick(_ names: [String]) {
  withModifiers(names) { flags in
    post(.leftMouseDown, cur, flags: flags); usleep(60000); post(.leftMouseUp, cur, flags: flags); usleep(30000)
  }
}
func typeText(_ s: String) {
  for ch in s {
    var units = Array(String(ch).utf16)
    let d = CGEvent(keyboardEventSource: src, virtualKey: 0, keyDown: true)!; d.keyboardSetUnicodeString(stringLength: units.count, unicodeString: &units); d.post(tap: .cghidEventTap)
    let u = CGEvent(keyboardEventSource: src, virtualKey: 0, keyDown: false)!; u.keyboardSetUnicodeString(stringLength: units.count, unicodeString: &units); u.post(tap: .cghidEventTap)
    usleep(UInt32(55000 + Int.random(in: 0...45000)))
  }
}
let text = CommandLine.arguments.count > 1 ? try! String(contentsOfFile: CommandLine.arguments[1], encoding: .utf8) : String(data: FileHandle.standardInput.readDataToEndOfFile(), encoding: .utf8)!
var commands: [(command: String, remainder: String, args: [String])] = []
for (lineNumber, raw) in text.split(omittingEmptySubsequences: false, whereSeparator: \.isNewline).enumerated() {
  let line = String(raw.drop(while: { $0 == " " || $0 == "\t" }))
  if line.isEmpty || line.hasPrefix("#") { continue }
  let separator = line.firstIndex(where: { $0 == " " || $0 == "\t" })
  let command = separator.map { String(line[..<$0]) } ?? line
  let remainder = separator.map { String(line[line.index(after: $0)...]) } ?? ""
  // Trailing "# comment" is allowed on every command except `type`.
  let argText = command == "type" ? remainder : String(remainder.split(separator: "#", maxSplits: 1, omittingEmptySubsequences: false).first ?? "")
  let args = argText.split(whereSeparator: { $0 == " " || $0 == "\t" }).map(String.init)
  func fail() -> Never {
    fputs("Invalid command at line \(lineNumber + 1): \(line)\n", stderr)
    exit(1)
  }
  let counts: [String: ClosedRange<Int>] = ["origin": 2...2, "at": 2...2, "move": 2...3, "drag": 2...3,
    "down": 0...0, "up": 0...0, "click": 0...0, "dbl": 0...0, "rclick": 0...0, "sclick": 0...0, "cclick": 0...0,
    "sleep": 1...1, "key": 1...5, "scroll": 1...2]
  if command != "type" {
    guard let count = counts[command], count.contains(args.count) else { fail() }
  }
  if ["origin", "at", "move", "drag", "sleep", "scroll"].contains(command) {
    guard args.allSatisfy({ Double($0)?.isFinite == true }) else { fail() }
  }
  if command == "key" {
    guard keycodes[args[0]] != nil, args.dropFirst().allSatisfy({ ["cmd", "shift", "alt", "ctrl"].contains($0) }) else { fail() }
  }
  commands.append((command, remainder, args))
}
for (command, remainder, args) in commands {
  let num = { (i: Int) -> Double in Double(args[i])! }
  let pt = { CGPoint(x: origin.x + num(0), y: origin.y + num(1)) }
  switch command {
  case "origin": origin = CGPoint(x: num(0), y: num(1))
  case "at": cur = pt(); post(pressed ? .leftMouseDragged : .mouseMoved, cur)
  case "move": glide(to: pt(), ms: args.count > 2 ? num(2) : 500)
  case "down": pressed = true; post(.leftMouseDown, cur)
  case "up": pressed = false; post(.leftMouseUp, cur)
  case "click": post(.leftMouseDown, cur); usleep(60000); post(.leftMouseUp, cur)
  case "sclick": modClick(["shift"])
  case "cclick": modClick(["cmd"])
  case "rclick": post(.rightMouseDown, cur, button: .right); usleep(60000); post(.rightMouseUp, cur, button: .right)
  case "dbl": post(.leftMouseDown, cur, clicks: 1); usleep(40000); post(.leftMouseUp, cur, clicks: 1); usleep(70000); post(.leftMouseDown, cur, clicks: 2); usleep(40000); post(.leftMouseUp, cur, clicks: 2)
  case "drag": pressed = true; post(.leftMouseDown, cur); usleep(120000); glide(to: pt(), ms: args.count > 2 ? num(2) : 700); usleep(120000); pressed = false; post(.leftMouseUp, cur)
  case "sleep": usleep(useconds_t(num(0)*1000))
  case "key": key(keycodes[args[0]]!, Array(args.dropFirst()))
  case "type": typeText(remainder)
  case "scroll": let e = CGEvent(scrollWheelEvent2Source: src, units: .pixel, wheelCount: 2, wheel1: Int32(num(0)), wheel2: args.count > 1 ? Int32(num(1)) : 0, wheel3: 0)!; e.post(tap: .cghidEventTap)
  default: fatalError("Validated command was not handled")
  }
}
