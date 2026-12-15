import unittest
from app import app
from numeric import analyze
from workspace_checks import plot_values,replicate_checks,progress
import numpy as np

class TestWorkspace(unittest.TestCase):
    def test_mean_sd_and_sem(self):
        rows=[['group','rep1','rep2','rep3','mean','SD','SEM'],['A','1','2','3','2','1','0.577'],['B','1','2','3','4','1','0.577']]
        checks=replicate_checks(rows,1,[])
        self.assertEqual(len(checks),6)
        self.assertEqual([c['row'] for c in checks if not c['ok']],[3])
        self.assertEqual(replicate_checks(rows,1,[1,2]),[])
    def test_noisy_columns(self):
        rng=np.random.default_rng(5)
        x=rng.normal(size=64)
        y=5+x*2+rng.normal(size=64)*.002
        z=rng.normal(size=64)
        rows=[['first','rescaled','control']]+[[str(v) for v in row] for row in zip(x,y,z)]
        hits=[f for f in analyze(rows)['findings'] if f['kind']=='近似线性变化']
        self.assertEqual(len(hits),1)
        self.assertNotIn('control',hits[0]['col'])
    def test_explicit_units(self):
        rows=[['figure','group','unit','mean'],['Fig 1','control','mm','1.20']]
        self.assertEqual(plot_values(rows,1),[['Fig 1','control','mm',1.2,0.005]])
        rows[0][2]='other'
        self.assertEqual(plot_values(rows,1),[])
    def test_job(self):
        client=app.test_client()
        uid='af'*16
        progress(uid,'stage')
        self.assertEqual(client.get('/progress/'+uid).json['stage'],'stage')
        self.assertEqual(client.delete('/progress/'+uid).status_code,403)
        client.delete('/progress/'+uid,headers={'X-PaperCheck':'1'})
        with self.assertRaises(ValueError):progress(uid,'another')
        from workspace_checks import jobs
        jobs.pop(uid,None)

