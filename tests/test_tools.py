import io
import unittest
import fitz
from openpyxl import Workbook
from numeric import analyze,read_table
from sources import extract,resolve
from app import app


class TestTools(unittest.TestCase):
    def test_formats(self):
        for data in (b'a,b\n1,2',b'a\tb\n1\t2',b'[{"a":1,"b":2}]'):
            self.assertEqual(read_table(data,'file')[0],[['a','b'],['1','2']])
        wb=Workbook()
        sheet=wb.create_sheet('第二表')
        sheet.append(['a','b'])
        sheet.append([1,2])
        buf=io.BytesIO()
        wb.save(buf)
        self.assertEqual(read_table(buf.getvalue(),'case.xlsx',1)[0][1],['1','2'])

    def test_stats(self):
        rows=[['a','b','c','d']]+[[str(x),str(x*2),str(100-x),''] for x in range(10)]
        rows.append(rows[3])
        r=analyze(rows)
        self.assertEqual(r['findings'][0]['rows'],[4,12])
        self.assertEqual(r['stats'][-1]['missing'],11)
        self.assertIn('互补数列',[f['kind'] for f in r['findings']])
        self.assertEqual(analyze(rows,exclude=[0,1,2])['findings'],[])

    def test_digits(self):
        rows=[['x']]+[[str(10*i)] for i in range(100)]
        self.assertFalse(analyze(rows)['digits'])
        self.assertLess(analyze(rows,digits=True)['digits'][0]['adjusted'],.05)
        self.assertFalse(analyze(rows[:-1],digits=True)['digits'])

    def test_shift(self):
        vals=[1,2,3,4,5,6,7,9,1,2,3,4,5,6,7]
        r=analyze([['x']]+[[str(v)] for v in vals])
        self.assertEqual(r['findings'][-1]['rows'],[2,10])
        self.assertIn('连续 7 项',r['findings'][-1]['detail'])

    def test_pdf(self):
        doc=fitz.open()
        p=doc.new_page()
        for v in [10,80,150]:
            p.draw_line((v,10),(v,150))
            p.draw_line((10,v),(150,v))
        for x,y in [(25,40),(25,110),(100,40),(100,110)]:
            p.insert_text((x,y),'123')
        self.assertEqual(extract(doc.tobytes())['tables'][0]['rows'][0],['123','123'])

    def test_private(self):
        for s in ['file:///x','https://127.0.0.1','http://169.254.169.254','http://10.0.0.1']:
            with self.assertRaises(ValueError):
                resolve(s)

    def test_api(self):
        res=app.test_client().post('/stats',headers={'X-PaperCheck':'1'},data={
            'file':(io.BytesIO('数值\n1\n2\n3'.encode('gb18030')),'sample.csv')})
        self.assertEqual(res.json['stats'][0]['mean'],2)

