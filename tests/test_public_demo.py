import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from app import app


class PublicDemoTests(unittest.TestCase):
    def test_no_local_papers(self):
        with TemporaryDirectory() as tmp, patch('routes.ROOT', Path(tmp)):
            (Path(tmp) / 'case').mkdir()
            c = app.test_client()
            self.assertEqual(c.get('/case/library').json, {'papers': [], 'melo': False})
            for url in ('/case/melo', '/reference/melo'):
                self.assertEqual(c.get(url).status_code, 404)
            for case in ('melo', 'nature'):
                for suffix, mime in (('slides.html', 'text/html'), ('onepage.pdf', 'application/pdf')):
                    with c.get(f'/static/demos/{case}-{suffix}') as response:
                        self.assertEqual(response.status_code, 200)
                        self.assertEqual(response.mimetype, mime)
                        self.assertGreater(len(response.data), 1000)
