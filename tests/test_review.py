import io
import unittest
import cv2
import fitz
import numpy as np

from app import app
from review import ROOT,inspect_paper,tables_check,text_check,arithmetic


class TestReview(unittest.TestCase):
    @unittest.skipUnless((ROOT/'case/nihms631122.pdf').is_file(), 'Optional author manuscript not installed')
    def test_user_pdf(self):
        with app.test_client().get('/case/melo') as response:
            d=inspect_paper(response.data)
        self.assertEqual((d['total'],len(d['figures']),len(d['tables'])),(28,7,0))
        self.assertFalse({'strips','concerns','suggestions'} & d.keys())
        self.assertGreater(d['report']['images']['bands']['pairs'],0)
        self.assertIn('Immunoblot of Dicer',d['texts'][18])
        self.assertEqual(len(d['report']['text']['mentions']['P 值']),7)

    def test_original(self):
        pdf=(ROOT/'case/ioannidis.pdf').read_bytes()
        r=app.test_client().post('/review',headers={'X-PaperCheck':'1'},data={'file':(io.BytesIO(pdf),'paper.pdf')})
        self.assertEqual(r.status_code,200)
        d=r.get_json()
        self.assertEqual([d['total'],len(d['figures']),len(d['tables'])],[6,2,4])
        self.assertEqual(d['report']['images']['pairs'],1)
        rows=d['report']['tables'][-1]['ppv']
        self.assertEqual(len(rows),9)
        self.assertTrue(all(v['ok'] for v in rows))
        self.assertAlmostEqual(rows[0]['calc'],.84974093)

    def test_author(self):
        path=ROOT/'case/paper.xml'
        if not path.exists():self.skipTest('Local PMC XML not cached')
        d=inspect_paper(path.read_bytes(),True)
        self.assertEqual(d['captions'],7)
        self.assertEqual(d['report']['images']['eligible'],0)
        self.assertEqual(len(d['report']['text']['mentions']['P 值']),9)
        self.assertFalse(d['report']['text']['checks'])

    def test_generated(self):
        pdf=fitz.open()
        arr=np.random.default_rng(2).integers(0,255,(100,150),dtype=np.uint8)
        for image in (arr,arr[:,::-1]):
            page=pdf.new_page()
            page.insert_image(fitz.Rect(20,20,320,220),stream=cv2.imencode('.png',image)[1].tobytes())
            page.insert_text((20,250),'t(28) = 2.36, p = .01')
        d=inspect_paper(pdf.tobytes())
        self.assertFalse(d['report']['known'])
        self.assertEqual(d['report']['images']['hits'][0]['op'],'水平翻转')
        self.assertEqual(d['report']['text']['checks'][0]['state'],'待核对')

    def test_table(self):
        rows=[['x','y']]+[[str(i),str(i*3)] for i in range(10)]
        r=tables_check([dict(page=1,rows=rows)],False)
        self.assertTrue(any(v['kind']=='线性关系' for v in r[0]['findings']))

    def test_math(self):
        r=list(arithmetic('2 + 3 = 6; 1/4 = 25%; 1 / 0 = 2','p.1'))
        self.assertEqual([row['ok'] for row in r],[False,True])

    def test_blank(self):
        d=fitz.open()
        d.new_page()
        r=inspect_paper(d.tobytes())['report']
        self.assertEqual(r['missing'],['第 1 页'])
        self.assertEqual(r['text']['characters'],0)

