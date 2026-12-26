"""智工 CNC. Local workbench with optional user-confirmed cloud review."""
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import hashlib, json, os, re, secrets, sqlite3, subprocess, sys, tempfile, threading, time, traceback, uuid, webbrowser
from urllib.parse import urlsplit
from collections import OrderedDict
from concurrent.futures import Future
from contextlib import closing
ROOT=Path(__file__).resolve().parent
DATA=Path(os.environ.get('ZG_DATA',str(ROOT/'data'))).resolve()
DATA.mkdir(exist_ok=True,parents=True)
DB=DATA/'work.sqlite3'
EXT={'dxf','step','stp','iges','igs','pdf','jpg','jpeg','png','bmp','webp'}
TOKEN=secrets.token_urlsafe(24)
LIMIT=40*1024**2
LOCK=threading.Semaphore(2)
AI=None

def encode(data):
    return json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode()

def init():
    with closing(sqlite3.connect(DB)) as db,db:
        db.execute("create table if not exists items(id text primary key, kind text, name text, body text, updated integer)")
    return import_file((ROOT/'samples'/'step_shaft_sample.dxf').read_bytes(),'dxf')

def import_file(data,ext):
    if ext not in EXT or not data: raise ValueError('不支持此文件，或文件为空')
    name=hashlib.sha256(data).hexdigest()+'.'+ext
    dest=DATA/name
    if not dest.exists():
        with tempfile.NamedTemporaryFile(dir=DATA,delete=False) as f: f.write(data)
        Path(f.name).replace(dest)
    return name

def file_path(name):
    if not re.fullmatch(r'[a-f0-9]{64}\.[a-z]+',name) or name.split('.')[-1] not in EXT: raise ValueError('图纸编号无效')
    path=DATA/name
    if not path.is_file(): raise ValueError('本地图纸不存在，请重新导入')
    return path

def worker(config):
    import geometry
    path=file_path(config['key'])
    if config.get('step'):
        d=geometry.dxf(path,config.get('layer'))
        if d['kind']!='shaft': raise ValueError('仅可导出已识别的旋转体')
        geometry.export_step(d['profile'],config['out'])
        return
    if config.get('paper') and path.suffix=='.dxf':
        result=geometry.paper_view(path)
    else:
        result=geometry.analyze(path,int(config.get('page',1)),bool(config.get('ocr')),config.get('layer'))
    Path(config['out']).write_bytes(encode(result))

# Only successful previews are reused. No drawing or OCR cache is written to disk.
class PreviewCache:
    def __init__(self,limit=64*1024**2,count=32):
        self.limit,self.count=limit,count
        self.entries=OrderedDict()
        self.running={}
        self.size=0
        self.lock=threading.Lock()

    def get(self,key,load):
        with self.lock:
            if key in self.entries:
                self.entries.move_to_end(key)
                return self.entries[key]
            pending=self.running.get(key)
            owner=pending is None
            if owner:
                pending=self.running[key]=Future()
        if not owner:
            return pending.result()
        try:
            result=load()
            with self.lock:
                if len(result)<=self.limit:
                    self.entries[key]=result
                    self.size+=len(result)
                    while len(self.entries)>self.count or self.size>self.limit:
                        self.size-=len(self.entries.popitem(last=False)[1])
            pending.set_result(result)
            return result
        except Exception as exc:
            pending.set_exception(exc)
            raise
        finally:
            with self.lock:
                self.running.pop(key,None)

PREVIEWS=PreviewCache()

def parse(conf):
    path=file_path(conf['key'])
    if conf.get('step'):
        return parse_worker(conf)
    stat=path.stat()
    layer=conf.get('layer') or None
    if layer is not None and not isinstance(layer,str):raise ValueError('图层无效')
    page=int(conf.get('page',1))
    if page<1:raise ValueError('页码超出范围')
    paper=conf.get('paper') is True and path.suffix=='.dxf'
    key=(path,stat.st_mtime_ns,stat.st_size,page,layer,bool(conf.get('ocr')),paper)
    return PREVIEWS.get(key,lambda:parse_worker(conf))

def parse_worker(conf):
    step=bool(conf.get('step'))
    with LOCK, tempfile.TemporaryDirectory(dir=DATA) as tmp:
        out=Path(tmp)/('model.step' if step else 'view.json')
        job=dict(key=conf['key'],page=conf.get('page',1),layer=conf.get('layer'),ocr=conf.get('ocr'),step=step,paper=conf.get('paper') is True,out=str(out))
        try:
            p=subprocess.run([str(Path(sys.executable).with_name('python.exe')),'-B','-X','utf8',str(ROOT/'app.py'),'--parse'],cwd=ROOT,input=encode(job),
                             stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,timeout=90,creationflags=subprocess.CREATE_NO_WINDOW)
        except subprocess.TimeoutExpired: raise ValueError("解析超时，请裁剪图纸或简化模型后重试")
        if p.returncode or not out.exists():
            err=p.stderr.decode('utf-8','replace')
            msg=err.split("USER_ERROR:")[-1].strip()[:200] if 'USER_ERROR:' in err else '文件解析失败，请检查格式、版本或加密状态'
            (DATA/'last_error.log').write_text(err[-4000:],encoding="utf8")
            raise ValueError(msg)
        return out.read_bytes()

def select_items(db,req):
    # Startup only needs the device and possibly one explicitly requested project.
    kind=req.get('kind')
    if kind and kind not in ('job','note','machine'):raise ValueError('记录类型无效')
    fields='id,kind,name,body,updated'
    if req.get('summary'):
        fields="id,kind,name,json_object('material',json_extract(CAST(body AS TEXT),'$.material')),updated"
    clause,args='',()
    if req.get('boot'):
        clause,args=" where kind='machine' or (kind='job' and id=?)",(req.get('id'),)
    elif req.get('id'):
        clause,args=' where id=?',(req['id'],)
    elif kind:
        clause,args=' where kind=?',(kind,)
    rows=db.execute('select '+fields+' from items'+clause+' order by updated desc',args)
    return [dict(id=i,kind=k,name=n,data=json.loads(b),updated=t) for i,k,n,b,t in rows]

def save_item(db,req,length):
    kind=req['kind']
    title=req['name'].strip()[:150]
    if kind not in ('job','note','machine') or not title:raise ValueError('请填写名称。')
    if length>1024**2:raise ValueError('单条记录不能超过 1 MB。')
    data=req['data']
    if kind=='job':
        file_path(data['key'])
    key='machine' if kind=='machine' else req.get('id') or uuid.uuid4().hex
    if kind!='machine' and not re.fullmatch('[a-f0-9]{32}',key):raise ValueError('无效记录')
    body=encode(data).decode()
    db.execute('begin immediate')
    row=db.execute('select kind,updated from items where id=?',(key,)).fetchone()
    if row and row[0]!=kind:raise ValueError('记录类型不匹配。')
    if 'expected' in req and req['expected']!=(row[1] if row else None):
        raise ValueError('记录已在其他窗口修改或删除。当前修改仍在本窗口，请另存为新项目或重新打开。')
    updated=max(int(time.time()*1000),row[1]+1 if row else 0)
    db.execute("insert or replace into items values(?,?,?,?,?)",(key,kind,title,body,updated))
    db.commit()
    return dict(id=key,updated=updated)

def remove_item(db,req):
    if 'expected' in req:
        c=db.execute("delete from items where id=? and kind!='machine' and updated=?",(req['id'],req['expected']))
        if not c.rowcount:raise ValueError('记录已变化，重新打开列表后再操作。')
    else:
        db.execute("delete from items where id=? and kind!='machine'",(req['id'],))
    db.commit()
    return {}

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def send(self,data,typ="application/json",status=200):
        if not isinstance(data,bytes): data=encode(data)
        self.send_response(status)
        self.send_header('Content-Type',typ)
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Cache-Control','no-store' if typ in ('application/json','text/html; charset=utf-8','text/javascript','text/css') else 'private,max-age=600')
        # Emscripten's generated embind invokers require eval, only inside the disposable converter worker.
        policy = "default-src 'self'; script-src 'self' 'unsafe-eval'" if self.path=='/dwg-worker.js' else "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"
        self.send_header('Content-Security-Policy',policy)
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)
    def valid(self):
        return self.headers.get('Host')==self.server.host
    def do_GET(self):
        if not self.valid(): return self.send({},status=403)
        name=urlsplit(self.path).path[1:] or 'index.html'
        if not re.fullmatch(r'[\w.-]+',name):return self.send({},status=404)
        f=ROOT/'static'/name
        if not f.is_file():return self.send({},status=404)
        data=f.read_bytes()
        if name=='index.html': data=data.replace(b'__ZG_TOKEN__',TOKEN.encode())
        self.send(data,{'.html':'text/html; charset=utf-8','.js':'text/javascript','.wasm':'application/wasm','.css':'text/css','.svg':'image/svg+xml'}.get(f.suffix,'text/plain'))
    def do_POST(self):
        if not self.valid() or self.headers.get("X-ZG")!=TOKEN or self.headers.get("Origin","http://"+self.server.host)!="http://"+self.server.host:
            return self.send({},status=403)
        self.server.last=time.time()
        try:
            n=int(self.headers.get('Content-Length',0))
            if not 0<=n<=LIMIT:raise ValueError("单个文件最大 40 MB")
            data=self.rfile.read(n)
            if self.path.startswith('/upload/'):
                key=import_file(data,self.path.split('/')[-1])
                return self.send({'key':key})
            req=json.loads(data or b"{}")
            if self.path.startswith('/ai/'):
                try:result=AI.request(self.path[4:],req)
                except ValueError:raise
                except Exception:raise ValueError('AI 接口请求未完成，请核对设置或稍后重试。') from None
                return self.send(result)
            if self.path=='/parse':
                return self.send(parse(req),'application/step' if req.get('step') else 'application/json')
            if self.path=='/ping':return self.send({})
            if self.path=='/sample':
                key=import_file((ROOT/'samples'/'step_shaft_sample.dxf').read_bytes(),'dxf')
                return self.send(dict(key=key))
            if self.path=='/download':
                return self.send(file_path(req['key']).read_bytes(),'application/octet-stream')
            with closing(sqlite3.connect(DB)) as db:
                if self.path=='/list':return self.send(select_items(db,req))
                if self.path=='/save':return self.send(save_item(db,req,n))
                if self.path=='/delete':return self.send(remove_item(db,req))
            return self.send({},status=404)
        except (ConnectionResetError,ConnectionAbortedError,BrokenPipeError): pass
        except Exception as error:
            self.send(dict(error=str(error)[:250]),status=400)

def main():
    global AI
    import cloud_ai
    sample_key=init()
    AI=cloud_ai.Cloud(DATA)
    http=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    http.host="127.0.0.1:"+str(http.server_port)
    http.last=time.time()
    http.timeout=3
    url='http://'+http.host+'/'
    native='--desktop' in sys.argv
    if native or '--test' in sys.argv: print(url,flush=True)
    if native or '--test' not in sys.argv:
        # Parse the bundled sample while the desktop window is launching.
        def prepare_sample():
            try:parse({'key':sample_key})
            except Exception:pass  # normal request retries and reports the error
        threading.Thread(target=prepare_sample,daemon=True).start()
        if native:
            # The WinForms host owns the pipe. Even an abnormal window exit
            # closes it, so an idle desktop never leaves a listener behind.
            def monitor_host():
                try: sys.stdin.buffer.read(1)
                finally: http.shutdown()
            threading.Thread(target=monitor_host,daemon=True).start()
            try: http.serve_forever(poll_interval=0.2)
            finally: http.server_close()
            return
        edge=Path(os.getenv('ProgramFiles(x86)',''))/'Microsoft/Edge/Application/msedge.exe'
        if edge.is_file():
            subprocess.Popen([str(edge),'--app='+url,'--window-size=1450,940','--no-first-run'],creationflags=subprocess.CREATE_NO_WINDOW)
        else: webbrowser.open(url)
    while time.time()-http.last<1800: http.handle_request()
    http.server_close()

if __name__=='__main__':
    if '--parse' in sys.argv:
        import ctypes
        ctypes.windll.kernel32.SetErrorMode(3)
        try: worker(json.loads(sys.stdin.buffer.read()))
        except ValueError as err:
            sys.stderr.buffer.write(('USER_ERROR:'+str(err)).encode())
            sys.exit(1)
    else:
        try:main()
        except Exception:
            (DATA/'startup_error.log').write_text(traceback.format_exc(),encoding="utf8")
            raise
