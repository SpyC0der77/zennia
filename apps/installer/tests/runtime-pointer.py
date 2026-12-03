"""Native pointer regressions, attached only to runtime.cjs's disposable session."""
import base64
import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'artifacts/test-python'))
from marionette_driver.marionette import Marionette, ActionSequence

port, profile = int(sys.argv[1]), Path(sys.argv[2]).resolve()
if profile.name != 'profile' or not profile.parent.name.startswith('runtime-') or profile.parent.parent != ROOT / 'zen-instances':
    raise RuntimeError('Refusing a non-disposable profile')
m = Marionette('127.0.0.1', port=port, socket_timeout=15)
result = {'checks': [], 'errors': []}

def save():
    (profile / 'pointer-results.json').write_text(json.dumps(result, indent=2), encoding='utf-8')

def check(condition, label):
    result['checks'].append({'label': label, 'pass': bool(condition)})
    # Save after every check so a stopped run still shows how far it got.
    save()
    if not condition:
        raise AssertionError(label)

def until(script, timeout=5):
    """Polls a chrome-context expression instead of sleeping a fixed time."""
    end = time.monotonic() + timeout
    while True:
        value = m.execute_script('return ' + script)
        if value or time.monotonic() >= end:
            return value
        time.sleep(.02)

# The library reports itself open from its first frame; these wait for the slide
# (or the legacy menu) to finish.
LIBRARY_OPEN = '(document.querySelector("zen-library")?.openProgress ?? (document.getElementById("zennia-legacy-library")?.state === "open" ? 1 : 0)) === 1'
LIBRARY_CLOSED = '!Zennia.diagnostics().rail && (document.querySelector("zen-library")?.openProgress ?? 0) === 0'

def move(x, y):
    ActionSequence(m, 'pointer', 'runtime-mouse', {'pointerType': 'mouse'}).pointer_move(x, y, origin='viewport').perform()

def click(element):
    ActionSequence(m, 'pointer', 'runtime-mouse', {'pointerType': 'mouse'}).click(element).perform()

started = False
validated = False
try:
    m.start_session()
    started = True
    m.set_context('chrome')
    actual = m.execute_script('return Services.dirsvc.get("ProfD", Ci.nsIFile).path')
    if os.path.normcase(str(Path(actual).resolve())) != os.path.normcase(str(profile)):
        raise RuntimeError('Connected browser profile does not match disposable target')
    validated = True
    m.set_window_rect(width=1200, height=800)
    m.execute_script('gURLBar.view.close();gURLBar.blur();gBrowser.selectedBrowser.focus();Zennia.hideDownloads();void Zennia.setRail(false);if(Zennia.diagnostics().compact)Zennia.toggleDock();')
    until('!Zennia.diagnostics().compact && !Zennia.diagnostics().popup && !document.documentElement.hasAttribute("data-zennia-sidebar-animating") && ' + LIBRARY_CLOSED)
    gift = m.find_element('id', 'zennia-gift-button')
    move(700, 400)
    ActionSequence(m, 'pointer', 'runtime-mouse', {'pointerType': 'mouse'}).pointer_move(0, 0, origin=gift).perform()
    check(until('Zennia.diagnostics().popup'), 'native pointer hover opens downloads')
    click(gift)
    check(until('!Zennia.diagnostics().popup && ' + LIBRARY_OPEN), 'native pointer click opens library and hides downloads')
    legacy = m.execute_script('return !document.querySelector("zen-library")')
    if legacy:
        check(m.execute_script('return Zennia.diagnostics().archiveHours===null && !Zennia.debug.available'), 'legacy Archive and debug stay disabled')
        check(m.execute_script('return document.getElementById("zennia-gift-button").getAttribute("aria-expanded")==="true"'), 'fallback exposes expanded menu state')
        check(m.execute_script('return ["Downloads","Bookmarks","History"].every(label=>[...document.getElementById("zennia-legacy-library").children].some(n=>n.getAttribute("label")===label))'), 'fallback includes native library actions')
        m.execute_script('document.getElementById("zennia-legacy-library").hidePopup()')
        until('document.getElementById("zennia-legacy-library").state === "closed"')
        # Give the native page a real loaded history entry before closing it.
        count = m.execute_script('return gBrowser.tabs.length')
        m.execute_script('const t=gBrowser.addTab("about:robots",{triggeringPrincipal:Services.scriptSecurityManager.getSystemPrincipal()});gBrowser.selectedTab=t;window.zenniaRecoveryTab=t;window.zenniaClosedCount=SessionStore.getClosedTabCountForWindow(window);')
        until('window.zenniaRecoveryTab.linkedBrowser.currentURI.spec === "about:robots" && !window.zenniaRecoveryTab.hasAttribute("busy")')
        m.execute_script('gBrowser.removeTab(window.zenniaRecoveryTab,{animate:false});delete window.zenniaRecoveryTab;')
        until('SessionStore.getClosedTabCountForWindow(window) > window.zenniaClosedCount')
        click(gift)
        until(LIBRARY_OPEN)
        entries = m.find_elements('css selector', '#zennia-legacy-library > menuitem[label="Recently closed tabs"] + menuitem:not([disabled])')
        check(len(entries) == 1, 'fallback populates native recently closed entries')
        click(entries[0])
        check(until('gBrowser.tabs.length === %d && gBrowser.selectedBrowser.currentURI.spec === "about:robots"' % (count + 1)), 'native recovery entry restores a closed tab')
        check(m.execute_script('return gBrowser.selectedBrowser.currentURI.spec') == 'about:robots', 'restored tab retains its original URL')
    else:
        close = m.find_element('css selector', '[data-l10n-id="library-footer-close-button"]')
        click(close)
    check(until(LIBRARY_CLOSED), 'library closes after native interaction')
except Exception as error:
    result['errors'].append(str(error))
finally:
    if validated:
        try:
            (profile / 'pointer.png').write_bytes(base64.b64decode(m.screenshot()))
        except Exception as error:
            result['screenshotError'] = str(error)
    save()
    if validated:
        try:
            m.execute_script('Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit)')
        except Exception:
            pass
    if started:
        try:
            m.delete_session()
        except Exception:
            pass
print(json.dumps(result))
if result['errors'] or any(not item['pass'] for item in result['checks']):
    sys.exit(1)
