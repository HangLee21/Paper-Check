import unittest
import numpy as np
from unittest.mock import patch
from lanes import lane_pairs
from labels import read_labels

class TestLanes(unittest.TestCase):
    def tile(self,z):
        return [(1,(0,0,112,24),z.astype('float32'))]

    def test_mirror_noise_and_missing(self):
        y,x=np.mgrid[:24,:112]
        z=np.full(x.shape,220.)
        for i in range(6):
            z-=(70+12*i)*np.exp(-((x-10-18*i)/5)**2-((y-(7+i*2))/4)**2)
        hits,tried=lane_pairs(self.tile(z),self.tile(z[:,::-1]))
        self.assertGreater(tried,0)
        self.assertEqual(hits[0][1],1)
        self.assertGreater(min(hits[0][-1]),.99)
        for other in [np.full_like(z,80),np.random.default_rng(4).normal(140,20,z.shape)]:
            self.assertFalse(lane_pairs(self.tile(z),self.tile(other))[0])

    def test_no_ocr(self):
        with patch('labels.reader',side_effect=ImportError):
            self.assertEqual(read_labels([np.zeros((15,50,3),dtype='uint8'),None]),[None,None])

    def test_uncertain_label(self):
        with patch('labels.reader') as reader:
            reader.return_value.return_value=([('AB',.92),('AC',.85),('D',.8)],0)
            self.assertEqual(read_labels([np.zeros((15,50,3),dtype='uint8')]),[None])

