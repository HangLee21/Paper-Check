import unittest
import numpy as np
from advanced import compare_variances,split_test,shape_tests,near_copy,digit_test,p_window,screen,adjust,geo_screen
from numeric import analyze

class Advanced(unittest.TestCase):
    def setUp(self):
        self.rng=np.random.default_rng(707)

    def test_variances(self):
        x=self.rng.normal(size=30)
        same=compare_variances([x,x[::-1],x+10],'A')
        self.assertEqual(same['tail'],'高')
        self.assertLess(same['p'],.001)
        different=compare_variances([x,x[::-1],10*x],'B')
        self.assertLess(different['p'],.001)
        self.assertEqual(different['tail'],'低')
        self.assertEqual(different,compare_variances([x,x[::-1],10*x],'B'))
        self.assertIsNone(compare_variances([x,x],'C'))
        self.assertIsNone(compare_variances([x,x,np.ones(30)],'C'))
        self.assertLess(split_test(np.tile(x,4),'D')['p'],.01)

    def test_shape_digits(self):
        tests=shape_tests(np.linspace(0,1,50),'A')
        self.assertTrue(all(v['p']<.01 for v in tests))
        self.assertFalse(shape_tests(np.ones(40),'B'))
        self.assertLess(digit_test(np.arange(100)+.5,'A')['p'],.001)
        self.assertIsNone(digit_test(np.arange(100.),'B'))

    def test_noise_and_threshold(self):
        x=self.rng.normal(size=50)
        self.assertTrue(near_copy(x,x+self.rng.normal(0,.02,50),'A')['flag'])
        self.assertIsNone(near_copy(x,self.rng.normal(size=50),'B'))
        self.assertIsNone(near_copy(x,x,'C'))
        self.assertIsNone(p_window([.049,.05])['p'])
        self.assertLess(p_window([.049]*15+[.05])['p'],.01)
        rows=[['p_value']]+[[str(p)] for p in [.049]*15+[.05]]
        self.assertTrue(screen(rows,[])['items'][0]['flag'])
        self.assertFalse(screen(rows,[],exclude=[0])['items'])

    def test_long(self):
        rows=[['group','value']]+[[g,str(x)] for g in ['A','B','C'] for x in self.rng.normal(size=16)]
        result=screen(rows,analyze(rows)['groups'])
        self.assertEqual(result['items'][0]['sizes'],(16,16,16))
        self.assertEqual(result['items'][0]['names'],['A','B','C'])

    def test_adjust(self):
        items=adjust([dict(kind='A',p=.03),dict(kind='A',p=.5),dict(kind='B',p=.03)])
        self.assertEqual([v['flag'] for v in items],[False,False,True])

    def test_matrix(self):
        samples=[dict(id=str(i)) for i in range(12)]
        c=np.eye(12)
        groups={i:[i,i+1] for i in range(0,12,2)}
        for i,j in groups.values():c[i,j]=c[j,i]=.95
        self.assertEqual(geo_screen(c,{},samples)['draws'],0)
        self.assertLess(geo_screen(c,groups,samples)['p'],.01)

    def test_noisy_control(self):
        hits=0
        for _ in range(100):
            r=compare_variances(self.rng.normal(size=(4,24)),'control')
            hits+=r['p']<.05
        self.assertLess(hits,13)
