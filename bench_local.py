"""Local-only timing: repeated file opens with the same server and explicit readiness checks."""
import tempfile, os, sys, time, json, subprocess, re, statistics
from urllib.request import Request,urlopen
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

def bench():
    with tempfile.TemporaryDirectory() as temp:
        f=Path(temp)/'plate.png'
        im=Image.new('RGB',(1920,1200),'white')
        d=ImageDraw.Draw(im)
        for i in range(10,1000,15):d.line((i,15,i+350,1120),fill='black',width=2)
        im.save(f)
        p=subprocess.Popen([sys.executable,'app.py','--test'],env={**os.environ,'ZG_DATA':temp},stdout=subprocess.PIPE,text=True)
        try:
            url=p.stdout.readline().strip()
            assert url.startswith('http://127.0.0.1:')
            token=re.search('name="zg" content="([^"]+)"',urlopen(url).read().decode())[1]
            def post(route,data):
                b=data if isinstance(data,bytes) else json.dumps(data).encode()
                return json.load(urlopen(Request(url+route,b,headers={'X-ZG':token}),timeout=100))
            result={}
            with sync_playwright() as pw:
                b=pw.chromium.launch(headless=True,channel='msedge',args=['--enable-unsafe-swiftshader'])
                q=b.new_page(viewport={'width':1440,'height':943})
                def measure():
                    t=time.perf_counter()
                    q.goto(url)
                    q.wait_for_selector('#detail tbody tr')
                    q.wait_for_selector('#busy',state='hidden')
                    assert 'Ø40' in q.inner_text('#source')
                    return round(1000*(time.perf_counter()-t))
                result['browser_ms']=[measure() for _ in range(4)]
                b.close()
            for file in map(Path,['samples/step_shaft_sample.dxf','samples/step_shaft_preview.step','samples/block.igs',f]):
                key=post('upload/'+file.suffix[1:],file.read_bytes())['key']
                timings=[]
                for _ in range(4):
                    start=time.perf_counter()
                    v=post('parse',{'key':key})
                    timings.append(round(1000*(time.perf_counter()-start),1))
                    assert v['kind'] in ('shaft','solid','image')
                result[file.suffix+'_ms']=timings
            print(json.dumps(result),flush=True)
        finally:
            p.terminate();p.wait()
if __name__=='__main__':bench()
