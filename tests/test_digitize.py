import unittest
import io
import numpy as np
import cv2
from app import app
from digitize import bars,melo_plots
from semantic import ROOT


class ChartTests(unittest.TestCase):
    def test_solid(self):
        x=np.full((140,180),255,np.uint8)
        x[20:121,24:54]=60
        x[80:121,75:99]=10
        x[10:20,38:40]=0
        x[10:12,33:45]=0
        x[120:122]=0
        pts=bars(x,[5,5,173,120])
        self.assertEqual([p['y'] for p in pts],[20,80])
        self.assertEqual(pts[0]['x'],38.5)
        self.assertRaises(ValueError,bars,x,[0,0,2,3])
        self.assertEqual(bars(x,[115,20,170,115]),[])
        resp=app.test_client().post('/digitize',headers={'X-PaperCheck':'1'},data={
            'file':(io.BytesIO(cv2.imencode('.png',x)[1].tobytes()),'test.png'),'box':'[5,5,173,120]'})
        self.assertEqual(resp.json['points'],pts)

    @unittest.skipUnless((ROOT/'case/nihms631122.pdf').is_file(), 'Optional author manuscript not installed')
    def test_calibration(self):
        d=melo_plots((ROOT/'case/nihms631122.pdf').read_bytes())
        for plot,expected in zip(d['plots'],[[.086,.078,.070,.083,.071,.056],[1.17,.96,.65,.79,.76,.33]]):
            self.assertEqual(len(plot['points']),6)
            _,t,_,b=plot['box']
            for p,target in zip(plot['points'],expected):
                self.assertAlmostEqual((b-p['y'])*plot['high']/(b-t),target,delta=plot['high']/(b-t))

