"""Small reproducible regressions. Only temporary drawings and storage are used."""
import io, json, sqlite3, tempfile, threading, time, unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
import base64
from PIL import Image
import ezdxf
import app, geometry, cloud_ai

class Regressions(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.dir=Path(temp.name)
        self.enterContext(patch.multiple(app,DATA=self.dir,DB=self.dir/'work.sqlite3',PREVIEWS=app.PreviewCache()))
        self.key=app.init()

    def test_cache_limits_and_failures(self):
        cache=app.PreviewCache(limit=6,count=2)
        self.assertEqual(cache.get(1,lambda:b'abc'),b'abc')
        cache.get(2,lambda:b'def')
        cache.get(1,lambda:b'wrong')
        cache.get(3,lambda:b'xyz')
        self.assertEqual(list(cache.entries),[1,3])
        self.assertEqual(cache.size,6)
        cache.get(4,lambda:b'oversize')
        self.assertNotIn(4,cache.entries)
        with self.assertRaises(ZeroDivisionError):cache.get(5,lambda:1/0)
        self.assertEqual(cache.get(5,lambda:b'ok'),b'ok')
        self.assertFalse(cache.running)

    def test_simultaneous_loads(self):
        calls=[]
        def load(req):
            calls.append(req)
            time.sleep(.04)
            return b'view'
        with patch.object(app,'parse_worker',load),ThreadPoolExecutor(max_workers=8) as pool:
            values=list(pool.map(app.parse,[{'key':self.key}]*8))
        self.assertEqual([b'view']*8,values)
        self.assertEqual(len(calls),1)

    def test_cache_partition(self):
        def parse(**params):return app.parse(dict(key=self.key,**params))
        with patch.object(app,'parse_worker',return_value=b'view') as p:
            parse();parse();parse(layer='PROFILE');parse(paper=True);parse(ocr=True);parse(page=2)
            self.assertEqual(p.call_count,5)
            parse(step=True);parse(step=True)
            self.assertEqual(p.call_count,7)
            app.file_path(self.key).write_bytes(b'temporary file changed')
            parse()
            self.assertEqual(p.call_count,8)
            app.file_path(self.key).unlink()
            with self.assertRaises(ValueError):parse()

    def test_stale_writer_and_delete(self):
        db=sqlite3.connect(app.DB)
        self.addCleanup(db.close)
        payload=dict(name='first',kind='job',data=dict(key=self.key,material='40Cr',plan=['one']))
        first=app.save_item(db,payload,100)
        payload.update(id=first['id'],expected=first['updated'],name='new')
        second=app.save_item(db,payload,100)
        self.assertGreater(second['updated'],first['updated'])
        with self.assertRaises(ValueError):app.save_item(db,payload,100)
        db.rollback()
        with self.assertRaises(ValueError):app.remove_item(db,payload)
        db.rollback()
        self.assertFalse(app.select_items(db,dict(boot=True)))
        row,=app.select_items(db,dict(summary=True,kind='job'))
        self.assertEqual(row['data'],{'material':'40Cr'})
        row,=app.select_items(db,dict(boot=True,id=row['id']))
        self.assertEqual(row['data']['plan'],['one'])
        app.remove_item(db,dict(id=row['id'],expected=second['updated']))
        with self.assertRaises(ValueError):app.save_item(db,dict(payload,expected=second['updated']),100)

    def test_settings_refresh(self):
        old=cloud_ai.Cloud(self.dir)
        fresh=cloud_ai.Cloud(self.dir)
        previous=old.version
        roles={role:cloud_ai.route('openai') for role in cloud_ai.ROLES}
        fresh.update(dict(routes=roles,version=fresh.version))
        with self.assertRaises(ValueError): old.update(dict(routes=old.routes,version=previous))
        self.assertEqual(old.status()['routes'],roles)
        fresh.update(dict(routes=roles,version=fresh.version))
        with self.assertRaisesRegex(ValueError,'配置已变化'):
            old.request('read',dict(version=old.version))

    def test_single_segment(self):
        for kind in ('line','polyline'):
            doc=ezdxf.new('R2010',units=4)
            m=doc.modelspace()
            if kind=='line':m.add_line((0,8),(22,8),dxfattribs={'layer':'PROFILE'})
            else:m.add_lwpolyline([(22,8),(0,8)],dxfattribs={'layer':'PROFILE'})
            path=self.dir/(kind+'.dxf')
            doc.saveas(path)
            result=geometry.dxf(path)
            self.assertEqual(result['diameter'],16)
            self.assertEqual(result['axial'],22)
            self.assertEqual(len(result['steps']),1)
            self.assertEqual(result['steps'][0]['d1'],16)
        with self.assertRaises(ValueError):geometry.turning([[0,0],[30,0]])

    def test_image_metadata(self):
        path=self.dir/'brief.jpg'
        meta=Image.Exif()
        meta[270]='private remark'
        Image.new('RGB',(240,120),'white').save(path,exif=meta)
        result=geometry.raster(path,1,False)
        raw=base64.b64decode(result['image'].split(',')[1])
        self.assertFalse(result['reduced'])
        self.assertNotIn(b'private remark',raw)
        with Image.open(io.BytesIO(raw)) as decoded:
            self.assertFalse(decoded.getexif())
            self.assertEqual(decoded.size,(240,120))

if __name__=='__main__':unittest.main(verbosity=2)
