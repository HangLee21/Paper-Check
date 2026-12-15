import unittest
import fitz
from patterns import chart_patterns,vector_bars
from review import inspect_paper,tables_check

class PatternTests(unittest.TestCase):
    def test_vector(self):
        doc=fitz.open()
        page=doc.new_page()
        for v in [0,5,10]:
            page.insert_text((60,303-v*10),str(v))
        for i,y in enumerate([10,20,30,40,50,60]):
            page.draw_rect(fitz.Rect(100+i*30,300-y,120+i*30,300),fill=(0,.3,.2))
        result=inspect_paper(doc.tobytes())['report']['charts']
        self.assertEqual(result['groups'][0]['values'],[1,2,3,4,5,6])
        self.assertEqual(result['findings'][0]['kind'],'柱高近似等差')

    def test_ignore_no_ticks(self):
        doc=fitz.open()
        page=doc.new_page()
        for i in range(8):
            page.draw_rect(fitz.Rect(50+i*20,100-i*6,60+i*20,115),fill=(0,.25,.6))
        self.assertFalse(vector_bars(page))

    def test_repeated_block(self):
        c=dict(values=[1,2,4,3]*2,title='bars',step=.01)
        self.assertEqual(chart_patterns(None,[c])['findings'][0]['kind'],'相似柱高片段')

    def test_small(self):
        c=dict(values=[1,2,3],title='short',step=.01)
        self.assertEqual(chart_patterns(None,[c])['findings'],[])

    def test_sequence(self):
        rows=[['measure','group']]+[[str(i),'A'] for i in range(40)]
        item=tables_check([dict(page=1,rows=rows)],False)[0]
        self.assertEqual(item['coverage']['runs'],1)
        self.assertIn('排列规律异常',[x['kind'] for x in item['findings']])

