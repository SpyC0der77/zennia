import Foundation
import CoreGraphics
// Reads commands from argv[1] file (or stdin): move X Y MS | drag X Y MS | down | up | click | dbl | sleep MS | key NAME [cmd] [shift] | type TEXT | scroll DY | at X Y
var cur = CGEvent(source: nil)!.location
var pressed = false
let src = CGEventSource(stateID: .hidSystemState)
func post(_ t: CGEventType, _ p: CGPoint, clicks: Int64 = 1) {
  let e = CGEvent(mouseEventSource: src, mouseType: t, mouseCursorPosition: p, mouseButton: .left)!
  e.setIntegerValueField(.mouseEventClickState, value: clicks)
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
let keycodes: [String: CGKeyCode] = ["a":0,"s":1,"d":2,"f":3,"h":4,"g":5,"z":6,"x":7,"c":8,"v":9,"b":11,"q":12,"w":13,"e":14,"r":15,"y":16,"t":17,"1":18,"2":19,"3":20,"4":21,"6":22,"5":23,"9":25,"7":26,"8":28,"0":29,"o":31,"u":32,"i":34,"p":35,"l":37,"j":38,"k":40,"n":45,"m":46,"return":36,"tab":48,"space":49,"delete":51,"escape":53,"down":125,"up":126,"left":123,"right":124]
func mod(_ code: CGKeyCode, _ down: Bool, _ flags: CGEventFlags) {
  let e = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: down)!; e.flags = down ? flags : []; e.post(tap: .cghidEventTap); usleep(15000)
}
func key(_ code: CGKeyCode, _ flags: CGEventFlags) {
  if flags.contains(.maskCommand) { mod(55, true, flags) }
  if flags.contains(.maskShift) { mod(56, true, flags) }
  let d = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: true)!; d.flags = flags; d.post(tap: .cghidEventTap)
  usleep(20000)
  let u = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: false)!; u.flags = flags; u.post(tap: .cghidEventTap)
  usleep(15000)
  if flags.contains(.maskShift) { mod(56, false, flags) }
  if flags.contains(.maskCommand) { mod(55, false, flags) }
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
  // Ignore indentation, but retain the text after the first command separator.
  let line = String(raw.drop(while: { $0 == " " || $0 == "\t" }))
  if line.isEmpty || line.hasPrefix("#") { continue }
  let separator = line.firstIndex(where: { $0 == " " || $0 == "\t" })
  let command = separator.map { String(line[..<$0]) } ?? line
  let remainder = separator.map { String(line[line.index(after: $0)...]) } ?? ""
  let args = remainder.split(whereSeparator: { $0 == " " || $0 == "\t" }).map(String.init)
  func fail() -> Never {
    fputs("Invalid command at line \(lineNumber + 1): \(line)\n", stderr)
    exit(1)
  }
  let counts: [String: ClosedRange<Int>] = ["at": 2...2, "move": 2...3, "drag": 2...3,
    "down": 0...0, "up": 0...0, "click": 0...0, "dbl": 0...0,
    "sleep": 1...1, "key": 1...4, "scroll": 1...1]
  if command != "type" {
    guard let count = counts[command], count.contains(args.count) else { fail() }
  }
  if ["at", "move", "drag", "sleep", "scroll"].contains(command) {
    guard args.allSatisfy({ Double($0)?.isFinite == true }) else { fail() }
    if command == "sleep" || ((command == "move" || command == "drag") && args.count == 3) {
      let duration = Double(args.last!)!
      guard duration >= 0 && duration <= Double(UInt32.max) / 1000 else { fail() }
    }
    if command == "scroll" {
      let value = Double(args[0])!
      guard value >= Double(Int32.min) && value <= Double(Int32.max) else { fail() }
    }
  }
  if command == "key" {
    guard keycodes[args[0]] != nil, args.dropFirst().allSatisfy({ ["cmd", "shift", "alt"].contains($0) }) else { fail() }
  }
  commands.append((command, remainder, args))
}
for (command, remainder, args) in commands {
  let num = { (i: Int) -> Double in Double(args[i])! }
  switch command {
  case "at": cur = CGPoint(x: num(0), y: num(1)); post(pressed ? .leftMouseDragged : .mouseMoved, cur)
  case "move": glide(to: CGPoint(x: num(0), y: num(1)), ms: args.count > 2 ? num(2) : 500)
  case "down": pressed = true; post(.leftMouseDown, cur)
  case "up": pressed = false; post(.leftMouseUp, cur)
  case "click": post(.leftMouseDown, cur); usleep(60000); post(.leftMouseUp, cur)
  case "dbl": post(.leftMouseDown, cur, clicks: 1); usleep(40000); post(.leftMouseUp, cur, clicks: 1); usleep(70000); post(.leftMouseDown, cur, clicks: 2); usleep(40000); post(.leftMouseUp, cur, clicks: 2)
  case "drag": pressed = true; post(.leftMouseDown, cur); usleep(120000); glide(to: CGPoint(x: num(0), y: num(1)), ms: args.count > 2 ? num(2) : 700); usleep(120000); pressed = false; post(.leftMouseUp, cur)
  case "sleep": usleep(useconds_t(num(0)*1000))
  case "key":
    var f: CGEventFlags = []
    if args.contains("cmd") { f.insert(.maskCommand) }; if args.contains("shift") { f.insert(.maskShift) }; if args.contains("alt") { f.insert(.maskAlternate) }
    key(keycodes[args[0]]!, f)
  case "type": typeText(remainder)
  case "scroll": let e = CGEvent(scrollWheelEvent2Source: src, units: .pixel, wheelCount: 1, wheel1: Int32(num(0)), wheel2: 0, wheel3: 0)!; e.post(tap: .cghidEventTap)
  default: fatalError("Validated command was not handled")
  }
}
