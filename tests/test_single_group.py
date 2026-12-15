import unittest
import numpy as np
from numeric import analyze
from single_group import patterns,sheet_groups

class SingleGroup(unittest.TestCase):
    def kinds(self,x):
        return {f['kind'] for f in patterns(x)}

    def test_fraction(self):
        rows=[['reading']]+[[str(i+.5)] for i in range(15)]
        r=analyze(rows)
        self.assertIn('小数部分集中',[f['kind'] for f in r['findings']])
        self.assertEqual(r['groups'][0]['cells'],'A2:A16')
        self.assertFalse(patterns(np.arange(11)+.5))
        self.assertIn('末位数字集中',self.kinds(np.arange(24)*.05))

    def test_offsets(self):
        self.assertIn('增减幅度固定',self.kinds(np.cumsum([.5,.5,.5,-.5,.5,.5,.5,.5,-.5,.5,.5,.5])))
        self.assertIn('波动循环重复',self.kinds(np.cumsum([1,-2,5,-1]*5)))
        a=np.array([3,2,9,7,20,17,19,4])
        self.assertIn('片段整体平移',self.kinds(np.r_[a,a+.5]))
        self.assertFalse(self.kinds(np.arange(24)))

    def test_group_boundaries(self):
        a=[['group','value']]+[['A' if i<9 else 'B',str(i+.5)] for i in range(18)]
        self.assertFalse(analyze(a)['groups'])
        a=[['reading']]+[[str(i+.5)] if i!=9 else [''] for i in range(18)]
        self.assertFalse(analyze(a)['groups'])

    def test_time(self):
        data=[['Time (s)']]+[[i*.5] for i in range(20)]
        self.assertFalse(sheet_groups(data,lambda v:isinstance(v,float))[0]['flags'])
        data.append([9.1])
        g=sheet_groups(data,lambda v:isinstance(v,float))[0]
        self.assertEqual(g['flags'][0]['kind'],'时间顺序回退')
        self.assertIn('A21 到 A22',g['flags'][0]['detail'])

    def test_control(self):
        rng=np.random.default_rng(7421)
        for x in rng.normal(size=(100,40)).round(3):
            self.assertFalse(patterns(x))
