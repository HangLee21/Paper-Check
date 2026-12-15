import unittest
import fitz
import numpy as np
from audit import grim,recompute,scan,series,interval
from semantic import context,caption,ROOT
from engine import compare


class AuditTests(unittest.TestCase):
    def test_interval(self):
        r=interval(25,10,2)
        self.assertAlmostEqual(r['se'],.4)
        self.assertAlmostEqual(r['low'],9.17444,places=5)
        self.assertAlmostEqual(r['high'],10.82556,places=5)
        for n,s in [(1,3),(0,2),(3,-1),(3,float('nan'))]:
            self.assertRaises(ValueError,interval,n,10,s)

    def test_grim(self):
        self.assertEqual(grim(23,'3.21')['state'],'不相容')
        self.assertEqual(grim(4,'3.25')['totals'],[13,13])
        self.assertEqual(grim(2,'3.25',2)['state'],'可相容')
        self.assertEqual(grim(8,'0.13')['state'],'边界待核对')
        self.assertEqual(grim(8,'-0.13')['state'],'边界待核对')

    def test_prob(self):
        self.assertAlmostEqual(recompute('z','1.96','','','=','0.05')['prob'],.049996,places=5)
        self.assertAlmostEqual(recompute('t','0',18,'','>','.1','left')['prob'],.5)
        self.assertAlmostEqual(recompute('chi','5.991',2,'','=','0.05')['prob'],.05,places=4)
        self.assertEqual(recompute('r','-.50',30,'','<','.01')['state'],'可相容')
        self.assertEqual(recompute('F','1.0',10,10,'=','.50')['state'],'可相容')
        self.assertRaises(ValueError,recompute,'r','2',30,'','<','.05')

    def test_rounding(self):
        self.assertEqual(recompute('t','2.4',28,'','=', '.025')['state'],'可相容')
        self.assertEqual(recompute('t','2.400',28,'','=', '.025')['state'],'待核对')

    def test_scan(self):
        rows=scan('t(28) = 2.36, p = .01; F(2, 30) = 4.12, p < .05; z = −1.96, p ≤ .05')
        self.assertEqual([x['state'] for x in rows],['待核对','可相容','可相容'])

    def test_series(self):
        rows=[[str(i),str(1000-i*100)] for i in range(40)]
        res=series(rows,0,[],False)
        self.assertIsNone(res['pairs'][0]['levene'])
        self.assertAlmostEqual(res['pairs'][0]['r'],-1)
        self.assertLess(res['profiles'][0]['adjusted'],.01)
        self.assertLess(series(rows,0,[],True)['pairs'][0]['adjusted'],.01)

    def test_model(self):
        results=context(caption())['results']
        self.assertEqual(len(results),4)
        self.assertFalse(results[-1]['passage'])
        self.assertIn('control',results[1]['passage'].lower())


