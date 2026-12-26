"""Stage a clean, offline x64 build from an explicit list. No project data."""
from pathlib import Path
import sys, os, zipfile, shutil, struct
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
os.chdir(root)
cache=root/'build-native'
dest=cache/'app'
runtime=dest/'runtime'
work=dest/'engine'
licenses=dest/'Notices'
site=Path(sys.prefix)/'Lib/site-packages'
def cp(src,target):
    target.parent.mkdir(exist_ok=True,parents=True)
    shutil.copyfile(src,target)
def files():
    for name in ('app.py','geometry.py','cloud_ai.py','cloud_providers.py'):
        cp(root/name,work/name)
    for name in ('updates.js appearance.js cloud.css cloud.js dwg-worker.js icon.svg index.html libredwg-web.js libredwg-web.wasm lucide.js lucide-LICENSE.txt paper.js process.js projects.css projects.js studio.css THREE-LICENSE.txt three.module.js ui.css ui.js view.js wasm-loader.js').split():
        cp(root/'static'/name,work/'static'/name)
    cp(root/'samples/step_shaft_sample.dxf',work/'samples/step_shaft_sample.dxf')
    for pkg in ['turning','dxf2gcode']:
        base=Path('vendor')/pkg
        for f in [*base.rglob('*.py'),base/'LICENSE']:
            cp(f,work/f)
    for name in ['requirements.txt','THIRD_PARTY.md','LICENSE']:
        cp(root/name,licenses/name)
    for name in ['Launcher.cs','Updates.cs','fetch_build.py','setup.iss','stage.py','app.manifest','compile.ps1']:
        path=Path('desktop')/name
        if path.is_file(): cp(path,licenses/'desktop'/name)
    cp('desktop/Readme.txt',dest/'使用说明.txt')
    cp('desktop/Notices.txt',licenses/'Notices.txt')

def deps():
    if dest.exists():
        raise SystemExit('Use an empty build-native/app folder for a fresh stage, or --update for first-party changes.')
    runtime.mkdir(parents=True)
    with zipfile.ZipFile(cache/'python312.zip') as py: py.extractall(runtime)
    (runtime/'python312._pth').write_text('python312.zip\n.\npackages\n../engine\n',encoding='ascii')
    with zipfile.ZipFile(cache/'wv2.zip') as sdk:
        for file in ['lib/net462/Microsoft.Web.WebView2.Core.dll','lib/net462/Microsoft.Web.WebView2.WinForms.dll','runtimes/win-x64/native/WebView2Loader.dll','LICENSE.txt','NOTICE.txt']:
            target=(licenses/'WebView2' if file.endswith('txt') else dest)/Path(file).name
            target.parent.mkdir(exist_ok=True,parents=True)
            target.write_bytes(sdk.read(file))
    modules=('_yaml cadquery_ocp_novtk.libs cadquery_ocp_proxy colorama cv2 ezdxf flatbuffers fontTools google liblathe liblathe.libs numpy numpy.libs OCP onnxruntime packaging PIL pyclipper pyparsing pypdfium2 pypdfium2_cfg pypdfium2_raw rapidocr_onnxruntime shapely shapely.libs tqdm yaml six.py typing_extensions.py').split()
    for name in modules:
        base=site/name
        for f in (base.rglob('*') if base.is_dir() else [base]):
            if f.is_dir():continue
            parts=f.relative_to(site).parts
            if set(parts)&{'__pycache__','tests','test','benchmarks','__tests__'}:continue
            if f.suffix in ('.pyc','.pdb','.pyi') or f.name.startswith('opencv_videoio_ffmpeg'):continue
            cp(f,runtime/'packages'/f.relative_to(site))
    for dist in site.glob('*.dist-info'):
        if dist.name.split('-')[0] in ('pip','playwright','greenlet','pypdf'):continue
        for f in dist.rglob('*'):
            if f.is_file() and f.name not in ('RECORD','INSTALLER','direct_url.json','REQUESTED'):
                cp(f,runtime/'packages'/f.relative_to(site))
    for file in ('Apache-2.0.txt','OCCT_LGPL_EXCEPTION.txt','liblathe-0.6.1.tar.gz','jsmn-src.zip'):
        cp(cache/file,licenses/file)
    with zipfile.ZipFile(cache/'dwg-web-src.zip') as src, zipfile.ZipFile(licenses/'libredwg-web-0.10.0-source.zip','w',compression=zipfile.ZIP_DEFLATED) as out:
        for f in src.namelist():
            if f.endswith('/') or f.split('/')[1] in ('examples','test','doc','.github') or f.endswith('.wasm'):continue
            out.writestr(f,src.read(f))
    with sync_playwright() as p:
        browser=p.chromium.launch(channel='msedge',headless=True)
        page=browser.new_page()
        page.goto((root/'static/icon.svg').as_uri())
        sizes=[16,24,32,48,64,128,256]
        icons=[]
        for n in sizes:
            page.set_viewport_size(dict(width=n,height=n))
            page.evaluate("n=>{let s=document.documentElement;s.setAttribute('width',n);s.setAttribute('height',n)}",n)
            icons.append(page.screenshot(omit_background=True))
        browser.close()
        offset=6+16*len(icons)
        index=struct.pack('<HHH',0,1,len(icons))
        for n,blob in zip(sizes,icons):
            index+=struct.pack('<BBBBHHII',n%256,n%256,0,0,1,32,len(blob),offset)
            offset+=len(blob)
        (cache/'cnc.ico').write_bytes(index+b''.join(icons))
if __name__=='__main__':
    if '--update' not in sys.argv:deps()
    files()
    assert not any(p.suffix.lower() in {'.dpapi','.sqlite3','.db','.log'} or 'data' in p.relative_to(dest).parts[:1] for p in dest.rglob('*'))
    print('Staged',sum(f.stat().st_size for f in dest.rglob('*') if f.is_file())//1048576,'MiB')
