from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path('../output/playwright')
with sync_playwright() as engine:
 b=engine.chromium.launch(channel='chrome')
 p=b.new_page(viewport={'width':1360,'height':940})
 p.set_default_timeout(85000)
 errors=[]
 p.on('pageerror',lambda e:(errors.append(str(e)),print(e,flush=True)))
 p.goto('http://127.0.0.1:5178')
 def shot(name):
    p.wait_for_timeout(600)
    p.screenshot(path=out/(name+'.png'))
 shot('home11')
 p.click('#exampleXml')
 shot('loading11')
 p.locator('.brief').wait_for()
 print(p.locator('.brief').inner_text(),flush=True)
 assert not p.locator('#technicalReport').evaluate('e=>e.open')
 shot('simple11')
 p.locator('.readerGallery button').last.wait_for()
 p.get_by_role('button',name='下一组',exact=True).click()
 p.get_by_role('button',name='上一组',exact=True).click()
 for i in range(p.locator('.readerGallery option').count()):
    p.locator('.readerGallery select').select_option(index=i)
    note=p.locator('.readerGallery').inner_text()
    if 'pre-miR-21' in note and 'tRNA-Val' in note:break
 print('Gallery choice',i,flush=True)
 p.locator('.readerGallery').evaluate('e=>e.scrollIntoView({block:"center"})')
 shot('gallery11')
 p.evaluate("document.body.classList.add('briefPrint')")
 p.pdf(path=out/'simple11.pdf',prefer_css_page_size=True,print_background=True)
 p.evaluate("document.body.classList.remove('briefPrint')")
 p.pdf(path=out/'full11.pdf',prefer_css_page_size=True,print_background=True)
 with p.expect_download() as evt:p.click('#htmlExport')
 evt.value.save_as(out/'full11.html')
 p.set_viewport_size({'width':390,'height':844})
 p.locator('.brief').evaluate('e=>e.scrollIntoView()')
 shot('simplephone11')
 print('width',p.evaluate('document.documentElement.scrollWidth'),flush=True)
 p.click('#open-home')
 p.set_input_files('#files',Path(__file__).resolve().parents[1]/'case'/'ioannidis.pdf')
 p.wait_for_function("!document.querySelector('main').inert")
 assert p.locator('.readerGallery').count()==0
 print(p.locator('.brief').inner_text(),flush=True)
 assert not errors,errors
 b.close()
