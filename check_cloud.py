"""Isolated browser checks. Replaces the HTTPS transport, never talks to a provider."""
import sys, os, subprocess, tempfile, json, pathlib, time
from playwright.sync_api import sync_playwright
from PIL import Image

def server():
    import app, cloud_providers
    from cloud_ai import PROMPTS
    class TestConnection:
        def __init__(self,host,**kw):
            self.srv = {'dashscope.aliyuncs.com':'bailian','api.openai.com':'openai','api.deepseek.com':'deepseek',
                        'generativelanguage.googleapis.com':'gemini'}[host]
        def request(self,method,path,body,headers):
            srv=self.srv
            assert method=='POST'
            cred='simulated_key_for_'+srv
            data=json.loads(body)
            if srv=='gemini':
                assert headers['x-goog-api-key']==cred and path.endswith(':generateContent')
                system=data.get('systemInstruction',{'parts':[{'text':''}]})['parts'][0]['text']
                msg=data['contents'][0]['parts']
            else:
                assert headers['Authorization']=='Bearer '+cred
                if srv=='deepseek':
                    assert path=='/chat/completions'
                    if len(data['messages'])>1:
                        assert data['response_format']=={'type':'json_object'}
                    else:
                        assert data['thinking']=={'type':'disabled'}
                else:assert path.endswith('/v1/chat/completions')
                system=data['messages'][0]['content'] if len(data['messages'])>1 else ''
                msg=data['messages'][-1]['content']
            self.role=next((k for k,v in PROMPTS.items() if v==system),'test')
            with (app.DATA/'requests.log').open('a',encoding='utf-8') as f:
                f.write(json.dumps([srv,self.role,msg,path,data.get('model')])+'\n')
        def getresponse(self):
            self.status=429 if (app.DATA/'simulate429').exists() and self.role=='review' else 200
            return self
        def read(self,n):
            answer={'summary':'模拟文字，非加工结果 <script>throw 1</script>','checks':['检查直径']}
            answer.update({'read':{'features':['样件尺寸']},'write':{'plan':['核对轮廓'],'code':'G01 X20 Z0\nG01 X20 Z-10'},
                           'review':{'issues':['待核对坐标']},'test':{}}[self.role])
            raw=json.dumps(answer,ensure_ascii=False)
            if self.srv=='gemini':
                obj={'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':raw}]}}]}
            else:
                obj={'choices':[{'finish_reason':'stop','message':{'content':raw}}]}
            return json.dumps(obj).encode()
        def close(self):pass
    cloud_providers.http.client.HTTPSConnection=TestConnection
    app.main()

def check():
    import cloud_ai
    with tempfile.TemporaryDirectory() as folder, sync_playwright() as pw:
        root=pathlib.Path(folder)
        def sent():
            log=root/'requests.log'
            return [json.loads(l) for l in log.read_text('utf8').splitlines()] if log.exists() else []
        p=subprocess.Popen([sys.executable,__file__,'--mock','--test'],env={**os.environ,'ZG_DATA':folder},stdout=subprocess.PIPE,text=True)
        browser=None
        try:
            url=p.stdout.readline().strip()
            browser=pw.chromium.launch(channel='msedge',headless=True,args=['--enable-unsafe-swiftshader'])
            q=browser.new_page(viewport={'width':1320,'height':890})
            q.set_default_timeout(10000)
            q.on("pageerror", lambda e: print(ascii(e.message)))
            q.on('dialog',lambda d:d.accept())
            q.goto(url)
            q.wait_for_selector('#busy',state='hidden')
            assert not q.locator('aside .cloudPanel').count() and not q.is_visible('#aiDraft')
            q.click('#cloudConfig')
            q.wait_for_selector('.aiAssignment')
            assert q.locator('.aiAssignment').count()==3 and q.is_hidden('#aiLast')
            q.click('#aiEdit')
            q.wait_for_selector('#srv-read')
            q.click('#aiWork')
            q.click('#aiDraft')
            q.wait_for_selector('#key-gemini')
            assert '未配置密钥' in q.inner_text('#mb')
            q.screenshot(path='qa-ai.png')
            assert not sent()
            for role,srv in zip(('read','write','review'),('gemini','deepseek','openai')):
                assert q.input_value('#srv-'+role)==srv
                q.fill('#key-'+srv,'simulated_key_for_'+srv)
                q.check('#remember-'+srv)
            assert q.input_value('#model-write')=='deepseek-v4-pro'
            assert 'Claude' not in q.inner_text('#mb')
            q.select_option('#choices-write','deepseek-flash')
            assert q.input_value('#model-write')=='deepseek-flash'
            q.fill('#model-write','deepseek-v4-pro')
            q.click('#test-read')
            q.locator('#testState').filter(has_text='连接成功').wait_for()
            assert len(sent())==1 and sent()[0][:3]==['gemini','test',[{'text':'Reply with OK.'}]]
            assert b'simulated_key' not in (root/'cloud.dpapi').read_bytes()
            cfg=cloud_ai.Cloud(root)
            assert len(cfg.keys)==3 and 'simulated_key' not in str(cfg.status())
            for role,r in [('read',{'confirmed':False}),('read',{'version':'wrong'}),('write',{}),('write',{'humanReviewed':True}),('write',{'image':'abc','shareImage':True}),('review',{'image':'abc'})]:
                try:cfg.request(role,{'confirmed':True,'version':cfg.version,'context':'abc',**r})
                except ValueError:pass
                else:raise AssertionError()
            q.click('#storeCloud')
            q.click('#aiDraft')
            q.wait_for_selector('#sendImage')
            assert '轴向及半径点' in q.text_content('#sentText')
            q.click('#cancelSend')
            assert len(sent())==1
            image=root/'private.png'
            Image.new('RGB',(500,300),'white').save(image)
            q.set_input_files('#upload',str(image))
            q.locator('#source').filter(has_text='private.png').wait_for()
            assert len(sent())==1
            q.fill('#material','40Cr')
            q.click('#cloudConfig');q.click('#aiDraft')
            q.uncheck('#withSetup')
            def approve():
                q.wait_for_selector('#humanOK')
                assert q.is_disabled('#confirmWrite')
                q.check('#humanOK')
                q.click('#confirmWrite')
                q.wait_for_selector('#cloudCode')
            q.click('#sendCloud')
            q.wait_for_selector('#verifyRead')
            assert len(sent())==2 and q.is_disabled('#confirmWrite')
            q.check('#humanOK')
            q.fill('#readFeatures','人工修正 Ø20 mm')
            assert not q.is_checked('#humanOK') and q.is_disabled('#confirmWrite')
            with q.expect_download() as d:q.click('#exportRead')
            assert '人工修正 Ø20 mm' in d.value.path().read_text('utf-8-sig')
            q.click('#pauseDraft')
            assert q.is_visible('#cloudConfig.pending')
            q.fill('#material','Q235B');q.click('#cloudConfig');q.click('#aiLast')
            q.wait_for_selector('#verifyRead')
            assert q.is_disabled('#humanOK') and q.is_disabled('#confirmWrite')
            q.click('#pauseDraft');q.fill('#material','40Cr')
            q.click('#save');q.click('#done');q.wait_for_selector('#modal',state='hidden')
            q.click('#open0');q.wait_for_selector('#busy',state='hidden')
            assert q.is_visible('#projectPanel')
            q.click('#cloudConfig');q.click('#aiLast');q.wait_for_selector('#readFeatures')
            assert len(sent())==2 and q.input_value('#readFeatures')=='人工修正 Ø20 mm'
            q.screenshot(path='qa-verify.png')
            approve()
            assert len(sent())==4
            a,b,c=sent()[1:]
            assert a[:2]==['gemini','read'] and a[2][0]['inlineData']['mimeType']=='image/png'
            assert b[:2]==['deepseek','write'] and b[-1]=='deepseek-v4-pro' and '人工修正 Ø20 mm' in str(b) and '样件尺寸' not in str(b)
            assert '人工修正 Ø20 mm' in str(c) and '已人工核对' in q.inner_text('.aiBox')
            assert c[:2]==['openai','review'] and 'G01 X20' in str(c)
            assert 'base64' not in str([b,c]) and '40Cr' not in str(sent()) and 'private.png' not in str(sent())
            assert q.locator('.stageBlock').count()==3
            assert all(line.startswith('; ') for line in q.inner_text('#cloudCode').splitlines())
            assert q.locator('.aiBox script').count()==0
            with q.expect_download() as d:q.click('#aiTxt')
            assert '不可上机' in d.value.path().read_text('utf-8-sig')
            q.click('#adopt')
            assert not q.is_visible('#cloudConfig.pending')
            assert '核对轮廓' in q.inner_text('#sequence') and q.inner_text('#planSource')=='AI 建议'
            q.fill('#material','45号钢')
            assert q.is_visible('#planChange') and '核对轮廓' in q.inner_text('#sequence')
            q.fill('#material','40Cr')
            assert not q.is_visible('#planChange')
            q.click('#save');q.click('#done');q.wait_for_selector('#modal',state='hidden')
            q.click('#open0');q.wait_for_selector('#busy',state='hidden')
            q.click('#cloudConfig');q.click('#aiLast');q.wait_for_selector('#cloudCode');q.click('#close')
            q.click('#cloudConfig');q.click('#aiCheck');q.fill('#pasted','N10 G01 X19');q.click('#sendCloud')
            q.wait_for_selector('#cloudCode')
            assert len(sent())==5 and sent()[-1][:2]==['openai','review'] and 'X19' in str(sent()[-1]) and '图纸' not in str(sent()[-1])
            q.click('#close');q.click('#cloudConfig');q.click('#aiDraft');q.click('#sendCloud')
            q.wait_for_selector('#verifyRead')
            q.click('#changeRoles');q.click('#swapRoles')
            assert q.input_value('#srv-write')=='openai'
            q.click('#storeCloud');q.wait_for_selector('#verifyRead')
            assert len(sent())==6
            approve()
            assert sent()[-2][:2]==['openai','write'] and sent()[-1][:2]==['deepseek','review']
            q.click('#close');q.click('#cloudConfig');q.click('#aiDraft');q.click('#sendCloud');q.uncheck('#runReview')
            approve()
            assert len(sent())==10 and sent()[-1][:2]==['openai','write']
            q.click('#close');q.click('#cloudConfig');q.click('#aiStatus')
            q.select_option('#srv-read','openai')
            q.select_option('#choices-read','gpt-6.3-astra')
            q.click('#useOne');q.click('#storeCloud');q.click('#aiDraft')
            q.click('#sendCloud');q.wait_for_selector('#verifyRead')
            assert len(sent())==11 and sent()[-1][:2]==['openai','read']
            assert 'image_url' in str(sent()[-1])
            q.fill('#readFeatures','人工复核 Ø20 mm')
            approve()
            assert [r[:2] for r in sent()[-3:]]==[['openai',k] for k in ('read','write','review')]
            assert all(r[-1]=='gpt-6.3-astra' for r in sent()[-3:])
            assert all('人工复核' in str(r) and 'base64' not in str(r) for r in sent()[-2:])
            assert '同模型自查' in q.inner_text('.aiBox')
            print('PASS OpenAI-only read, approval, write, review')
            q.click('#close');q.click('#cloudConfig');q.click('#aiStatus')
            q.select_option('#srv-read','bailian');q.click('#useOne')
            q.fill('#key-bailian','simulated_key_for_bailian')
            q.click('#storeCloud');q.click('#aiDraft');q.click('#sendCloud');q.check('#reviewImage');approve()
            assert '同模型自查' in q.inner_text('.aiBox')
            assert all(s[0]=='bailian' for s in sent()[-3:]) and 'image_url' in str(sent()[-1])
            assert 'bailian' not in cloud_ai.Cloud(root).keys
            (root/'simulate429').touch()
            q.click('#again');q.click('#sendCloud');approve()
            assert '429' in q.inner_text('.aiBox .warn') and q.locator('.stageBlock').count()==2
            q.click('#close');q.click('#cloudConfig');q.click('#aiStatus');q.select_option('#srv-read','deepseek')
            for s in ('gemini','openai','bailian'):q.click('#forget-'+s)
            q.click('#storeCloud');q.click('#aiDraft')
            q.click('#sendCloud');q.wait_for_selector('#verifyRead')
            q.check('#humanOK');assert q.is_disabled('#confirmWrite')
            assert sent()[-1][:2]==['deepseek','read'] and sent()[-1][2][1]['image_url']['url'].startswith('data:image/png;base64,') and sent()[-1][-1]=='deepseek-flash'
            assert list(cloud_ai.Cloud(root).keys)==['deepseek']
            q.click('#close');q.click('#cloudConfig');q.click('#aiStatus')
            q.click('#useOne');q.select_option('#choices-review','deepseek-v4-pro')
            q.click('#test-review');q.locator('#testState').filter(has_text='连接成功').wait_for()
            assert sent()[-1][:3]==['deepseek','test','Reply with OK.']
            q.click('#storeCloud');q.click('#aiDraft')
            q.click('#sendCloud');q.wait_for_selector('#verifyRead')
            assert q.is_disabled('#reviewImage')
            approve()
            assert [s[-1] for s in sent()[-3:]]==['deepseek-flash','deepseek-flash','deepseek-v4-pro']
            assert 'base64' not in str(sent()[-1]) and '429' in q.inner_text('.aiBox .warn')
            (root/'simulate429').unlink()
            q.click('#again');q.click('#sendCloud');approve()
            assert q.locator('.stageBlock').count()==3
            assert b'simulated_key_for_' not in (root/'work.sqlite3').read_bytes()
            old=root/'legacy';old.mkdir()
            (old/'cloud.dpapi').write_bytes(cloud_ai.protect(json.dumps(dict(key='legacy_key_test',service='openai',model='previous')).encode()))
            migrated=cloud_ai.Cloud(old)
            assert migrated.keys['openai']=='legacy_key_test' and all(r['model']=='previous' for r in migrated.routes.values())
            legacy={'routes':{'read':cloud_ai.route('gemini','custom-image'),'write':dict(service='claude',model='old'),
                              'review':cloud_ai.route('openai','custom-review')},
                    'keys':{'claude':'obsolete_key_test','gemini':'keep_key_test'}}
            (old/'cloud.dpapi').write_bytes(cloud_ai.protect(json.dumps(legacy).encode()))
            cfg=cloud_ai.Cloud(old)
            assert not cfg.unreadable and cfg.keys=={'gemini':'keep_key_test'}
            assert cfg.routes['write']==cloud_ai.route('deepseek','deepseek-v4-pro')
            assert cfg.routes['read']['model']=='custom-image' and cfg.routes['review']['model']=='custom-review'
            import cloud_providers
            try:cloud_providers.build('deepseek','deepseek-v4-pro','simulated','a','b','data:image/png;base64,YQ==')
            except ValueError as e:assert 'V4 Pro' in str(e)
            else:raise AssertionError()
            print('PASS pause, edits, approval, OpenAI write only, role swap, four adapters, credentials, consent, mixed roles, partial failure, optional image, standalone review, reload, migration')
        except Exception:
            print(ascii(q.locator('#mb').text_content()[-100:]))
            raise
        finally:
            if browser:browser.close()
            p.terminate();p.wait()
if __name__=='__main__':
    if '--mock' in sys.argv:server()
    else:check()
