import unittest
from unittest.mock import patch
import numpy as np
from patches import textured
from publisher import BUNDLE,discover_article,acquire_sources,checks

class TestPublisher(unittest.TestCase):
    def test_no_guess(self):
        self.assertIsNone(discover_article('10.1038/s41586-026-11259-z 10.1038/s41586-026-11251-4'))
        with patch('publisher.publisher_links') as call:
            self.assertFalse(acquire_sources('s12345-025-12345-a',False)['books'])
            call.assert_not_called()

    def test_only_labelled_tails(self):
        rows=[['t, df','t=2.228, df=10'],['P value (two tailed)',.05]]
        self.assertTrue(list(checks(rows))[0]['ok'])
        rows[1][1]=.008
        self.assertFalse(list(checks(rows))[0]['ok'])
        rows[1][0]='P value'
        self.assertFalse(list(checks(rows)))

    @unittest.skipUnless((BUNDLE/'s41586-026-11259-z/41586_2026_11259_MOESM5_ESM.xlsx').is_file(), 'Optional Nature workbooks not installed')
    def test_local_publisher(self):
        with patch('publisher.read_public') as get:
            data=acquire_sources('s41586-026-11259-z',False)
            get.assert_not_called()
        self.assertFalse(data['errors'])
        self.assertEqual(len(data['books']),13)
        sheets=[s for b in data['books'] for s in b['sheets']]
        tests=[t for s in sheets for t in s['tests']]
        self.assertEqual((len(sheets),len(tests)),(81,29))
        raw=[t['raw'] for t in tests if t['raw']]
        self.assertEqual(len(raw),3)
        self.assertAlmostEqual(raw[0]['means'][0],3.93336667)
        self.assertAlmostEqual(raw[0]['calc'],.00004276448,places=9)
        self.assertTrue(all(t['ok'] for t in raw+tests))

    def test_border_does_not_count_as_texture(self):
        tile=np.zeros((36,36),dtype=np.uint8)
        tile[:,16:20]=255
        tile[8:13,:]=255
        tile[25:,25:]=100
        self.assertFalse(textured(tile,tile<242))
        tile[:6,:6]=120
        self.assertTrue(textured(tile,tile<242))
