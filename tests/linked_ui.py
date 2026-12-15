from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path('../output/playwright')
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as engine:
 b=engine.chromium.launch(channel='chrome')
 p=b.new_page(viewport={'width':1360,'height':930})
 p.set_default_timeout(80000)
 errors=[]
 p.on('pageerror',lambda e:(errors.append(str(e)),print(e)))
 p.goto('http://127.0.0.1:5178')
 p.click('#exampleXml')
 p.locator('#whole .digest').wait_for()
 def shot(n):
    p.wait_for_timeout(500)
    p.screenshot(path=out/(n+'.png'))
 print(p.locator('#whole .linkSummary').inner_text(),flush=True)
 print(p.locator('#whole .linkedPair').count(),p.locator('#whole .geoSet').count(),flush=True)
 shot('home10')
 assert p.locator('#whole .geoSet').count()==3
 assert p.locator('#whole .linkedPair').count()>0
 p.pdf(path=out/'PaperCheck-10.pdf',prefer_css_page_size=True,print_background=True)
 with p.expect_download() as info:p.click('#htmlExport')
 info.value.save_as(out/'PaperCheck-10.html')
 p.locator('#technicalReport > summary').click()
 p.locator('#whole .linkSummary button').first.click()
 p.locator('#crossArea .linkedPair').first.evaluate('e=>e.scrollIntoView()')
 shot('cross10')
 p.click('#open-numbers')
 p.locator('#paperNumbers .geoSet').nth(1).evaluate('e=>e.scrollIntoView()')
 shot('geo10')
 p.locator('#paperNumbers .geoSet').nth(1).locator('details summary').filter(has_text='方向一致性').click()
 assert p.locator('#paperNumbers .geoSet').nth(1).locator('details').filter(has_text='方向一致性').locator('tr').count()==29
 p.set_viewport_size({'width':390,'height':844})
 shot('phone10')
 print('width',p.evaluate('document.documentElement.scrollWidth'))
 p.click('#open-home')
 p.set_input_files('#files',Path(__file__).resolve().parents[1]/'case'/'ioannidis.pdf')
 p.wait_for_function("!document.querySelector('main').inert")
 assert p.locator('#whole .geoSet').count()==0
 assert p.locator('#whole .linkedPair').count()==0
 p.set_viewport_size({'width':1360,'height':930})
 p.set_input_files('#geoFiles','case/linked/GSE60716-GPL18578_series_matrix.txt.gz')
 p.locator('#paperNumbers .geoSet').wait_for()
 p.set_input_files('#docFiles','case/ioannidis.pdf')
 p.wait_for_function("!document.querySelector('main').inert")
 assert '完全相同' in p.locator('#crossArea').inner_text()
 p.set_input_files('#files','case/linked/GSE60716-GPL19117_series_matrix.txt.gz')
 p.wait_for_function("!document.querySelector('main').inert")
 assert 'GPL19117' in p.locator('#paperNumbers').inner_text()
 assert not errors,errors
 print('linked UI passed')
 b.close()
