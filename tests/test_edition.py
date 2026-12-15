import unittest
from unittest.mock import patch
import numpy as np
from patches import screen
from semantic import retrieve

class JournalTests(unittest.TestCase):
    def test_local_texture(self):
        rng=np.random.default_rng(7)
        a=rng.integers(10,220,(96,96),dtype=np.uint8)
        a[48:84,48:84]=a[:36,:36][:,::-1]
        result=screen([{'box':[0,0,1,1],'page':1}],[(0,a)],set())
        self.assertEqual(result['hits'][0]['op'],'水平翻转')

    def test_gutters(self):
        a=np.tile(np.repeat([50,250,110],12),(108,3)).astype(np.uint8)
        self.assertFalse(screen([{'box':[0,0,1,1],'page':1}],[(0,a)],set())['hits'])

    def test_late_page(self):
        pages=('A sentence without the keyword. '*120,'Patient records include the marker alfa77.','Marker alfa77 in replicated samples.')
        with patch('semantic.embedding',side_effect=ImportError):
            result=retrieve(pages,'alfa77')
        self.assertEqual({v['page'] for v in result['results']},{2,3})
        self.assertFalse(result['semantic'])

