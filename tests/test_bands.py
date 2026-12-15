import unittest
import cv2 as cv
import fitz
import numpy as np
from bands import panels, match
from review import ROOT,inspect_paper,MELO_SHA

class BandTests(unittest.TestCase):
    @unittest.skipUnless((ROOT/'case/nihms631122.pdf').is_file(), 'Optional author manuscript not installed')
    def test_shifted_document(self):
        with fitz.open(ROOT/'case/nihms631122.pdf') as pdf:
            pdf.new_page(pno=0)
            remade=pdf.tobytes()
        d=inspect_paper(remade)
        self.assertNotEqual(d['report']['sha'],MELO_SHA)
        self.assertNotIn('chart',d)
        hits=d['report']['images']['bands']['hits']
        self.assertTrue(any(h['page']==20 and h['ids']==[2,5] and h['op']=='水平翻转' for h in hits))

    def test_synthetic(self):
        a=np.full((210,400),255,np.uint8)
        rng=np.random.default_rng(589)
        for y in [25,115]:
            cv.rectangle(a,(50,y),(300,y+50),0,2)
            a[y+3:y+48,53:298]=rng.integers(110,220,(45,245),dtype=np.uint8)
        self.assertEqual(match(a,panels(a))[0],[])
        a[118:163,53:298]=a[28:73,53:298][:,::-1]
        rows,n=match(a,panels(a))
        self.assertEqual(n,1)
        self.assertEqual(rows[0]['op'],'水平翻转')
        self.assertGreater(rows[0]['score'],.99)

