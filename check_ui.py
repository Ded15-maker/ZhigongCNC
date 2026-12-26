"""Focused offline integration check. Uses a temporary database."""
import re, os, sys, subprocess, tempfile, pathlib, json
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont
def run():
    base=pathlib.Path(__file__).resolve().parent
    os.chdir(base)
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
        appdir=pathlib.Path(os.environ['ZG_INSTALLED']) if 'ZG_INSTALLED' in os.environ else None
        runtime=[str(appdir/'runtime/python.exe'),'-B','-X','utf8',str(appdir/'engine/app.py')] if appdir else [sys.executable,'app.py']
        p=subprocess.Popen(runtime+['--test'],cwd=appdir or base,env={**os.environ,'ZG_DATA':folder},stdout=subprocess.PIPE,text=True)
        try:
            url=p.stdout.readline().strip()
            browser=pw.chromium.launch(channel='msedge',headless=True,args=['--enable-unsafe-swiftshader'])
            page=browser.new_page(viewport={"width":1440,"height":943},color_scheme='light')
            page.set_default_timeout(30000)
            page.on('pageerror',lambda e:print('js',ascii(str(e)),flush=True))
            page.on('console',lambda ev:print('console',ascii(ev.text)[:350],flush=True) if ev.type=='error' else None)
            page.on('dialog',lambda d:d.accept())
            page.goto(url)
            def ready():
                page.wait_for_selector('#busy',state='hidden',timeout=100000)
                if page.locator('#modal').is_visible(): raise RuntimeError(ascii(page.locator('#modal').inner_text()))
            def shot(name):
                page.wait_for_timeout(450)
                page.screenshot(path=str(base/('qa-'+name+'.png')),full_page=True)
            def sample_ready(tab):
                tab.locator('#source').filter(has_text='Ø40').wait_for(timeout=90000)
                tab.wait_for_selector('#busy',state='hidden',timeout=90000)
            sample_ready(page)
            ready()
            shot('home')
            print(ascii(page.locator('body').inner_text())[:600],flush=True)
            assert 'Ø40' in page.locator('#source').inner_text()
            if '--quick' in sys.argv:return
            panel=page.locator('#projectPanel')
            divider=page.locator('#projectDivider')
            switch=page.locator('#openProjects')
            def panel_width():
                return panel.bounding_box()['width']
            initial=panel_width()
            def resize(target):
                pos=divider.bounding_box()
                y=pos['y']+pos['height']/2
                page.mouse.move(pos['x']+pos['width']/2,y)
                page.mouse.down()
                page.mouse.move(target,y,steps=5)
                page.mouse.up()
            resize(326)
            chosen=panel_width()
            assert abs(chosen-326)<2
            x=switch.bounding_box()['x']
            switch.click()
            assert panel.is_hidden() and switch.get_attribute('aria-expanded')=='false'
            assert switch.bounding_box()['x']==x and page.locator('.viewport').bounding_box()['x']<50
            switch.click()
            assert panel_width()==chosen
            page.set_viewport_size({'width':760,'height':800})
            def wait_width(matches):
                for _ in range(100):
                    if matches(panel_width()):return
                    page.wait_for_timeout(40)
                raise AssertionError(f"Unexpected sidebar width {panel_width()}")
            wait_width(lambda width: width<=220)
            page.set_viewport_size({'width':1440,'height':943})
            wait_width(lambda width: width==chosen)
            switch.click()
            page.reload();sample_ready(page);ready()
            assert panel.is_visible() and panel_width()==chosen
            divider.press('ArrowLeft')
            assert panel_width()==chosen-8
            resize(35)
            assert panel_width()==176
            resize(850)
            assert panel_width()==420
            divider.dblclick()
            assert abs(panel_width()-initial)<1
            print('PASS default open, drag, collapse, restore width, resize limits, keyboard and reset',flush=True)
            page.emulate_media(color_scheme='dark',reduced_motion='reduce')
            page.wait_for_selector('html[data-theme=dark]')
            assert page.get_attribute('#appearance','aria-pressed')=='true'
            page.click('#appearance')
            assert page.get_attribute('html','data-theme')=='light'
            page.click('#labels')
            assert page.get_attribute('#labels','aria-pressed')=='false'
            page.click('#labels')
            assert page.get_attribute('#labels','aria-pressed')=='true'
            page.emulate_media(color_scheme='light',reduced_motion='no-preference')
            page.click('#detailtabsdraft');assert page.locator('#detail tbody tr').count()==7
            page.click('#modesreplay');page.click('#play');page.locator('#percent').filter(has_not_text=re.compile('^0%$')).wait_for()
            assert page.locator('#percent').inner_text()!='0%'
            page.click('#modesoriginal');page.wait_for_selector('#sheetImage')
            assert page.get_attribute('#sheetImage','src').startswith('data:image/svg+xml;')
            page.click('#sheetPlus');assert page.inner_text('#sheetFit')=='125%'
            page.click('#sheetFit');assert page.inner_text('#sheetFit')=='100%'
            page.click('#compare')
            assert page.is_visible('#stage') and page.is_visible('#paper')
            for width in (1440,1280,1024,851,375,320):
                page.set_viewport_size({'width':width,'height':943})
                assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'),width
                assert page.eval_on_selector('#modes', '''el => el.scrollHeight === el.clientHeight &&
                    el.scrollWidth === el.clientWidth && el.parentElement.scrollWidth === el.parentElement.clientWidth'''), width
                if width >= 760:
                    page.wait_for_selector('#projectPanel')
                    rail=page.locator('#projectPanel').bounding_box()
                    assert abs(rail['width']-max(184,min(252,width*.16)))<1
                    assert page.is_hidden('#projectShade') and page.is_visible('#openProjects')
                    assert page.get_attribute('#openProjects','aria-expanded')=='true'
                if width == 1024:
                    assert page.locator('#stage').bounding_box()['y'] > page.locator('#paper').bounding_box()['y']
                if width >= 851:
                    assert page.eval_on_selector('#modesreplay', '''el => {
                        const tab = el.getBoundingClientRect(), next = document.querySelector('#compare').getBoundingClientRect()
                        return next.left >= tab.right && next.left - tab.right < 40 &&
                            Math.abs(tab.top + tab.height / 2 - next.top - next.height / 2) < 1
                    }'''), width
            page.set_viewport_size({'width':1440,'height':943})
            page.click('#compare')
            page.click('#modesflat')
            page.fill('#ask','材料改成45号钢');page.press('#ask','Enter')
            assert page.input_value('#material')=='45号钢'
            page.fill('#stockSize','Φ35 × 70')
            assert '小于' in page.inner_text('#warning')
            assert '粗车' not in page.inner_text('#sequence')
            assert page.locator('#materials option').count()==96
            page.click('#browseMat');page.click('#cat4')
            assert '316L' in page.inner_text('#matResults')
            page.fill('#matQuery','40cr')
            page.click('#matResults button')
            assert page.input_value('#material')=='40Cr' and '热处理' in page.inner_text('#sequence')
            page.select_option('#stock','圆管')
            assert page.input_value('#stockSize')=='' and '内径' in page.inner_text('#specLabel')
            page.fill('#stockSize','50 × 60 × 95')
            assert '内径必须小于' in page.inner_text('#warning')
            page.fill('#ask','毛坯改成圆管 Φ60 × Φ16 × 90');page.press('#ask','Enter')
            assert '外径差 +20' in page.inner_text('#stockInfo')
            assert '空心料复核' in page.inner_text('#sequence')
            page.select_option('#stock','圆棒')
            assert page.input_value('#stockSize')=='Φ35 × 70'
            page.fill('#stockSize','Φ50 × 90')
            assert '长度差 +15' in page.inner_text('#stockInfo') and 'Ø32 × 30' in page.inner_text('#sequence')
            page.click('#editplan');page.click('#addRow')
            page.locator('.procLine textarea').last.fill('复测端面')
            page.locator('.procLine [title="上移"]').last.click()
            assert page.locator('.procLine textarea').nth(-2).input_value()=='复测端面'
            page.locator('.procLine [title="删除"]').last.click()
            page.click('#switchEdit');assert page.input_value('#ed').endswith('复测端面')
            page.click('#apply');page.fill('#material','45号钢')
            assert '已保留' in page.inner_text('#planChange')
            assert '复测端面' in page.inner_text('#sequence')
            page.click('#save');page.click('#done')
            page.wait_for_selector('dialog',state='hidden')
            page.click('#library');page.click('#newNote');page.click('#noteSave');page.wait_for_selector('#use0');page.click('#close')
            page.wait_for_selector('#open0')
            assert page.locator('#history').count()==0 and not page.is_visible('#modal')
            assert page.is_visible('#projectPanel') and page.is_hidden('#collapseProjects')
            assert page.locator('#projectPanel').bounding_box()['width'] <= page.locator('.viewport').bounding_box()['x']
            page.fill('#projectQuery','none_of_my_projects')
            assert page.is_hidden('#open0') and '没有匹配' in page.inner_text('#projectNotice')
            page.fill('#projectQuery','45号钢')
            switch.click();switch.click()
            assert page.input_value('#projectQuery')=='45号钢'
            page.click('#open0');ready()
            assert page.is_visible('#projectPanel') and page.get_attribute('#open0','aria-current')=='true'
            page.click('#library');page.wait_for_selector('#use0')
            assert page.is_visible('#open0') and page.is_visible('#noteOpen0')
            page.keyboard.press('Escape');page.wait_for_selector('#modal',state='hidden')
            assert page.is_visible('#projectPanel')
            page.keyboard.press('Escape')
            assert page.is_visible('#projectPanel')
            page.click('#home')
            assert page.is_visible('#projectPanel')
            page.set_viewport_size({'width':390,'height':844})
            page.click('#openProjects');page.wait_for_selector('#open0')
            assert page.is_visible('#projectShade') and page.locator('.workspace').evaluate('e=>e.inert')
            page.mouse.click(365,430)
            assert page.is_hidden('#projectPanel')
            page.click('#openProjects');page.click('#open0');ready()
            assert page.is_hidden('#projectPanel') and not page.locator('.workspace').evaluate('e=>e.inert')
            page.set_viewport_size({'width':1440,'height':943})
            page.wait_for_selector('#projectPanel')
            page.fill('#projectQuery','')
            print('PASS persistent sidebar, search, note dialog, Escape, overlay and restore')
            assert page.input_value('#material')=='45号钢'
            assert '复测端面' in page.inner_text('#sequence') and page.is_visible('#planChange')
            page.click('#export')
            with page.expect_download() as d:page.click('#json')
            review=json.loads(d.value.path().read_text('utf8'))
            assert review['工艺草稿'][-1]=='复测端面' and review['工序来源']=='手动编辑'
            page.click('#editplan');page.click('#auto');page.click('#apply')
            assert page.inner_text('#planSource')=='自动建议' and '复测端面' not in page.inner_text('#sequence')
            assert '45号钢' in page.inner_text('#sequence')
            print('catalog, stock checks, process editing, save+restore and export ok',flush=True)
            page.click('#export')
            with page.expect_download() as f:page.click('#report')
            assert '不可上机' in f.value.path().read_text('utf-8')
            page.click('#export')
            with page.expect_download(timeout=30000) as f:page.click('#step')
            filename=pathlib.Path(folder)/'shaft.step'
            f.value.save_as(filename);ready()
            def upload(path):
                page.set_input_files('#upload',str(path))
                page.wait_for_timeout(250);ready()
                print(ascii(str(path)),ascii(page.inner_text('#source')),flush=True)
            upload(filename)
            assert '75' in page.inner_text('#source')
            upload('samples/block.igs')
            assert '25 × 35 × 15' in page.inner_text('#source')
            page.select_option('#stock','板材');page.fill('#stockSize','24 × 36 × 20')
            assert '偏小' in page.inner_text('#stockInfo')
            page.fill('#stockSize','30 × 36 × 20');assert '尺寸差 +5 / +1 / +5' in page.inner_text('#stockInfo')
            pic=Image.new('RGB',(720,480),'white')
            try:font=ImageFont.truetype('arial.ttf',60)
            except OSError:font=ImageFont.load_default(size=60)
            ImageDraw.Draw(pic).text((100,190),'TEST 12345',font=font,fill='black')
            img=pathlib.Path(folder)/'demo.png';pic.save(img);pic.save(img.with_suffix('.pdf'),save_all=True,append_images=[pic])
            page.set_input_files('#paperFile',str(img.with_suffix('.pdf')))
            page.wait_for_selector('#sheetImage')
            page.click('#sheetNext')
            page.locator('#sheetCount').filter(has_text='2 / 2').wait_for()
            assert 'block.igs' in page.inner_text('#source') and page.is_visible('#stage')
            page.click('#save');page.click('#done');page.wait_for_selector('#modal',state='hidden')
            page.click('#open0');ready();page.wait_for_selector('#sheetImage')
            assert 'demo.pdf' in page.inner_text('#sheetName')
            assert page.is_visible('#projectPanel')
            page.click('#attachPaper');page.click('#removePaper')
            assert not page.is_visible('#paper')
            upload(img.with_suffix('.pdf'));page.wait_for_selector('#sheetImage');page.click('#next');ready()
            assert '2 / 2' in page.inner_text('#source')
            assert '第 2 页' in page.inner_text('#sequence')
            page.click('#sheetPrev');ready()
            assert '1 / 2' in page.inner_text('#source')
            upload(img);page.wait_for_selector('#sheetImage')
            assert page.is_visible('#modesoriginal') and not page.is_visible('#stage')
            page.click('#ocr');ready()
            assert '12345' in page.locator('#detail textarea').input_value()
            print('ocr ok',flush=True)
            upload('samples/step_shaft_sample.dxf')
            if (base/'vendor/test_line.dwg').exists():
                upload('vendor/test_line.dwg')
                page.click('#modesoriginal');page.wait_for_selector('#sheetImage')
            # Two windows editing the same saved project: reject a stale update and retain the local draft.
            page.click('#open0');ready()
            other=browser.new_page(viewport={"width":1280,"height":850})
            other.on('dialog',lambda d:d.accept())
            other.goto(url);sample_ready(other)
            other.click('#open0');other.wait_for_selector('#busy',state='hidden')
            page.fill('#material','40Cr');page.click('#save');page.click('#done');ready()
            other.fill('#material','Q355B');other.click('#save');other.click('#done')
            other.locator('#mb').filter(has_text='其他窗口').wait_for(timeout=4000)
            other.click('#ack')
            assert other.input_value('#material')=='Q355B'
            other.click('#save');other.fill('#newname','保留我的版本');other.click('#copy')
            other.wait_for_selector('#busy',state='hidden')
            page.click('#refreshProjects')
            page.locator('#open0').filter(has_text='保留我的版本').wait_for()
            page.click('#open1');ready()
            assert page.input_value('#material')=='40Cr'
            page.click('#open0');ready()
            assert page.input_value('#material')=='Q355B'
            other.close()
            page.hover('#open0');page.click('#del0');ready()
            assert page.inner_text('#badge')=='未保存' and page.input_value('#material')=='Q355B'
            assert '保留我的版本' not in page.inner_text('#projectList')
            page.click('#demo');ready()
            assert 'Ø40' in page.inner_text('#source') and page.is_visible('#projectPanel')
            print('PASS concurrent project editing + save as')
            print('all passed')
        finally:
            if 'page' in locals() and not page.is_closed():
                if sys.exc_info()[0]:shot('error')
                browser.close()
            p.terminate();p.wait()
if __name__=='__main__':run()
