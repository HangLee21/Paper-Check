"""Browser smoke test against both locally packaged cases."""
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path('../output/playwright/data-reader')
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as w:
 b=w.chromium.launch(channel='chrome')
 page=b.new_page(viewport={'width':1366,'height':800})
 errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://127.0.0.1:5178/')
 page.uncheck('#onlineGeo')
 for name,sel in [('nature','.publication:has-text("Nature")'),('melo','#exampleXml')]:
  page.click('#open-home')
  page.click(sel)
  page.wait_for_function("!document.querySelector('main').inert",timeout=220000)
  print(name,errors,flush=True)
  page.click('#open-numbers')
  page.locator('.drBody').wait_for(timeout=8000)
  print(page.locator('.drIndex').inner_text(),flush=True)

  for width in [1366,390]:
   page.set_viewport_size(dict(width=width,height=800))
   for i in range(page.locator('.drIndex button').count()):
    if width<820:page.select_option('.drMobile',index=i)
    else:page.locator('.drIndex button').nth(i).click()
    page.wait_for_timeout(400)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(name,width,i)
    if page.locator('.drTrace').count():
     assert page.locator('.drTrace b').last.bounding_box()['height']<24
    if width>820:
     assert page.locator('.drIndex button').first.bounding_box()['width']>200
    if i<2:page.screenshot(path=out/f'{name}-{width}-{i}.png')
    if page.locator('.drChoice').count():
     page.select_option('.drChoice',index=page.locator('.drChoice option').count()-1)
    assert not errors,errors
  page.set_viewport_size(dict(width=1366,height=800))
  page.locator('.drIndex button').first.click()
  page.click('#themeToggle')
  page.wait_for_timeout(400)
  page.screenshot(path=out/f'{name}-night.png')
  page.click('#themeToggle')
  page.locator('.drFull>summary').click()
  assert page.locator('.drFull .simPlot').first.is_visible()
  page.click('#caseNav')
 assert not errors,errors
 b.close()
