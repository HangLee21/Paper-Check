import unittest
from measures import blocks, review

def check(*tables):
    sheets=[dict(sheet=str(i),_blocks=blocks(t)) for i,t in enumerate(tables)]
    return review([dict(label='test',url='',sheets=sheets)])

class TestMeasures(unittest.TestCase):
    def test_multi_header_sparse_and_partial(self):
        rows=[['trial',None,None,None,None],['Day after intervention']+['alpha']*4]
        for i,factor in enumerate([1,1.5,2,3,4]):
            rows.extend([[2*i]+[x*factor for x in [1,2,3,4]],[2*i+1]+[None]*4])
        result=check(rows)
        self.assertEqual(result['growth'][0]['cells'],'B3:E11')
        self.assertEqual(result['growth'][0]['steps'][1]['u'],4)
        rows[6][1]=None
        self.assertFalse(check(rows)['growth'])
        rows[6][1]=2.7
        self.assertFalse(check(rows)['growth'])

    def test_cross_group_horizontal_and_controls(self):
        a=[1.23567,2.35678,4.56789,6.78912,5.89654]
        def panel(group,x):
            return [['time']+[group]*5,[0]+x,[5,1,2,3,4,5]]
        first=panel('Control',a)
        second=panel('Treatment',a)
        matches=check(first,second)['matches']
        self.assertEqual(len(matches),1)
        self.assertEqual(matches[0]['values'],a)
        self.assertEqual(matches[0]['right']['cells'],'B2:F2')
        self.assertFalse(check(first,first)['matches'])
        self.assertFalse(check(first,panel('Treatment',a[::-1]))['matches'])
        self.assertFalse(check(panel('A',list(range(5))),panel('B',list(range(5))))['matches'])

    def test_vertical_multiple_blocks(self):
        rows=[]
        for name in ['A','B']:
            rows.append(['周数',name,name])
            rows.extend([[i,x,i] for i,x in enumerate([1.11111,1.22222,1.33333,1.44444])])
        m=check(rows)['matches']
        self.assertEqual(len(m),1)
        self.assertEqual(m[0]['right']['cells'],'B7:B10')
        self.assertEqual(m[0]['direction'],'纵向')
