import io,unittest,fitz,cv2
import numpy as np
from unittest.mock import patch
from geo import discover,acquire,profile,analyze_matrix
from crossdoc import compare_docs

class Linked(unittest.TestCase):
    def test_accessions(self):
        self.assertEqual(discover(['GSE60716, gse60716','GSE 12345; testGSE12345']),[dict(id='GSE60716',page=1),dict(id='GSE12345',page=2)])
        with patch('geo.read_public') as get:
            self.assertTrue(acquire('GSE1234',False)['errors'])
            self.assertTrue(acquire('GSE../../',True)['errors'])
            get.assert_not_called()

    def test_bundle(self):
        with patch('geo.read_public') as get:
            r=acquire('GSE60716',False)
            self.assertEqual(r['errors'],[])
            self.assertEqual([len(x['samples']) for x in r['matrices']],[4,16,12])
            self.assertEqual([len(x['contrasts']) for x in r['matrices']],[0,28,15])
            self.assertEqual([len(x['neighbors']) for x in r['matrices']],[0,1,8])
            get.assert_not_called()

    def test_online(self):
        raw=('!Series_geo_accession\tGSE34567\n!series_matrix_table_begin\nID_REF\tA\tB\n'+''.join(f'x{i}\t{i}\t{i+1}\n' for i in range(15))+'!series_matrix_table_end\n').encode()
        with patch('geo.read_public',side_effect=[b'<a href="GSE34567_series_matrix.txt.gz">',raw]):
            self.assertEqual(acquire('GSE34567',True)['matrices'][0]['used'],15)
        with self.assertRaises(ValueError):analyze_matrix(raw,'a',expected='GSE55555')

    def test_groups(self):
        v=np.arange(20.)
        x=np.column_stack([v,v,v+2,v+3,np.ones(20)])
        r=profile(x,list('abcde'),['A_1','A_2','B_1','B_2','c'])
        self.assertEqual(r['contrasts'][0]['up'],20)
        self.assertEqual(len(r['flags']),1)
        self.assertEqual(r['omitted'],['e'])

    def test_flipped(self):
        def pdf(z):
            d=fitz.open()
            page=d.new_page()
            page.insert_image(fitz.Rect(50,50,330,260),stream=cv2.imencode('.png',z)[1].tobytes())
            return d.tobytes()
        a=np.random.default_rng(3).integers(0,255,(210,280),dtype=np.uint8)
        first=pdf(a)
        with self.assertRaises(ValueError):compare_docs(first,first)
        self.assertFalse(compare_docs(first,pdf(np.ones_like(a)*255))['hits'])
        self.assertEqual(compare_docs(first,pdf(a[:,::-1]))['hits'][0]['direction'],'水平翻转')

