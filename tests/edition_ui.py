from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path('../output/playwright')
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as engine:
 b=engine.chromium.launch(channel='chrome')
 p=b.new_page(viewport={'width':1360,'height':900})
 p.set_default_timeout(60000)
 failures=[]
 p.on('pageerror',lambda e: (failures.append(str(e)),print(e)))
 p.goto('http://127.0.0.1:5178')
 def shot(name):
    p.wait_for_timeout(560)
    p.screenshot(path=out/(name+'.png'))
 shot('edition')
 p.locator('#exampleXml').click()
 p.locator('.brief').wait_for()
 shot('overview09')
 print(p.locator('.digest').first.inner_text(),flush=True)
 assert not p.locator('.refs').count() and not p.locator('#open-checks').count()
 p.pdf(path=out/'PaperCheck-10.pdf',prefer_css_page_size=True,print_background=True)
 p.locator('#open-images').click()
 shot('images09')
 for item in p.locator('.choices button').all():
    item.click()
    p.wait_for_function("!document.querySelector('main').inert")
    print(item.inner_text(),p.locator('#status').inner_text(),flush=True)
    assert p.locator('#bandInfo').is_visible() or p.locator('#results').is_visible()
 p.locator('#open-ai').click()
 p.fill('#query','Dicer')
 p.click('#ask')
 p.wait_for_function("!document.querySelector('main').inert")
 assert p.locator('#evidence article').count()>1
 shot('search7')
 p.locator('#open-home').click()
 p.set_input_files('#files',Path(__file__).resolve().parents[1]/'case'/'ioannidis.pdf')
 p.wait_for_function("!document.querySelector('main').inert")
 print(p.locator('.digest').first.inner_text())
 assert not p.locator('.refs').count()
 assert p.locator('#paperNumbers tr').count()>=9
 p.locator('#open-home').click()
 p.set_viewport_size({'width':390,'height':844})
 shot('phone7')
 assert not failures,failures
 b.close()
