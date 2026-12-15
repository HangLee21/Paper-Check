import unittest
import evidence_checks as ec
import measures
from statistics import mean,pstdev
from scipy.stats import ttest_ind


class EvidenceTests(unittest.TestCase):
    def test_local_precision_comparison(self):
        def groups(mixed):
            rows=[['Day']+['A']*4+['B']*10]
            for i in range(4):
                rows.append([i]+[round(.0314159*(i*4+j+1),2) for j in range(4)]+
                            [round(.03456891*(i*10+j+1),7 if mixed else 2) for j in range(10)])
            return measures.blocks(rows)
        self.assertFalse(ec.precision(groups(False),{}))
        f,=ec.precision(groups(True),{})
        self.assertEqual((f['short'],f['digits'],f['cells']),(16,2,'B2:E5'))

    def test_repeat_requires_partial_nonconstant(self):
        def run(last):
            return ec.repeats(measures.blocks([['Time','A','A','A'],[3,.123,.234,.345],[7]+last]),{})
        self.assertFalse(run([.123,.234,.345]))
        self.assertFalse(run([.123,.345,.234]))
        self.assertEqual(run([.123,.234,.999])[0]['times'],[3,7])

    def test_ambiguous_annotation(self):
        words=[(0,0,'q'),(15,5,'0.1234')]
        pages=[(1,'','Two-sided Mann-Whitney test (p-r)',words)]
        self.assertEqual(ec.panel_p('q',pages),(1,'MW',1,'0.1234'))
        words.append((18,10,'0.9999'))
        self.assertIsNone(ec.panel_p('q',pages))

    def test_exact_or_alternative(self):
        a,b=[1,3,4,6,7],[2,8,9,10,12]
        groups=[('A','A',2,a),('B','B',2,b)]
        label='%.5f'%ttest_ind(a,b).pvalue
        self.assertIsNotNone(ec.compare_test(groups,(1,'MW',1,label),{}))
        self.assertIsNone(ec.compare_test(groups,(1,'t',1,label),{}))
        b[-1]=4
        self.assertIsNone(ec.compare_test(groups,(1,'MW',1,label),{}))

    def test_endpoint_panel_units_and_strict_boundary(self):
        groups=measures.blocks([['Day','A','A'],[1,3,1],[2,3,4]])
        pages=[(2,'Tumour volume (mm3)','a, Body weight. b, Tumour kinetics by calliper.',[])]
        def scan(panel,unit):
            return ec.endpoints(groups,[],dict(sheet='7'+panel),pages,(1,3,unit))
        self.assertFalse(scan('a','mm'))
        self.assertFalse(scan('b','cm'))
        h,=scan('b','mm')
        self.assertEqual((h['cells'],h['count'],h['later']),('C3',1,0))

    def test_score_reversal(self):
        blocks=[]
        scores=[]
        for name,x,value in [('R',[1,2,3],1.05),('S',[1,2,3,4,5,6],1)]:
            z=[value-.1,value,value+.1]
            y=[mean(x)-v*pstdev(x) for v in z]
            blocks.extend([(name,'ref',1,[(2,3,x)]),(name,'drug',9,[(2,3,y)])])
            scores.append(('z score',name,4,z))
        sheets=[dict(sheet='a',_blocks=blocks,_small=([],scores))]
        f=ec.score_check(sheets,(1,'z score','ref'))
        self.assertEqual(f['matched'],2)
        self.assertIsNone(ec.score_check(sheets,(1,'z score','unrelated')))
