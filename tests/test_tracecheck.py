import io
import unittest
import json
from openpyxl import Workbook
import numpy as np
from tracecheck import scan,compare,prior
from app import app

class TestTrace(unittest.TestCase):
    def test_percent(self):
        rows=[['A','B'],[21,79],[46,54],[36,64],['Unpaired t test',''],['P value',.03]]
        f=scan(rows)['items'][0]
        self.assertEqual((f['df'],f['reported'],f['cells']),(2,.03,'A2:B4'))
        self.assertGreater(f['alternative'],.05)
        rows[3][1]=62
        self.assertFalse(scan(rows)['items'])
        self.assertFalse(scan(rows,exclude=[1])['items'])

    def test_fit_full_and_break(self):
        t=np.arange(16.)
        y=2.1*(1-np.exp(-t*.32))
        rows=[['time','range']]+list(zip(t,y.round(7)))+[[8,.05]]
        f=scan(rows)['items'][0]
        self.assertEqual((f['model'],f['n'],f['total']),('单指数恢复',16,17))
        self.assertGreater(f['full'],.1)
        self.assertLess(f['error'],6e-8)
        rows[-1][0]=16
        self.assertFalse(scan(rows)['items'])
        self.assertEqual(scan([['x','y']]+[[i,i*i+.3] for i in range(20)])['items'][0]['model'],'二次多项式')

    def test_grid(self):
        v=10**(np.array([11,35,18,22,28,40,33])*.01)
        g=scan([['amount']]+[[x] for x in v])['items'][0]
        self.assertEqual((g['base'],g['digits'],g['n']),(10,2,7))
        self.assertFalse(scan([['id']]+[[i] for i in range(1,20)])['items'])

    def test_pairs(self):
        x=np.array([2.78123112,1.11145433,3.12345678])
        def part(values,name):
            return dict(sheet=name,**scan([['group','amount']]+list(zip(['x','x','y'],values))))
        for y,mode in [(x*1.48,'比例'),(x-1.1,'平移')]:
            r=compare([part(x,'s'),part(y,'q')])
            self.assertEqual(r[0]['operation'],mode)
            self.assertTrue(r[0]['boundary'])
        self.assertFalse(compare([part(x,'s'),part(x,'q')]))
        self.assertFalse(compare([part(x,'s'),part(x+[0,.01,0],'q')]))
        self.assertEqual(prior('[{"windows":[{"values":[0,1,2]}]}]')[0]['windows'],[])

    def test_uploaded_workbook(self):
        book=Workbook()
        for s,k in [(book.active,1),(book.create_sheet(),3)]:
            s.append(['amount'])
            for x in [3.1342699,1.0938911,4.0981293]:s.append([x*k])
        f=io.BytesIO()
        book.save(f)
        f.seek(0)
        r=app.test_client().post('/stats',data={'file':(f,'trial.xlsx')},headers={'X-PaperCheck':'1'})
        self.assertEqual(r.status_code,200)
        self.assertEqual(len(r.get_json()['trace']['links']),1)

    def test_independent_noise(self):
        rng=np.random.default_rng(123714)
        parts=[]
        for i in range(48):
            x=np.arange(18.)
            y=3*(1-np.exp(-.21*x))+rng.normal(0,.015,len(x))
            r=scan([['time','signal']]+list(zip(x,y)))
            self.assertFalse(r['items'])
            parts.append(dict(sheet=str(i),**r))
        self.assertFalse(compare(parts))
