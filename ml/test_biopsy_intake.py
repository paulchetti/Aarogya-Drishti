import unittest, tempfile, csv, hashlib
from pathlib import Path
from PIL import Image
from biopsy_intake import audit, PHOTOS, PATHOLOGY

class Intake(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        self.photos=[]
        self.pathology=[]
        for i,role in enumerate(['development','external']):
            keys=[f'{i*5+j:032x}' for j in range(4)]
            name=f'{i+4:032x}.jpg'
            path=self.root/name
            Image.new('RGB',(40,40),('blue','red')[i]).save(path)
            self.photos.append(keys+[name,hashlib.sha256(path.read_bytes()).hexdigest(),
                                     role,'clinical_photo','yes',role,'yes'])
            self.pathology.append(keys+['oscc','yes','yes'])

    def check(self):
        for name,fields,data in [('photos',PHOTOS,self.photos),('pathology',PATHOLOGY,self.pathology)]:
            with (self.root/(name+'.csv')).open('w',newline='') as f:
                csv.writer(f).writerows([fields.split(),*data])
        return audit(self.root)

    def test_review(self):
        result=self.check()
        self.assertEqual(result['status'],'manual_review_required')
        self.assertFalse(result['evaluationApproved'])
        self.assertIn('external_benign',result['missingCells'])
        self.assertEqual(result['patientCounts']['external_oscc'],1)

    def test_extra_file(self):
        (self.root/'unlisted.jpg').touch()
        with self.assertRaisesRegex(ValueError,'unlisted'): self.check()

    def test_mirror(self):
        image=Image.new('RGB',(32,32),'black')
        image.paste('white',(0,0,16,32))
        for row in self.photos:
            path=self.root/row[4]
            image.save(path,quality=100)
            row[5]=hashlib.sha256(path.read_bytes()).hexdigest()
            image=image.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        with self.assertRaisesRegex(ValueError,'duplicate'): self.check()

    def test_rejections(self):
        for table,col,value in [(self.pathology,6,'no'),(self.pathology,4,'unknown'),
                                (self.photos,3,'f'*32),(self.photos,9,'external'),
                                (self.photos,5,'a'*64),(self.photos,7,'slide'),
                                (self.photos,10,'no'),(self.photos,4,'../x.jpg')]:
            old=table[0][col]
            table[0][col]=value
            with self.assertRaises(ValueError): self.check()
            table[0][col]=old

    def test_cross_role(self):
        for col in (0,1):
            for table in (self.photos,self.pathology): table[1][col]=table[0][col]
            with self.assertRaisesRegex(ValueError,'crosses roles'): self.check()
            for table in (self.photos,self.pathology): table[1][col]=f'{5+col:032x}'

    def test_duplicate(self):
        self.photos[1][4:6]=self.photos[0][4:6]
        with self.assertRaisesRegex(ValueError,'duplicate'): self.check()
