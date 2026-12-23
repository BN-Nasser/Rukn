import sys, time
from playwright.sync_api import sync_playwright
BASE='http://localhost:5199/'
out='/tmp/shots'
import os; os.makedirs(out,exist_ok=True)
def shot(p,name): p.screenshot(path=f'{out}/{name}.png')
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,is_mobile=True,has_touch=True,locale='ar-EG')
    p=ctx.new_page()
    errs=[]
    p.on('pageerror',lambda e:errs.append(str(e)))
    p.on('console',lambda m: errs.append('console:'+m.text) if m.type=='error' else None)
    p.goto(BASE); p.wait_for_timeout(1800)
    shot(p,'01-setup-name')
    p.fill('.lock-input','محمد'); p.click('.lock-btn'); p.wait_for_timeout(300)
    for d in '1234': p.click(f'.pin-key:text-is("{d}")')
    p.wait_for_timeout(600); shot(p,'02-setup-confirm')
    for d in '1234': p.click(f'.pin-key:text-is("{d}")')
    p.wait_for_timeout(2500)
    shot(p,'03-home')
    for name,h in [('04-quran','#/quran'),('05-prayer','#/prayer'),('06-adhkar','#/adhkar'),('07-search','#/search'),('08-settings','#/settings'),('09-khatmah','#/khatmah'),('10-fatwas','#/fatwas'),('11-questions','#/questions'),('12-tasbih','#/tasbih'),('13-qibla','#/qibla'),('14-reciters','#/reciters'),('15-hisn','#/hisn')]:
        p.evaluate(f"location.hash='{h[1:]}'"); p.wait_for_timeout(1500); shot(p,name)
    p.evaluate("location.hash='/'"); p.wait_for_timeout(500)
    p.click('.m-bar-btn'); p.wait_for_timeout(500); shot(p,'16-drawer')
    print('\n'.join(errs[:20]))
    b.close()
