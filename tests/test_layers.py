import unittest
import fitz
import cv2
import numpy as np
from sources import extract
from review import image_check

class TestPageLayers(unittest.TestCase):
    def test_only_distinct_locations_are_compared(self):
        png=cv2.imencode('.png',np.random.default_rng(7).integers(0,255,(80,80),dtype=np.uint8))[1].tobytes()
        with fitz.open() as pdf:
            page=pdf.new_page()
            for x in (10,10,14,180):
                page.insert_image(fitz.Rect(x,20,x+80,100),stream=png)
            pdf.new_page().insert_image(fitz.Rect(10,20,90,100),stream=png)
            figs=extract(pdf.tobytes())['figures']
        self.assertEqual(len(figs),4)
        hits=image_check(figs)['hits']
        self.assertEqual(len(hits),5)
        self.assertNotIn((0,1),[(h['a'],h['b']) for h in hits])
