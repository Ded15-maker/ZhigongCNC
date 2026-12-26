"""Exercise only this test instance in WebView2. Does not send cloud requests."""
import os, pathlib, socket, subprocess, time, urllib.request, ctypes
from ctypes import wintypes
from playwright.sync_api import sync_playwright
desktop=pathlib.Path(__file__).resolve().parent
root=desktop.parent
app=pathlib.Path(os.environ['LOCALAPPDATA'])/'Programs/ZhigongCNC'
app=pathlib.Path(os.environ.get('ZG_TEST_APP',app))
exe=app/'ZhigongCNC.exe'
with socket.socket() as s:
    s.bind(('127.0.0.1',0))
    port=s.getsockname()[1]
debug=f'http://127.0.0.1:{port}'
env={**os.environ,'WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS':f'--remote-debugging-port={port}'}
proc=subprocess.Popen([str(exe)],cwd=app,env=env)
def close():
    @ctypes.WINFUNCTYPE(wintypes.BOOL,wintypes.HWND,wintypes.LPARAM)
    def handler(hwnd,_):
        pid=wintypes.DWORD()
        ctypes.windll.user32.GetWindowThreadProcessId(hwnd,ctypes.byref(pid))
        if pid.value==proc.pid and ctypes.windll.user32.IsWindowVisible(hwnd):
            ctypes.windll.user32.PostMessageW(hwnd,16,0,0)
        return True
    ctypes.windll.user32.EnumWindows(handler,0)
try:
    for i in range(100):
        if proc.poll() is not None:raise RuntimeError(f'Host exited: {proc.returncode}')
        try:
            with urllib.request.urlopen(debug+'/json/list',timeout=.35) as response:
                if b'http://127.0.0.1:' in response.read():break
        except OSError:pass
        time.sleep(.2)
    else:raise RuntimeError('WebView2 not ready')
    with sync_playwright() as pw:
        browser=pw.chromium.connect_over_cdp(debug)
        page=next(p for c in browser.contexts for p in c.pages if p.url.startswith('http://127.0.0.1:'))
        page.set_default_timeout(12000)
        page.wait_for_selector('#busy',state='hidden',timeout=50000)
        page.wait_for_timeout(500)
        page.screenshot(path=str(root/'qa-windows.png'))
        assert 'Ø40' in page.inner_text('#source'),ascii(page.inner_text('body')[:250])
        assert page.is_visible('#plot canvas')
        page.click('#updates')
        page.wait_for_function("document.getElementById('upCurrent').textContent.includes('v0.9.1')")
        page.wait_for_function("!document.getElementById('upCheck').disabled",timeout=30000)
        print('Update status:',ascii(page.inner_text('#upMessage')),flush=True)
        page.screenshot(path=str(root/'qa-updates.png'))
        page.click('#close')
        page.click('#cloudConfig');page.wait_for_selector('.aiAssignment')
        page.click('#close')
        page.click('#modesreplay');page.click('#play');page.wait_for_timeout(500)
        assert page.inner_text('#percent')!='0%'
        page.click('#modesmodel')
        page.click('#openProjects');assert page.is_hidden('#projectPanel')
        page.click('#openProjects');assert page.is_visible('#projectPanel')
        url=page.url
        print('PASS actual desktop window: sample, model, AI hub, replay, sidebar',flush=True)
    close()
    assert proc.wait(timeout=10)==0
    try:urllib.request.urlopen(url,timeout=1)
    except OSError:print('PASS normal window exit also stopped local backend',flush=True)
    else:raise AssertionError('backend still running')
finally:
    if proc.poll() is None:
        close()
        try:proc.wait(timeout=4)
        except subprocess.TimeoutExpired:proc.terminate();proc.wait()
