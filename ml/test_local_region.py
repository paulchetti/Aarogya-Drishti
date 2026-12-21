import unittest
from unittest.mock import patch

import numpy as np
from PIL import Image

import local_region as r


class RegionTests(unittest.TestCase):
    def test_region(self):
        maps = np.zeros((4,128,128))
        maps[:,32:64,16:48] = .9
        self.assertEqual(r._summarize(maps), {"source":"experimental",
                         "box":[.125,.25,.375,.5], "framePercent":6.25})
        maps[0] = 0
        self.assertIsNone(r._summarize(maps))

    def test_abstain(self):
        for value in (0., .44, .99, np.nan):
            self.assertIsNone(r._summarize(np.full((4,128,128),value)))

    def test_missing_and_rejected(self):
        image = Image.new("RGB", (128,128))
        with patch.object(r, "_session", side_effect=FileNotFoundError):
            self.assertEqual(r.check_view(image), "uncertain")
            self.assertIsNone(r.locate(image))
        with patch.object(r, "_session") as model:
            model.return_value.run.return_value = [np.array([[10.,0.]])]
            self.assertEqual(r.check_view(image), "rejected")
            self.assertIsNone(r.locate(image))
            self.assertEqual(model.return_value.run.call_count, 2)
