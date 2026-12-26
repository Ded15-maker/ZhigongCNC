import {format} from './process.js?v=08'
export function cloudTools({api,wait,modal,close,esc,btn,sync,diagram,download,changes,markDirty,get,setPlan}){
 const $=s=>document.getElementById(s)
 const roles=['read','write','review']
 const title={read:'识图',write:'编程',review:'检查'}
 const short={bailian:'百炼',gemini:'Gemini',deepseek:'DeepSeek',openai:'OpenAI'}
 const page=()=>get().doc.page||1
 const current=()=>get().job.cloudDraft
 const label=c=>short[c.service]+' · '+c.model
 let state
 const ready=k=>state.available.includes(state.routes[k].service)
 const check=(id,label,on=true)=>'<label class="choice"><input type="checkbox" id="'+id+'" '+(on?'checked':'')+'>'+label+'</label>'
 function refresh(){
   const pending=!!current()?.pending
   $('cloudConfig').classList.toggle('pending',pending)
   $('cloudConfig').title=pending?'有待核对的识图结果':'云端 AI 编程与接口设置'
 }
 async function readStatus(){
   const r=await api('ai/status')
   if(!r.humanReview||!r.services?.deepseek)throw Error('请保留未保存的工作，并从桌面重新启动智工 CNC v0.8。')
   return r
 }
 async function status(){state=await readStatus()}
 function aiPage(work,html){
   box('AI 接口',$('aiNav').innerHTML+html)
   $('aiWork').setAttribute('aria-pressed',String(work))
   $('aiStatus').setAttribute('aria-pressed',String(!work))
   $('aiWork').disabled=work
   $('aiStatus').disabled=!work
 }
 function hub(){
   aiPage(true,$('aiHome').innerHTML)
   const {job,doc}=get(),last=current(),hint=$('aiHint')
   $('aiProjectName').textContent=job.filename+(doc.image?' · 第 '+page()+' 页':'')
   $('aiDraft').onclick=()=>compose(false)
   $('aiCheck').onclick=()=>compose(true)
   $('aiEdit').onclick=$('aiStatus').onclick=()=>settings()
   if(last){
     const action=$('aiLast')
     action.hidden=false
     action.querySelector('b').textContent=last.pending?'继续核对识图结果':last.fromChat?'查看本次对话核对结果':'查看上次结果'
     action.querySelector('small').textContent=last.pending?'核对尚未完成，暂未编程':'本项目已有的审核记录，可直接查看'
     if(last.pending)action.parentElement.prepend(action)
     action.onclick=result
   }
   // The local result is available independently of provider configuration.
   readStatus().then(config=>{
     if(!hint.isConnected)return
     hint.innerHTML=roles.map(k=>{
       const route=config.routes[k],has=config.available.includes(route.service)
       return '<div class="aiAssignment"><span>'+title[k]+'</span><b>'+esc(short[route.service])+'</b><span>'+esc(route.model)+'</span>'+
         '<small class="'+(has?'configured':'')+'">'+(has?'已配置':'未配置密钥')+'</small></div>'
     }).join('')
   }).catch(e=>{if(hint.isConnected)hint.textContent=e.message})
 }
 function box(name,html){modal(name,'<div class="aiBox">'+html+'</div>')}
 function fail(e){if($('aiError')){$('aiError').textContent=e.message||'连接失败';$('aiError').hidden=false;$('aiError').scrollIntoView({block:'nearest'})}}
 function endpoint(c){
   const base=state.services[c.service][1]
   return base+(c.service==='gemini'?'/models/'+c.model+':generateContent':'/chat/completions')
 }
 const defaultModel=(s,k)=>s==='deepseek'&&k!=='read'?'deepseek-v4-pro':state.services[s][2]
 function assignment(k){
   return {service:$('srv-'+k).value,model:$('model-'+k).value.trim()||defaultModel($('srv-'+k).value,k)}
 }
 async function settings(resume,missing){
   const origin=$('mb').firstElementChild
   const loaded=await readStatus()
   if(!$('modal').open||origin!==$('mb').firstElementChild)return
   state=loaded
   let settingsVersion=state.version
   const services=Object.keys(state.services)
   const options=services.map(s=>'<option value="'+s+'">'+esc(state.services[s][0])+'</option>').join('')
   const roleRows=roles.map((k,i)=>'<div class="aiRole"><strong>0'+(i+1)+'　'+title[k]+'</strong>'+
    '<select id="srv-'+k+'" aria-label="'+title[k]+'服务商">'+options+'</select>'+
    '<div class="modelPick"><input id="model-'+k+'" aria-label="'+title[k]+'模型 ID" maxlength="110" spellcheck="false">'+
    '<select id="choices-'+k+'" aria-label="'+title[k]+'常用模型" title="选择常用模型"></select></div>'+btn('test-'+k,'测试','testOne')+'</div>').join('')
   const keyRows=services.map(s=>'<section id="entry-'+s+'" class="keyEntry"><div class="row"><b>'+esc(state.services[s][0])+'</b><small id="keyState-'+s+'"></small></div>'+
   '<div class="row"><input type="password" autocomplete="off" aria-label="'+short[s]+' API Key" id="key-'+s+'" maxlength="512" spellcheck="false">'+
   check('remember-'+s,'加密记住',false)+btn('forget-'+s,'清除','bare')+'</div></section>').join('')
   aiPage(false,(missing?'<div class="warn">'+title[missing]+'模型未配置密钥。可填写密钥或更换模型，保存后再选择任务。</div>':'')+'<div class="row space"><b>每一步选择一个模型</b>'+btn('useOne','三步都用识图模型','link')+'</div>'+
   '<div class="roles">'+roleRows+'</div>'+btn('swapRoles','对调编程和检查','link')+'<p>可下拉选择或手填模型 ID。测试会发送简短文字，可能计费。仅保存设置不会联网。</p>'+
   '<p id="dsHint" hidden>DeepSeek 识图请选 Flash。V4 Pro 可编程、检查代码，仅接收文字。</p>'+
   '<div class="row space"><b>服务商密钥</b><span class="muted">同一家只填写一次</span></div>'+keyRows+
   '<p>仅使用对应平台的 API Key。未勾选时只保留在后台进程，勾选后由当前 Windows 用户加密保存。切换服务商不会转移密钥。</p>'+
   '<div id="aiError" class="warn" hidden></div><div class="aiFoot"><span id="testState" role="status">测试前会先保存当前设置</span>'+btn('storeCloud','保存设置','primary')+'</div>')
   const cleared=new Set(),panel=$('testState')
   const edited=()=>cleared.size||roles.some(k=>{
     const a=assignment(k),b=state.routes[k]
     return a.service!==b.service||a.model!==b.model
   })||services.some(s=>$('key-'+s).value||$('remember-'+s).checked!==state.saved.includes(s))
   $('aiWork').onclick=()=>{
     if(edited()&&!confirm('放弃尚未保存的接口设置，返回云端 AI 编程？'))return
     for(const input of keyInputs)input.value=''
     hub()
   }
   function keyStatus(s){
     const has=state.available.includes(s)&&!cleared.has(s)
     $('keyState-'+s).textContent=cleared.has(s)?'保存后清除':has?'已配置':'未配置'
     $('key-'+s).placeholder=has?'留空则沿用已配置的密钥':'粘贴 '+short[s]+' API Key'
     $('remember-'+s).checked=state.saved.includes(s)&&!cleared.has(s)
     $('forget-'+s).hidden=!state.available.includes(s)
     $('forget-'+s).textContent=cleared.has(s)?'撤销':'清除'
     $('key-'+s).disabled=cleared.has(s)
   }
   function update(){
     const used=roles.map(k=>assignment(k).service)
     $('dsHint').hidden=!used.includes('deepseek')
     for(let s of services)$('entry-'+s).hidden=!used.includes(s)&&!state.available.includes(s)&&!$('key-'+s).value
     for(let k of roles){
       const c=assignment(k),o=state.routes[k]
       let choices=[state.services[c.service][2]]
       if(c.service==='gemini')choices.push('gemini-3.8-flash','gemini-3.6-flash')
       if(c.service==='deepseek'&&k!=='read')choices.push('deepseek-v4-pro')
       if(c.service==='openai')choices.push('gpt-6.3-astra')
       if(c.service==='bailian')choices.push('qwen3.8-max')
       const list=$('choices-'+k)
       if(list.dataset.service!==c.service){
         list.dataset.service=c.service
         list.innerHTML='<option value="">自定义模型 ID</option>'+choices.map(s=>'<option>'+esc(s)+'</option>').join('')
       }
       list.value=choices.includes($('model-'+k).value)?c.model:''
       $('test-'+k).title=endpoint(c)
       $('test-'+k).textContent=state.tested.includes(k)&&o.model===c.model&&o.service===c.service&&!$('key-'+c.service).value&&!cleared.has(c.service)?'已连接':'测试'
     }
   }
   for(let s of services){
     keyStatus(s)
     $('key-'+s).oninput=update
     $('forget-'+s).onclick=()=>{
       if(cleared.has(s))cleared.delete(s);else cleared.add(s)
       $('key-'+s).value='';keyStatus(s);update()
     }
   }
   for(let k of roles){
     const c=state.routes[k]
     $('srv-'+k).value=c.service
     $('model-'+k).value=c.model
     $('choices-'+k).onchange=e=>{
       $('model-'+k).value=e.target.value
       if(!e.target.value)$('model-'+k).focus()
       update()
     }
     $('model-'+k).oninput=update
     $('srv-'+k).onchange=()=>{
       const srv=$('srv-'+k).value
       $('model-'+k).value=srv===c.service?c.model:defaultModel(srv,k)
       update()
     }
   }
   $('swapRoles').onclick=()=>{
     const w=assignment('write'),r=assignment('review')
     $('srv-write').value=r.service;$('model-write').value=r.model
     $('srv-review').value=w.service;$('model-review').value=w.model
     update()
   }
   $('useOne').onclick=()=>{
     const c=assignment('read')
     for(let k of roles){$('srv-'+k).value=c.service;$('model-'+k).value=c.model}
     update()
   }
   update()
   if(state.unreadable)fail(Error('旧密钥无法解密，覆盖前请备份 data/cloud.dpapi。'))
   async function save(test){
     const routes=Object.fromEntries(roles.map(k=>[k,assignment(k)]))
     const credentials=Object.fromEntries(services.map(s=>[s,{key:$('key-'+s).value,remember:$('remember-'+s).checked,clear:cleared.has(s)}]))
     if(state.unreadable&&!confirm('当前 Windows 用户无法读取原来的密钥。确认覆盖旧设置？'))return
     if(cleared.size&&!confirm('确认清除 '+[...cleared].map(s=>short[s]).join('、')+' 密钥？'))return
     const controls=[...document.querySelectorAll('.aiBox button,.aiBox input,.aiBox select')].filter(c=>!c.disabled)
     controls.forEach(c=>c.disabled=true);$('aiError').hidden=true
     try{
       const saved=await api('ai/settings',{routes,credentials,version:settingsVersion,reset:state.unreadable})
       if(!panel.isConnected||!$('modal').open)return
       state=saved
       settingsVersion=state.version
       cleared.clear()
       for(let s of services){$('key-'+s).value='';keyStatus(s)}
       if(!test){
         if(typeof resume==='function')await resume()
         else hub()
         return
       }
       panel.textContent='正在测试 '+title[test]+' · '+short[routes[test].service]+'…'
       const tested=await api('ai/test',{role:test,version:settingsVersion})
       if(!panel.isConnected||!$('modal').open)return
       state=tested
       if(state.version!==settingsVersion)throw Error('其他窗口已更改设置，请重新打开核对。')
       panel.textContent=title[test]+'连接成功 · 仅验证文本请求'
       refresh()
     }catch(e){if(panel.isConnected){panel.textContent='请核对配置';fail(e)}}
     finally{controls.forEach(c=>c.disabled=false);if(panel.isConnected){for(const s of cleared)$('key-'+s).disabled=true;update()}}
   }
   $('storeCloud').onclick=()=>save(null)
   for(let k of roles)$('test-'+k).onclick=()=>save(k)
   const keyInputs=services.map(s=>$('key-'+s))
   $('modal').addEventListener('close',()=>{for(const input of keyInputs)input.value=''},{once:true})
 }
 async function capture(doc){
   if(doc.image&&doc.image.length<8500000)return doc.image
   let source
   if(doc.image){source=new Image();source.src=doc.image;await source.decode()}
   else source=diagram()
   if(!source||!source.width)return ''
   const scale=Math.min(1,2000/Math.max(source.width,source.height))
   const c=document.createElement('canvas')
   c.width=Math.round(source.width*scale);c.height=Math.round(source.height*scale)
   const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height)
   ctx.drawImage(source,0,0,c.width,c.height)
   return c.toDataURL('image/jpeg',.93)
 }
 function info(){
   sync()
   let {doc,job,device}=get()
   return JSON.stringify({材料:job.material,毛坯:job.stock,尺寸:job.stockSize,刀具:job.tools,机床:device.type||'未知',机型:device.model,系统:device.system||'1',页码:page(),图层:job.layer})
 }

 function recipients(active,image,copy){
   return active.map(k=>{
    const c=state.routes[k]
    const fields=k==='read'?'所选文字与几何数据'+(image?'、图像':''):k==='write'?'所选文字与几何数据、人工核对结果':
      (active.length===1?'粘贴的代码及核对要求':'所选文字与几何数据、人工核对结果、编程草稿')+(copy?'、图像':'')
    return '<div class="sendRow"><b>'+title[k]+'</b><div>'+esc(label(c))+' '+(!ready(k)?'<strong>缺密钥</strong>':'')+'<p>'+esc(fields)+'</p></div></div>'
   }).join('')
 }
 const metaOf=r=>r.provider+' / '+r.model
 const trace=r=>({summary:r.summary,features:r.features,plan:r.plan,checks:r.checks,code:r.code})
 const guarded=s=>s.split(/\r\n?|\n|\u2028|\u2029/).filter(x=>x.trim()).map(l=>'; '+l).join('\n')
 async function call(k,version,text,image='',humanReviewed=false){
   $('busytext').textContent=title[k]+'中 · '+label(state.routes[k])+'…'
   return api('ai/'+k,{confirmed:true,humanReviewed,version,context:text,image,shareImage:k==='review'&&!!image})
 }
 async function compose(standalone=false){
   const origin=$('mb').firstElementChild
   const loaded=await readStatus()
   if(!$('modal').open||origin!==$('mb').firstElementChild)return
   state=loaded
   const first=standalone?'review':'read'
   if(!ready(first))return settings(null,first)
   const {doc,job}=get(),version=state.version
   const image=standalone?'':await capture(doc)
   if(get().job!==job||get().doc!==doc||!$('modal').open||origin!==$('mb').firstElementChild)return
   const params=info()
   const meta={类型:doc.kind,单位:doc.unit,页码:page(),说明:doc.notes}
   if(doc.size)meta.模型外包尺寸=doc.size
   if(doc.profile){meta.轴向及半径点=doc.profile;meta.轴线假设='纵坐标是半径，右端未必为原点。'}
   if(doc.paths&&!doc.profile){
    meta.线框范围含辅助线=doc.bounds
    meta.圆心及直径=doc.circles.slice(0,80)
    if(doc.paths.reduce((n,s)=>n+s[1].length,0)<400)meta.离散线框含辅助线=doc.paths
   }
   const last=job.cloudDraft
   const extras=standalone?
    '<label>要检查的代码<textarea id="pasted" maxlength="30000" placeholder="在此粘贴程序，先移除敏感信息"></textarea></label><p>仅检查本次粘贴的代码，不上传当前图纸。检查结果将作为本项目的最近一次 AI 结果。</p>':
    (image?'<img id="sendImage" alt="本次图纸预览">'+check('withImage',doc.image?'向识图模型发送当前页图像':'向识图模型发送主视图截图（不含关联图纸）'):'')+
    check('withSetup','附带加工设置和设备信息')+
    (doc.texts?.length?check('withText','附带本页提取的文字（最多 4000 字）',false):'')+
    (last?.code&&last.page===page()?check('withLast','附带上次代码供修改（最多 10000 字）',false):'')
   box(standalone?'单独检查代码':'AI 读图编程',
    '<div class="row space"><b>本次模型与发送范围</b>'+btn('switchApi','修改分工','link')+'</div><div class="aiTarget" id="dest"></div>'+
    (standalone?'':'<p>'+esc(job.filename)+'　·　'+(doc.image?'第 '+page()+' 页，含图框和可见文字':'主视图及几何数据，不含关联图纸')+'</p>')+extras+
    '<label>本次要求<textarea id="aiGoal" maxlength="1800"></textarea></label>'+
    '<details><summary>查看初始请求文字和几何数据</summary><pre id="sentText"></pre></details>'+
    '<div class="warn" id="aiError" hidden></div><p id="estimate"></p><p>模型服务可能保留提交内容。请确认有权发送。未选中的项目和经验库不会上传。</p>'+
    '<div class="aiActions">'+btn('cancelSend','取消')+btn('sendCloud','确认发送','primary')+'</div>')
   if(image)$('sendImage').src=image
   if(standalone)$('pasted').value=last?.code?.replace(/^; /gm,'').slice(0,30000)||''
   $('aiGoal').value=standalone?'请检查坐标、单位、圆弧、模态和可能遗漏的工序，列出问题及依据。':(!last?.standalone&&last?.goal)||'识别尺寸、基准与公差。对能够确定的部分写轮廓草稿，列出不确定项。'
   function update(){
     const obj={要求:$('aiGoal').value}
     if(standalone)obj.待检查代码=$('pasted').value.trim()
     else{
       obj.图纸=meta
       if($('withSetup').checked)obj.加工信息={...JSON.parse(params),毛坯尺寸顺序:format(job.stock).label,毛坯尺寸单位:'mm'}
       if($('withText')?.checked)obj.文字仅供核对=doc.texts.join('\n').slice(0,4000)
       if($('withLast')?.checked)obj.上次草稿=last.code.slice(0,10000)
     }
     const active=[standalone?'review':'read']
     const img=$('withImage')?.checked?image:''
     if(image)$('sendImage').hidden=!img
     $('dest').innerHTML=recipients(active,!!img,false)
     $('sentText').textContent=JSON.stringify(obj,null,2)
     $('sendCloud').textContent=standalone?'确认发送并检查':'仅发送识图'
     $('estimate').textContent=standalone?'本次仅调用检查模型，可能计费。':'本次仅调用识图模型，可能计费。识图后会暂停，等你核对后再编程。'
     return {img,obj}
   }
   document.querySelectorAll('.aiBox input,.aiBox textarea').forEach(x=>x.oninput=update);update()
   $('switchApi').onclick=()=>settings();$('cancelSend').onclick=close
   $('sendCloud').onclick=async()=>{
     const {img,obj}=update()
     if(!standalone&&doc.image&&!img&&!obj.文字仅供核对)return fail(Error('请至少选择当前页图像或图纸文字。'))
     if(standalone&&!obj.待检查代码)return fail(Error('请先粘贴待检查的代码。'))
     if(last?.pending&&!confirm('新结果将替换尚未完成的识图核对稿，确认继续？'))return
     await wait('正在准备云端请求…',async()=>{
       const a={goal:obj.要求,page:page(),snapshot:params,time:Date.now(),standalone,plan:[],checks:[],code:'',stages:{}}
       if(standalone){
         a.stages.review=await call('review',version,JSON.stringify(obj))
         a.code=guarded(obj.待检查代码)
       }else{
         const read=await call('read',version,JSON.stringify(obj),img)
         a.stages.read=read
         a.pending={input:obj,summary:read.summary,features:read.features.join('\n'),checks:read.checks.join('\n')}
         if(img)previews.set(a,img)
       }
       if(get().job!==job)return
       job.cloudDraft=a;changes();refresh()
       if(a.pending)await verify(a)
       else result()
     })
   }
 }
 // Keep the exact image in memory only. A restored project can show the current view for comparison.
 const previews=new WeakMap()
 async function verify(a){
   await status()
   if(a!==current()||!a.pending)return
   const p=a.pending,read=a.stages.read,version=state.version
   const old=a.snapshot!==info()
   const cached=previews.get(a)
   const img=cached||(!old?await capture(get().doc):'')
   if(a!==current()||a.pending!==p)return
   const canShare=read.hasImage&&!!img&&!(state.routes.review.service==='deepseek'&&state.routes.review.model.toLowerCase()==='deepseek-v4-pro')
   const same=label(state.routes.write)===label(state.routes.review)
   const area=(id,name,limit)=>'<label>'+name+'<textarea id="'+id+'" maxlength="'+limit+'"></textarea></label>'
   box('人工核对识图结果','<section id="verifyRead"><div class="row space"><b>第 '+a.page+' 页 · '+esc(metaOf(read))+'</b><span class="tag">尚未编程</span></div>'+
     (old?'<div class="warn">加工设置、图层或页码已改变。请恢复识图时的设置或重新识图。</div>':'')+
     (a.failure?'<div class="warn">'+esc(a.failure)+'</div>':'')+
     '<div class="comparison"><div class="proof">'+(img?'<div class="row space"><b>'+(cached?'识图时的图像':'当前图纸预览')+'</b>'+btn('zoomProof','放大','link')+'</div><div id="proofView"><img id="proofImage" alt="核对图纸"></div>':'')+
     '<details><summary>查看 AI 原始读数</summary><pre id="originalRead"></pre></details></div>'+
     '<div class="readForm">'+area('readSummary','识图结论',8000)+area('readFeatures','尺寸、材料与特征 · 每行一项',50000)+area('readChecks','仍有疑问的项目 · 不用于编程',50000)+'</div></div>'+
     '<p>请对照原图直接修正上面的文字。已查明的尺寸请移入特征栏，无法确认的留在疑问栏。修改只用于本次 AI 草稿，不改原图和加工设置。</p>'+
     '<div class="row space"><b>确认后发送给</b>'+btn('exportRead','导出识图 TXT','link')+btn('changeRoles','修改分工','link')+'</div><div id="nextRoles" class="aiTarget"></div>'+
     '<div class="row modes">'+check('runReview',same?'编程后由同一模型自查':'编程后检查',ready('review'))+
     (img&&read.hasImage?check('reviewImage',canShare?'检查时附上左侧图像':'检查模型仅接收文字',false):'')+'</div>'+
     '<details><summary>查看编程输入和加工设置</summary><pre id="writePreview"></pre></details>'+
     '<p id="cost"></p><div class="warn" id="aiError" hidden></div>'+
     '<div class="approval">'+check('humanOK','我已核对图纸、尺寸和以上修改',false)+
     '<div class="aiActions">'+btn('pauseDraft','暂不编程')+btn('reRead','重新识图')+btn('confirmWrite','确认并编程','primary')+'</div></div></section>')
   if(img){
     $('proofImage').src=img
     $('zoomProof').onclick=()=>{$('zoomProof').textContent=$('proofView').classList.toggle('zoomed')?'适应窗口':'放大'}
   }
   $('originalRead').textContent=[read.summary,...read.features,...read.checks].join('\n')
   const lines=s=>s.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
   function update(){
     const corrected={summary:p.summary.trim(),features:lines(p.features),checks:lines(p.checks)}
     const work={输入:p.input,人工核对结果:corrected}
     const review=$('runReview').checked
     if($('reviewImage'))$('reviewImage').disabled=!canShare||!review
     const copy=canShare&&review&&$('reviewImage')?.checked
     const active=review?['write','review']:['write']
     $('nextRoles').innerHTML=recipients(active,false,copy)
     $('writePreview').textContent=JSON.stringify(work,null,2)
     $('cost').textContent=active.every(ready)?'最多调用 '+active.length+' 次，按服务商计费。没有轮廓代码时跳过检查。':'请在“修改分工”中填写密钥，或取消未配置的检查。'
     $('humanOK').disabled=old
     $('confirmWrite').disabled=old||!$('humanOK').checked||!active.every(ready)
     return {corrected,work,review,copy}
   }
   for(const [id,k] of [['readSummary','summary'],['readFeatures','features'],['readChecks','checks']]){
     $(id).value=p[k]
     $(id).oninput=()=>{
       p[k]=$(id).value;$('humanOK').checked=false;markDirty();update()
     }
   }
   const changeScope=()=>{$('humanOK').checked=false;update()}
   $('runReview').oninput=changeScope
   if($('reviewImage'))$('reviewImage').oninput=changeScope
   $('humanOK').oninput=update
   $('exportRead').onclick=()=>{
     const text=['智工 CNC  识图核对稿 · 尚未确认编程','第 '+a.page+' 页 · '+metaOf(read),p.summary,'尺寸、材料与特征',p.features,'仍有疑问的项目',p.checks,'AI 原始读数',$('originalRead').textContent].join('\r\n')
     download(new Blob(['\ufeff'+text],{type:'text/plain'}),get().job.name+'-识图核对.txt')
   }
   $('pauseDraft').onclick=()=>{close();$('cloudConfig').focus()}
   $('reRead').onclick=()=>compose(false)
   $('changeRoles').onclick=()=>settings(()=>verify(a))
   $('confirmWrite').onclick=async()=>{
     const {corrected,work,review,copy}=update()
     if($('confirmWrite').disabled||a!==current()||a.snapshot!==info())return
     if(!corrected.summary||!corrected.features.length)return fail(Error('请填写识图结论和已核对的特征，或选择暂不编程。'))
     await wait('正在提交已核对的结果…',async()=>{
       a.failure=''
       try{
         const draft=await call('write',version,JSON.stringify(work),'',true)
         a.confirmedRead=corrected;a.confirmedAt=Date.now()
         a.stages.write=draft;a.code=draft.code;a.plan=draft.plan
         delete a.pending
         previews.delete(a)
         if(review&&a.code){
           a.stages.review=await call('review',version,JSON.stringify({...work,程序草稿:trace(draft)}),copy?img:'')
         }
       }catch(e){
         a.failure=(a.pending?'编程':'检查')+'未完成 · '+e.message+' 已保留此前结果。'
       }
       if(a!==current())return
       changes();refresh()
       if(a.pending)await verify(a)
       else result()
     })
   }
   update()
 }
 function result(){
   const a=current()
   if(!a)return
   if(a.pending)return verify(a)
   const old=a.snapshot!==info()
   const stages=a.stages||{write:a}
   const lines=l=>l?.length?'<ol>'+l.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ol>':''
   const blocks=[],txt=[]
   for(let k of roles){
     let r=stages[k]
     if(!r)continue
     const source=title[k]+' · '+metaOf(r)
     const self=stages.write&&stages.review&&metaOf(stages.write)===metaOf(stages.review)
     const heading={read:a.confirmedRead?'识图结论 · 已人工核对':'识图结论',write:'编程说明',review:a.fromChat?'对话自查与几何核对':self?'同模型自查意见':'代码检查意见'}[k]
     if(k==='read'&&a.confirmedRead){
       txt.push(heading,new Date(a.confirmedAt).toLocaleString())
       r={...r,...a.confirmedRead}
     }
     blocks.push('<div class="stageBlock"><h3>'+heading+'</h3><p>'+esc(source)+(r.hasImage?' · 含图像':' · 文字输入')+'</p><div class="aiSummary">'+esc(r.summary)+'</div>'+lines(r.features)+lines(r.issues)+(r.checks?.length?'<b>待核对</b>'+lines(r.checks):'')+(r.plan?.length?'<b>建议工序</b>'+lines(r.plan):'')+'</div>')
     if(k==='read'&&a.confirmedRead){
       const original=[stages.read.summary,...stages.read.features,...stages.read.checks].join('\n')
       blocks.push('<details><summary>查看 AI 原始读数</summary><pre>'+esc(original)+'</pre></details>')
     }
     if(k==='review')txt.push(heading)
     txt.push(source,r.summary,...(r.features||[]),...(r.issues||[]),...(r.checks||[]),...(r.plan||[]))
     if((k==='write'||a.standalone)&&a.code){
       const caption=a.standalone?'送检代码':'G 代码草稿'
       blocks.push('<h3>'+caption+'</h3><pre id="cloudCode">'+esc(a.code)+'</pre>')
       txt.push(caption,a.code)
     }
   }
   const warning=(old?'设置或当前页已变更。':'')+(a.failure||(!stages.review&&a.code?'没有独立检查结果。':''))+' AI 结果仅供核对，未经机床仿真，禁止上机。'
   box(a.fromChat?'对话试算 · 仅供离线审核':'AI 结果 · 仅供离线审核',(a.fromChat?'<div class="aiTarget">本次结果来自 ChatGPT 对话及本机几何核对，未调用付费 API。再次使用云端编程需另行配置。</div>':'')+'<p>'+new Date(a.time).toLocaleString()+' · '+(a.standalone?'单独检查':'第 '+a.page+' 页')+'</p><div class="warn">'+esc(warning)+'</div>'+
    blocks.join('')+'<p>请保存项目以保留最近一次结果。单独检查会替换本项目最近一次 AI 结果。</p><div class="aiActions">'+
    btn('again',a.fromChat?'用云端 API 重做':a.standalone?'重新检查':'修改要求')+btn('aiTxt','导出审核 TXT')+btn('adopt','采用工序','primary')+'</div>')
   $('adopt').disabled=old||!a.plan?.length
   $('adopt').onclick=()=>{if(confirm('用 AI 建议替换当前工艺草稿？')){setPlan([...a.plan],'AI 建议');changes();close()}}
   $('again').onclick=()=>compose(!!a.standalone)
   $('aiTxt').onclick=()=>{
     const body=['智工 CNC  AI 审核草稿 · 不可上机',warning,a.goal,...txt].join('\r\n')
     download(new Blob(['\ufeff'+body],{type:'text/plain'}),get().job.name+'-AI审核.txt')
   }
 }
 $('cloudConfig').onclick=hub
 return {refresh}
}
