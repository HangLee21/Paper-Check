import unittest
import numpy as np
import cv2
from multiscale import retrieve
from validation_bands import sample

class TestRetrieval(unittest.TestCase):
    def test_ordinary_background(self):
        blank=np.ones((24,112),dtype=np.float32)
        stripes=np.repeat(np.arange(24,dtype=np.float32)[:,None],112,axis=1)
        self.assertEqual(retrieve([blank,stripes],[stripes,blank]),([],0,False))

    def test_transforms(self):
        rng=np.random.default_rng(121)
        for direction in range(4):
            a=sample(rng,False)
            b=sample(rng,False)
            z=a[3:21,5:107]
            if direction&1:z=z[:,::-1]
            if direction&2:z=z[::-1]
            b[2:20,6:106]=cv2.resize(z,(100,18))+rng.normal(0,1,(18,100))
            for left,right in [(a,b),(b,a)]:
                found,count,capped=retrieve([left],[right])
                self.assertTrue(found)
                self.assertEqual(found[0][3],direction)
                self.assertFalse(capped)
                self.assertGreater(count,0)
