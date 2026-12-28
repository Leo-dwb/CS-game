from pathlib import Path
from playwright.sync_api import sync_playwright
import os
base=os.getenv('MP_URL','http://127.0.0.1:4273')
directory=Path('.evidence')
directory.mkdir(exist_ok=True)
with sync_playwright() as pw:
    b=pw.chromium.launch()
    errors=[]
    for name,width,height in [('desktop',1440,930),('phone',390,844),('small',320,600),('laptop',1280,720),('tablet',820,960)]:
        page=b.new_page(viewport={'width':width,'height':height},is_mobile=width<600,has_touch=width<600)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m: errors.append(m.text[:200]) if m.type=='error' else None)
        for route in ['home','bp','board','guess','game']:
            if name in ('laptop','tablet') and route!='home':continue
            page.goto(base+'/#'+route)
            page.locator('main').wait_for(timeout=5000)
            page.wait_for_timeout(220)
            page.evaluate('document.fonts.ready')
            page.screenshot(path=directory/(name+'-'+route+'.png'),full_page=True)
            w=page.evaluate('document.documentElement.scrollWidth')
            if w>width+1:errors.append([name,route,w,width])
        page.close()
    print('Layout issues',errors)
    b.close()
    assert not errors
