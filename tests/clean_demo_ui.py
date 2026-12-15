from playwright.sync_api import sync_playwright
from pathlib import Path
import time
out=Path('../output/playwright/accept12')
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as w:
 b=w.chromium.launch(channel='chrome')
 p=b.new_page(viewport={'width':1366,'height':800})
 p.set_default_timeout(12000)
 errs=[]
 p.on('pageerror',lambda e:(print('ERR',e,flush=True),errs.append(str(e))))
 p.on('response',lambda r:print('http',r.status,r.url[-32:],flush=True) if r.status>=400 else None)
 p.goto('http://127.0.0.1:5178')
 p.locator('.libraryCover').wait_for()
 def done():
  p.wait_for_function("!document.querySelector('main').inert",timeout=165000)
  print('notice',p.locator('#notice').text_content(),flush=True)
 def shot(n):
  p.wait_for_timeout(340)
  p.screenshot(path=out/(n+'.png'))
  print(n,p.evaluate('document.documentElement.scrollWidth'),flush=True)
 shot('home')
 p.uncheck('#onlineGeo')
 for name,sel in [('nature','.publication:has-text("Nature")'),('melo','#exampleXml')]:
  p.click('#open-home')
  p.click(sel)
  done()
  print(p.locator('#linkedStatus').inner_text(),flush=True)
  assert 'measure.csv' not in p.locator('#whole').inner_text()
  result=p.locator('#whole').text_content()
  if name=='nature':
   assert '8.436' in result
   assert '0.0797128' in result and '1.00695555' in result
   for i in range(4):
    p.locator('.auditRow button').nth(i).click()
    shot('trace-'+str(i))
   p.locator('.auditRow button').first.click()
   assert '0.053134' in result and '0.0024' in result
  else:
   assert '0.9015' in result and '0.7351' in result
  p.click('#open-numbers')
  p.locator('.drFull>summary').click()
  p.locator('.simPlot:visible').first.scroll_into_view_if_needed()
  shot(name+'-advanced')
  p.click('#caseNav')
  if name=='melo':
   p.locator('.contextPanel summary').first.click()
   p.get_by_text('载入课程资料并对照',exact=True).click()
   rows=p.locator('.courseRow')
   rows.nth(8).wait_for()
   assert rows.count()==9
   for n,status in [(1,'常规候选对应'),(7,'方向不符'),(8,'常规候选对应'),(9,'扩展候选')]:
    row=rows.nth(n-1)
    assert status in row.inner_text(),row.inner_text()
    row.locator('button').click()
    p.locator('dialog .readerPictures img').first.wait_for()
    if n in (7,9):shot('evidence'+str(n))
    p.keyboard.press('Escape')
   p.locator('.contextPanel summary').first.click()
  p.locator('.auditRow button').first.click()
  assert p.locator('.auditContent').inner_text()
  p.click('#present')
  p.keyboard.press('ArrowRight')
  shot(name+'-slide2')
  with p.expect_download() as ev:p.get_by_text('下载离线展示').click()
  dest=(out/(name+'-slides.html')).resolve()
  ev.value.save_as(dest)
  other=b.new_page(viewport={'width':1366,'height':768})
  other.on('pageerror',lambda e:errs.append(str(e)))
  other.goto(dest.as_uri())
  other.keyboard.press('ArrowRight')
  other.locator('.pair:visible').wait_for(timeout=5000)
  other.screenshot(path=out/(name+'-offline.png'))
  other.keyboard.press('ArrowRight')
  print(other.locator('section:visible').inner_text()[:208],flush=True)
  assert other.locator('.slideChart:visible').count()
  if name=='melo':
   other.keyboard.press('ArrowRight')
   assert other.locator('.slideAudit article:visible').count()==4
   other.screenshot(path=out/'audit-offline.png')
  else:
   other.keyboard.press('ArrowRight')
   assert '0.0797128' in other.locator('section:visible').inner_text()
   other.screenshot(path=out/'nature-trace.png')
  other.close()
  p.keyboard.press('Escape')
  p.evaluate("document.body.classList.add('briefPrint')")
  p.pdf(path=out/(name+'-onepage.pdf'),prefer_css_page_size=True,print_background=True)
  p.evaluate("document.body.classList.remove('briefPrint')")
  with p.expect_download() as ev:p.click('#htmlExport')
  ev.value.save_as(out/(name+'-full.html'))
  p.click('#open-images')
  if name=='melo':
   p.locator('#imageReader button:has-text("扩展检索")').first.click()
   assert '峰' in p.locator('#imageReader').inner_text()
  p.set_viewport_size(dict(width=390,height=844))
  shot(name+'-gallery12')
  p.set_viewport_size(dict(width=1366,height=800))
  p.click('#themeToggle')
  shot(name+'-night')
  p.click('#themeToggle')
 assert not errs,errs
 b.close()
