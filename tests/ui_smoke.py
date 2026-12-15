"""Optional end-to-end checks on a running local instance; needs playwright + Chrome."""
from pathlib import Path
import csv,io
from playwright.sync_api import sync_playwright
out=Path(__file__).resolve().parents[2]/'output/playwright'
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as engine:
 b=engine.chromium.launch(channel='chrome')
 p=b.new_page(viewport={'width':1440,'height':960})
 p.set_default_timeout(60000)
 failures=[]
 p.on('pageerror',lambda e:failures.append(str(e)))
 p.goto('http://127.0.0.1:5178')
 p.wait_for_timeout(800)
 p.screenshot(path=out/'PaperCheck-06.png',full_page=True)
 p.locator('#exampleXml').click()
 p.locator('#technicalReport > summary').click()
 p.locator('#whole').get_by_text('核对 MCF10A 柱顶').wait_for()
 p.wait_for_timeout(500)
 p.pdf(path=out/'PaperCheck-06.pdf',prefer_css_page_size=True,print_background=True)
 p.locator('#whole').get_by_text('核对 MCF10A 柱顶').click()
 p.locator('.pmark').first.wait_for()
 p.wait_for_timeout(650)
 p.screenshot(path=out/'digit6.png',full_page=True)
 def click(text):
    p.locator('#plots').get_by_role('button',name=text,exact=True).click()
 def export(group):
    with p.expect_download() as event:click('导出 CSV')
    file=out/(group+'.csv')
    event.value.save_as(file)
    rows=list(csv.reader(io.StringIO(file.read_text(encoding='utf-8-sig'))))
    assert len(rows)==7 and rows[1][8]==group,rows[1]
    return float(rows[1][2])
 assert export('MCF10A')==.086
 click('↑')
 assert p.locator('.reading b').first.text_content()== '0.087'
 click('MDA-MB231')
 assert export('MDA-MB231')==1.17
 click('MCF10A')
 assert p.locator('.reading b').first.text_content()== '0.087'
 click('识别柱形')
 p.get_by_text('识别到 6 根',exact=False).wait_for()
 assert p.locator('.reading b').first.text_content()== '0.086'
 click('↑')
 click('加入报告')
 p.locator('#technicalReport > summary').click()
 p.get_by_text('人工保存',exact=False).wait_for()
 p.locator('#open-numbers').click()
 p.locator('#open-plots').click()
 click('送入数据分析')
 p.locator('#analysis').wait_for()
 p.locator('#open-numbers').click()
 p.locator('#open-plots').click()
 p.set_viewport_size({'width':390,'height':844})
 p.wait_for_timeout(600)
 p.screenshot(path=out/'phone6.png',full_page=True)
 assert p.locator('body').bounding_box()['width']<=390
 p.set_viewport_size({'width':1440,'height':960})
 p.locator('#open-home').click()
 p.set_input_files('#files',Path(__file__).resolve().parents[1]/'case'/'ioannidis.pdf')
 p.locator('#technicalReport > summary').click()
 p.locator('#whole').get_by_text('表 4',exact=False).first.wait_for()
 p.locator('#open-numbers').click()
 p.locator('#open-plots').click()
 img=p.locator('.digit-scroll')
 img.wait_for()
 p.wait_for_timeout(500)
 img.click(position={'x':60,'y':220})
 img.click(position={'x':250,'y':60})
 p.locator('.scaleGrid select').select_option('points')
 click('手动加点')
 img.click(position={'x':155,'y':140})
 assert abs(float(p.locator('.reading b').first.text_content())-.5)<.02
 assert not failures,failures
 print('UI smoke passed')
 b.close()




