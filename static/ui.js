import {connectUpdates} from './updates.js?v=091'
import {projectSidebar} from './projects.js?v=085'
import {paperViewer} from './paper.js?v=08'
import {groups,stockGroups,stockNames,format,assess,propose} from './process.js?v=08'
import {show,diagram,pauseReplay} from './view.js?v=082'
import {cloudTools} from './cloud.js?v=086'
const $=id=>document.getElementById(id), icons=()=>lucide.createIcons()
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const ico=name=>'<i data-lucide="'+name+'"></i>'
const btn=(id,title,cl='')=>'<button id="'+id+'" class="'+cl+'">'+title+'</button>'
const fields=['material','stock','stockSize','tools']
const token=document.querySelector('meta[name=zg]').content
let job={},doc={},device={},deviceRevision=null,dirty=false,busy=false,tab,tm
async function api(path,data={},binary=false){
 const r=await fetch('/'+path,{method:'POST',body:path.startsWith('upload/')?data:JSON.stringify(data),headers:{'X-ZG':token}})
 if(!r.ok)throw Error((await r.json()).error||'本地服务连接中断，请重新启动')
 return binary?r.blob():r.json()
}
function toast(s){
 clearTimeout(tm);$('toast').textContent=s;$('toast').hidden=false
 tm=setTimeout(()=>$('toast').hidden=true,3800)
}
function modal(title,html){
 $('mt').textContent=title;$('mb').innerHTML=html
 if(!$('modal').open)$('modal').showModal()
 $('modal').scrollTop=0;icons()
}
const close=()=>$('modal').close()
$('close').onclick=close
connectUpdates({$,modal,close,icons,toast,dirty:()=>dirty||busy})
function error(e){console.error(e);modal("操作未完成",'<p>'+esc(e.message||e)+'</p>'+btn("ack","知道了","primary"));$('ack').onclick=close}
window.onunhandledrejection=e=>{e.preventDefault();error(e.reason)}
async function wait(s,fn){
 if(busy)return
 close();busy=true;$('busytext').textContent=s;$('busy').hidden=false
 try{await fn()}catch(e){error(e)}finally{busy=false;$('busy').hidden=true}
}
function sync(){
 for(let f of fields)job[f]=$(f).value.trim()
}
function markDirty(){dirty=true;$("badge").textContent='未保存';$("badge").classList.add('dirty')}
function changes(){sync();markDirty();side()}
let previousSizes=new Map()
fields.forEach(f=>$(f).oninput=changes)
$('stock').oninput=()=>{
 const next=$('stock').value
 previousSizes.set(job.stock,$('stockSize').value)
 if(next!==job.stock)$('stockSize').value=previousSizes.get(next)||''
 changes()
}
function guard(){return !dirty||confirm('当前项目有未保存的修改，仍要切换图纸吗？')}
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=''}}
function title(){
 $('title').textContent=job.name
 $('source').textContent=job.filename+'　·　'+(doc.profile?'总长 '+num(doc.axial)+' mm　·　最大外径 Ø'+num(doc.diameter)+' mm':doc.size?'外包尺寸 '+doc.size.map(num).join(' × ')+' mm':doc.image?'第 '+doc.page+' / '+doc.pages+' 页':doc.layers.length+' 个图层')
 $('badge').classList.toggle('dirty',dirty)
 $('badge').textContent=dirty?'未保存':job.id?'已保存':job.demo?'示例':'新项目'
}
const num=n=>Math.round(n*1000)/1000
function fillCatalog(){
 const option=s=>'<option>'+esc(s)+'</option>'
 $('materials').innerHTML=groups.flatMap(g=>g.items).map(option).join('')
 $('stock').innerHTML=option('待确认')+stockGroups.map(([name,items])=>'<optgroup label="'+name+'">'+items.map(option).join('')+'</optgroup>').join('')
}
fillCatalog()
$('browseMat').onclick=()=>{
 modal('材料库','<section id="catalog"><input id="matQuery" aria-label="搜索材料" placeholder="搜索牌号或类别，如 40Cr、不锈钢"><div id="matTabs"></div><div id="matResults"></div><p>以图纸牌号和材质证明为准。未收录的材料可在加工设置中直接输入。</p></section>')
 let selected='全部'
 const names=['全部',...groups.map(g=>g.name)]
 $('matTabs').innerHTML=names.map((n,i)=>btn('cat'+i,n)).join('')
 function draw(){
   const key=$('matQuery').value.trim().toLowerCase().replace(/\s/g,'')
   names.forEach((n,i)=>$('cat'+i).setAttribute('aria-pressed',selected===n))
   const target=$('matResults')
   target.innerHTML=groups.map(g=>{
     if(selected!=='全部'&&selected!==g.name)return ''
     const matches=g.items.filter(s=>(g.name+s).toLowerCase().replace(/\s/g,'').includes(key))
     return matches.length?'<h3>'+g.name+'</h3><div>'+matches.map(s=>'<button aria-pressed="'+(s===job.material)+'">'+esc(s)+'</button>').join('')+'</div>':''
   }).join('')||'<p>没有匹配项，可直接在材料栏输入。</p>'
   target.scrollTop=0
 }
 names.forEach((n,i)=>$('cat'+i).onclick=()=>{selected=n;$('matQuery').value='';draw()})
 $('matQuery').oninput=()=>{selected='全部';draw()}
 $('matResults').onclick=e=>{
   if(e.target.tagName!=='BUTTON')return
   $('material').value=e.target.textContent;changes();close()
 }
 draw();$('matQuery').focus()
}
function basis(){
 return JSON.stringify([job.key,doc.page||1,doc.selected||'',...fields.map(k=>job[k]),device.type||'',device.system||'1',device.model||''])
}
function setPlan(steps,source='手动编辑'){
 job.plan=steps?.length?steps:null
 job.planSource=job.plan?source:null
 job.planBasis=job.plan?basis():null
}
function plan(){return job.plan?.length?job.plan:propose(job,doc)}
function source(){return job.plan?.length?(job.planSource||'已有草稿'):'自动建议'}
function stale(){
 if(!job.plan?.length||job.planBasis===basis())return ''
 return (job.planBasis?'加工设置、图页或设备已变化':'原草稿缺少设置记录')+'，已保留原工序，请核对或恢复自动建议。'
}
function checks(info=assess(job,doc)){
 const list=[]
 if(!device.type||!device.system||device.system==='1')list.push('机床或系统待确认，NC 输出已锁定。')
 else list.push('设备信息仅作记录，尚无已验证的后置处理。')
 if(info.warning)info.block?list.unshift(info.text):list.push(info.text)
 if(stale())list.push(stale())
 if(job.device&&JSON.stringify(device)!==JSON.stringify(job.device))list.push('当前设备信息与保存时不同，请重新确认。')
 if(!job.material)list.push('材料未填写。')
 if(!job.tools)list.push('刀具与刀号待确认。')
 return [...list,...doc.notes,'未校验刀柄、夹具、行程或碰撞。轮廓回放不能验证上机安全。']
}
function side(){
 $('machine').textContent='系统 '+(device.system||'1')+((!device.system||device.system==='1')?' · 占位':' · 仅记录')
 const spec=format(job.stock),info=assess(job,doc)
 $('specLabel').textContent=spec.label
 $('stockSize').placeholder=(spec.type==='free'?'':'如 ')+spec.example
 $('stockInfo').hidden=!job.stockSize
 $('stockInfo').className=info.warning?'attention':''
 $('stockInfo').textContent=info.text
 $('planSource').textContent=source()
 $('planChange').hidden=!stale();$('planChange').textContent=stale()
 const steps=plan()
 $('sequence').innerHTML=steps.map((s,i)=>{
   const cut=s.indexOf(' · ')
   const text=!job.plan?.length&&cut>0?'<strong>'+esc(s.slice(0,cut))+'</strong>'+esc(s.slice(cut+3)):esc(s)
   return '<div class="step"><b>'+(i+1)+'</b><span>'+text+'</span></div>'
 }).join('')
 $('warningText').textContent=checks(info)[0]
 if(tab==='check')$('detail').innerHTML=checkList(info)
}
function buttons(holder,items,active,callback){
 $(holder).innerHTML=items.map(([k,n,i])=>btn(holder+k,(i?ico(i):'')+n,k===active?'on':'')).join('')
 items.forEach(([k])=>{
   const control=$(holder+k)
   control.setAttribute('aria-pressed',String(k===active))
   control.onclick=()=>{
     const restoreFocus=control.matches(':focus-visible')
     callback(k)
     if(restoreFocus)$(holder+k)?.focus({preventScroll:true})
   }
 })
 icons()
}
const paper=paperViewer({api,get:()=>({doc,job}),changePage:page=>reparse({page,ocr:false})})
let baseMode='',paperOnly=false,paired=false
function layout(preview){
 const hasPaper=!!(doc.image||doc.paths||job.paper)
 const modes=[]
 if(doc.profile||doc.mesh)modes.push(['model','三维模型','box'])
 if(hasPaper)modes.push(['original','原始图纸','file-image'])
 if(doc.paths)modes.push(['flat','二维线框','drafting-compass'])
 if(doc.profile)modes.push(['replay','轮廓回放','play-circle'])
 buttons('modes',modes,paperOnly?'original':baseMode,view)
 $('paper').hidden=!paperOnly&&!paired
 $('views').className=paperOnly?'paperOnly':paired?'paired':''
 $('stage').inert=paperOnly
 $('compare').hidden=!hasPaper||!!doc.image
 $('compare').setAttribute('aria-pressed',String(paired))
 $('compare').classList.toggle('active',paired)
 $('labels').hidden=paperOnly||!doc.profile
 $('attachPaper').hidden=!!doc.image
 $('attachPaper').querySelector('span').textContent=job.paper?'管理图纸':'关联图纸'
 $('attachPaper').title=job.paper?'管理已关联的原图':'将另一张图纸与当前模型一起查看'
 if(!$('paper').hidden)paper.load(undefined,preview)
}
function view(k){
 if(!k){
   paper.clear()
   baseMode=doc.profile||doc.mesh?'model':'flat'
   paperOnly=!!doc.image
   paired=!!job.paper&&!doc.image
 }else if(k==='original'){
   if(baseMode==='replay')pauseReplay()
   paperOnly=true;paired=false;layout();return
 }else{
   paperOnly=false
   if(k===baseMode){layout();return}
   baseMode=k
 }
 layout()
 try{show(doc,baseMode);$('labels').hidden=paperOnly||!doc.profile}catch(e){
   if(baseMode==='model'&&doc.paths){view('flat');toast('三维显示不可用，已切换至二维视图')}
   else error(Error('无法绘制模型，请检查浏览器的 WebGL 支持。'+e.message))
 }
}
$('compare').onclick=()=>{paired=!paired;paperOnly=false;layout()}
$('attachPaper').onclick=()=>{
 if(!job.paper){$('paperFile').click();return}
 modal('管理原始图纸','<p>'+esc(job.paper.filename)+'</p><p>关联图纸在本机显示。更换或解除关联不会修改模型、工序或删除原文件。保存项目后生效。</p><div class="row">'+btn('replacePaper','更换图纸','primary')+btn('removePaper','解除关联')+'</div>')
 $('replacePaper').onclick=()=>{close();$('paperFile').click()}
 $('removePaper').onclick=()=>{
   delete job.paper;paper.clear();paperOnly=paired=false;layout();changes();close()
 }
}
$('paperFile').onchange=e=>{
 const file=e.target.files[0];e.target.value=''
 if(!file)return
 wait('正在关联原图…',async()=>{
   if(!/\.(pdf|png|jpe?g|bmp|webp|dxf|dwg)$/i.test(file.name))throw Error('请选图片、PDF、DXF 或 DWG。')
   const key=await uploadFile(file)
   const preview=await api('parse',{key,paper:true})
   if(!preview.image)throw Error('无法预览，请从桌面重新打开软件并重试。')
   job.paper={key,filename:file.name}
   paper.clear();paperOnly=false;paired=true;layout(preview);changes()
   toast('原图已关联，请保存项目。关联图纸仅在本机对照。')
 })
}
function table(head,rows){
 return '<table><thead><tr>'+head.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map((r,i)=>'<tr><td>'+String(i+1).padStart(2,'0')+'</td>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
}
function outline(){
 return doc.profile.map(([x,y],i,a)=>[!i?'轮廓起点':x===a[i-1][0]?'径向线段':y===a[i-1][1]?'轴向线段':'斜线段',num(x),num(y),num(2*y)])
}
function feature(){
 if(doc.profile)return table(['序号','特征类型','直径 Ø','长度','距右端面'],doc.steps.map(s=>[s.kind,s.d1===s.d2?s.d1:s.d1+' → '+s.d2,s.length,s.start]))
 if(doc.size)return table(['序号','模型信息','数值'],[['外包尺寸 X / Y / Z',doc.size.map(num).join(' × ')],['曲面数',doc.faces],['预览三角面',doc.triangles]])
 let [x,y,u,v]=doc.bounds
 return table(['序号','图形信息','数据'],[['图形范围（含辅助线）',num(u-x)+' × '+num(v-y)],['离散线长合计',doc.distance],...Object.entries(doc.counts),...doc.circles.map(([x,y,d])=>['圆 Ø'+d,'中心 ('+x+', '+y+')'])])
}
function checkList(info){return '<div class="pad">'+checks(info).map(s=>'<p>•　'+esc(s)+'</p>').join('')+'</div>'}
function detail(k){
 let tabs=[]
 if(!doc.image)tabs.push(['feature',doc.profile?'特征尺寸':'图形信息'])
 if(doc.profile)tabs.push(['draft','程序草稿'])
 if(doc.paths)tabs.push(['layers','图层'])
 if(!doc.mesh)tabs.push(['texts',doc.image?'图纸识别':'图纸文字'])
 tabs.push(['check','核对清单'])
 tab=k||tabs[0][0]
 buttons('detailtabs',tabs,tab,detail)
 $('units').textContent=doc.unit==='未确认'?'':'单位 '+doc.unit
 let d=$('detail');d.scrollTop=0
 if(tab==='feature')d.innerHTML=feature()
 if(tab==='draft')d.innerHTML='<div class="pad"><p class="warn">仅列示设计坐标。横坐标按原图，纵坐标为半径。尚未计入刀具补偿、进退刀与装夹。</p></div>'+table(['行','轮廓要素','图纸横坐标','半径','直径'],outline())
 if(tab==='layers'){
  d.innerHTML='<div class="pad"><p>仅当横轴为轴向、Y=0 是中心线、纵坐标是半径时，才可指定外轮廓图层。支持开放直线折线或相连直线。</p><div class="row"><select id="layer">'+doc.layers.map(l=>'<option '+(l===doc.selected?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select>'+btn('rebuild','按此层预览旋转体')+'</div><p>'+esc(doc.notes.join(' '))+'</p></div>'
  $('rebuild').onclick=()=>{if(confirm('确认所选图层为毫米制外轮廓，水平轴 Y=0，纵坐标为半径？将重新生成工艺草稿。'))reparse({layer:$('layer').value,plan:null,planBasis:null,planSource:null})}
 }
 if(tab==='texts'){
  d.innerHTML='<div class="pad">'+(doc.image?'<div class="row">'+btn('ocr',ico('scan-text')+'本地文字识别','primary')+(doc.pages>1?btn('prev','上一页')+btn('next','下一页'):'')+'</div>':'')+'<p>'+(doc.ocr?'OCR 结果需要对照原图核实。':'读取到 '+doc.texts.length+' 条文字。')+'</p><textarea readonly placeholder="暂无文字">'+esc(doc.texts.join('\n'))+'</textarea></div>'
  if(doc.image){
   $('ocr').onclick=()=>reparse({ocr:true})
   if(doc.pages>1){$('prev').disabled=doc.page===1;$('next').disabled=doc.page===doc.pages;$('prev').onclick=()=>reparse({page:doc.page-1,ocr:false});$('next').onclick=()=>reparse({page:doc.page+1,ocr:false})}
  }
 }
 if(tab==='check')d.innerHTML=checkList()
 icons()
}
async function openJob(j,modified=false){
 const parsed=await api('parse',{key:j.key,page:j.page,layer:j.layer,ocr:j.ocr})
 job=j;doc=parsed;dirty=modified;previousSizes=new Map()
 fields.forEach(f=>$(f).value=job[f]||(f==='stock'?'待确认':''))
 sync();title();view();detail();side()
 cloud.refresh();projects.markCurrent()
 $('reply').textContent=doc.profile?'识别出 '+doc.steps.length+' 段轴向特征。可以问我“零件尺寸”，或修改材料。':'试试“检查图纸”或“材料改成45号钢”。'
 if(j.layer&&!parsed.profile){detail('layers');toast('未识别出可旋转轮廓，请查看图层提示。')}
}
function reparse(extra){wait(extra.ocr?'正在本地识别文字…':'正在重新解析…',()=>openJob({...job,...extra},true))}
async function sample(){
 let {key}=await api('sample')
 await openJob({key,demo:true,filename:'step_shaft_sample.dxf',name:'阶梯轴样件',stock:'圆棒'})
}
async function uploadFile(file){
  let ext=file.name.split('.').pop().toLowerCase(),data=file
  if(file.size>40*1024*1024)throw Error('单个文件不能超过 40 MB')
  if(ext==='dwg'){
   try{
    const input=await file.arrayBuffer()
    data=await new Promise((resolve,reject)=>{
      const worker=new Worker('./dwg-worker.js',{type:'module'})
      const done=v=>{clearTimeout(timer);worker.terminate();resolve(v)}
      const timer=setTimeout(()=>done(null),40000)
      worker.onmessage=ev=>done(ev.data);worker.onerror=()=>done(null)
      worker.postMessage(input,[input])
    })
    if(!data?.length)throw Error('DWG 转换失败')
    ext='dxf'
   }catch(e){throw Error('当前 DWG 无法转换，请在 CAD 中另存为 DXF 后导入。')}
  }
  return (await api('upload/'+ext,data)).key
}
async function load(file){
 if(!file||!guard())return
 await wait('正在本地解析图纸…',async()=>{
  const key=await uploadFile(file)
  await openJob({key,name:file.name.replace(/\.[^.]+$/,''),filename:file.name},true)
 })
}
$('import').onclick=()=>$('upload').click()
$('upload').onchange=e=>{load(e.target.files[0]);e.target.value=''}
window.ondragover=e=>{e.preventDefault();if(!busy)document.body.classList.add('drag')}
window.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('drag')}
window.ondrop=e=>{e.preventDefault();document.body.classList.remove('drag');if(!busy)load(e.dataTransfer.files[0])}
const projects=projectSidebar({
 api,wait,guard,sample,openJob,current:()=>job.id,isBusy:()=>busy,
 onRemove(){delete job.id;delete job.revision;dirty=true;title()}
})
const input=(id,name,v='')=>'<label>'+name+'<input id="'+id+'" value="'+esc(v)+'" maxlength="140"></label>'
function editName(save){
 modal(save?'保存到项目记录':'重命名项目',input('newname','项目名称',job.name)+(job.id&&save?'<p>保存将更新本地记录，也可另存为新项目。</p>'+btn('copy','另存为'):'')+btn('done',save?'保存':'确定','primary'))
 async function apply(copy){
  if(!$('newname').value.trim())return
  const name=$('newname').value.trim()
  if(!save){job.name=name;dirty=true;close();title();return}
  await wait('正在保存项目…',async()=>{
    sync()
    const {revision,...fields}=job
    const data={...fields,name,id:null,device:{...device}}
    const result=await api('save',{kind:'job',id:copy?null:job.id,expected:copy?null:revision??null,name,data})
    job.name=name;job.id=result.id;job.revision=result.updated;job.device=data.device
    dirty=false;toast('项目已保存到本机');title();side();await projects.afterSave()
  })
 }
 $('done').onclick=()=>apply(false)
 if($('copy'))$('copy').onclick=()=>apply(true)
}
$('rename').onclick=()=>editName(false);$('save').onclick=()=>editName(true)
$('editplan').onclick=()=>{
 const initial=plan()
 modal('编辑工艺草稿','<section id="procEditor"><div class="row"><span class="tag" id="origin"></span>'+btn('switchEdit','批量编辑','link')+'</div><p id="editNotice"></p><div id="procRows"></div><textarea id="ed" aria-label="每行一道工序" hidden></textarea>'+btn('addRow',ico('plus')+'添加工序')+'<div class="planFoot">'+btn('auto','恢复自动建议','link')+btn('apply','应用','primary')+'</div></section>')
 let lines=[...initial],batch=false,auto=false
 const read=()=>batch?$('ed').value.split('\n'):[...$('procRows').querySelectorAll('textarea')].map(x=>x.value)
 function draw(){
   $('origin').textContent=auto?'自动建议预览':source()
   $('editNotice').textContent=(auto?'应用后会随加工设置更新。':stale())+(batch?'每行一道工序。':'可调整顺序、修改或删除，点击应用后生效。')
   $('ed').hidden=!batch;$('procRows').hidden=batch;$('addRow').hidden=batch
   $('switchEdit').textContent=batch?'逐行编辑':'批量编辑'
   if(batch){$('ed').value=lines.join('\n');return}
   const act=(k,name,icon,disabled)=>'<button class="bare" data-move="'+k+'" aria-label="'+name+'" title="'+name+'" '+(disabled?'disabled':'')+'>'+ico(icon)+'</button>'
   $('procRows').innerHTML=lines.map((s,i)=>'<div class="procLine"><b>'+String(i+1).padStart(2,'0')+'</b><textarea aria-label="工序 '+(i+1)+'" rows="2">'+esc(s)+'</textarea>'+act(-1,'上移','arrow-up',!i)+act(1,'下移','arrow-down',i===lines.length-1)+act(0,'删除','trash-2')+'</div>').join('')
   icons()
 }
 function focus(i){$('procRows').querySelectorAll('textarea')[i]?.focus()}
 $('switchEdit').onclick=()=>{lines=read();batch=!batch;draw()}
 $('addRow').onclick=()=>{lines=[...read(),''];draw();focus(lines.length-1)}
 $('procRows').onclick=e=>{
   const b=e.target.closest('button')
   if(!b)return
   const n=Number(b.dataset.move),i=[...$('procRows').children].indexOf(b.parentElement)
   lines=read()
   if(n)[lines[i],lines[i+n]]=[lines[i+n],lines[i]]
   else lines.splice(i,1)
   draw();focus(n?i+n:Math.min(i,lines.length-1))
 }
 $('auto').onclick=()=>{
   if(JSON.stringify(read())!==JSON.stringify(initial)&&!confirm('放弃本次编辑并预览自动建议？'))return
   auto=true;lines=propose(job,doc);draw()
 }
 $('apply').onclick=()=>{
   const next=read().map(s=>s.trim()).filter(Boolean)
   if(!next.length){$('editNotice').textContent='请添加工序或恢复自动建议。';return}
   if(JSON.stringify(next)===JSON.stringify(propose(job,doc))&&(auto||!job.plan?.length))setPlan(null)
   else if(JSON.stringify(next)!==JSON.stringify(initial)||stale())setPlan(next)
   else {close();return}
   changes();close()
 }
 draw()
}
$('machine').onclick=$('config').onclick=()=>{
 modal('设备设置',input('type','机床类型',device.type)+input('system','数控系统（1 为占位值）',device.system||'1')+input('model','设备型号',device.model)+'<p class="warn">仅记录设备信息，填写型号不会解锁上机代码。</p>'+btn('deviceSave','保存设置','primary'))
 $('deviceSave').onclick=async()=>{
   const next={type:$('type').value.trim(),system:$('system').value.trim()||'1',model:$('model').value.trim()}
   await wait('正在保存设备…',async()=>{
     const result=await api('save',{name:'设备',kind:'machine',data:next,expected:deviceRevision})
     device=next;deviceRevision=result.updated;side()
   })
 }
}
function note(row){
 let n=row?.data||job
 modal(row?'编辑加工经验':'新增加工经验',input('nName','经验名称',row?.name||job.name)+input('nMat','材料',n.material)+input('nTools','可用刀具',n.tools)+'<label>工序、参数记录和注意事项<textarea id="nText">'+esc(n.text||plan().join('\n'))+'</textarea></label><label>已验证程序原文（仅作备忘，可留空）<textarea id="nRef">'+esc(n.ref)+'</textarea></label>'+btn('noteSave','保存到经验库','primary'))
 $('noteSave').onclick=async()=>{
   const payload={id:row?.id,expected:row?.updated??null,kind:'note',name:$('nName').value,data:{material:$('nMat').value,tools:$('nTools').value,text:$('nText').value,ref:$('nRef').value}}
   if(!payload.name.trim()){ $('nName').focus();return }
   const button=$('noteSave')
   button.disabled=true
   try{await api('save',payload);if(button.isConnected)await notesLibrary()}
   catch(e){toast(e.message)}finally{button.disabled=false}
 }
}
async function notesLibrary(){
 const rows=(await api('list',{kind:'note'})).filter(r=>r.kind==='note')
 modal('个人经验库','<div class="row"><input id="find" placeholder="搜索名称、材料">'+btn('newNote','新增经验','primary')+'</div><div id="list"></div><p>应用时仅复制材料和刀具，程序原文只供查询。</p>')
 $('newNote').onclick=()=>note()
 function fill(){
  const term=$('find').value.toLowerCase()
  $('list').innerHTML=rows.map((r,i)=>(r.name+' '+(r.data.material||'')).toLowerCase().includes(term)?'<div class="record"><div><b>'+esc(r.name)+'</b><p>'+esc(r.data.material)+' · '+new Date(r.updated).toLocaleDateString()+'</p></div>'+btn('noteOpen'+i,'查看')+btn('use'+i,'应用')+btn('noteDel'+i,ico('trash-2'),'bare')+'</div>':'').join('')||'<p>暂无匹配记录</p>'
  rows.forEach((r,i)=>{
   if(!$('noteOpen'+i))return
   $('noteOpen'+i).onclick=()=>note(r)
   $('use'+i).onclick=()=>{for(let k of ['material','tools'])$(k).value=r.data[k]||'';changes();close()}
   $('noteDel'+i).onclick=async()=>{if(!confirm('删除记录“'+r.name+'”？'))return
     await api('delete',{id:r.id,expected:r.updated});await notesLibrary()}
  });icons()
 }
 if(job.material&&rows.some(r=>r.data.material===job.material))$('find').value=job.material
 $('find').oninput=fill;fill()
}
$('library').onclick=notesLibrary
function download(blob,name){
 let url=URL.createObjectURL(blob),a=document.createElement('a')
 a.href=url;a.download=name.replace(/[<>:"/\\|?*]/g,'_');a.click();setTimeout(()=>URL.revokeObjectURL(url),20000)
}
function summary(){
 return doc.profile?'总长 '+num(doc.axial)+' mm，最大外径 Ø'+num(doc.diameter)+' mm。':doc.size?'外包尺寸 '+doc.size.map(num).join(' × ')+' mm。':doc.image?'当前图纸只能提取文字，尺寸需要人工核对。':'线框范围 '+num(doc.bounds[2]-doc.bounds[0])+' × '+num(doc.bounds[3]-doc.bounds[1])+' '+doc.unit+'，含辅助线。'
}
$('export').onclick=()=>{
 modal('导出审核资料','<div class="stack">'+btn('report',ico('file-text')+'工艺审核单（TXT）')+btn('json',ico('file-json')+'图纸特征与工序（JSON）')+(doc.profile?btn('step',ico('box')+'旋转模型（STEP，可用 FreeCAD 打开）'):'')+btn('orig',ico('download')+(/\.dwg$/i.test(job.filename)?'转换后的 DXF':'导入文件'))+'</div><p class="warn">机床程序输出未开放。导出的几何模型和工序需要人工审核。</p>')
 const meta={项目:job.name,文件:job.filename,当前设备:device,材料:job.material,毛坯:job.stock,毛坯尺寸:job.stockSize,尺寸顺序:format(job.stock).label,毛坯核对:assess(job,doc).text,刀具:job.tools,尺寸:summary(),特征:doc.steps||doc.circles||doc.size,图纸文字:doc.texts,工序来源:source(),工艺草稿:plan(),待核对:checks()}
 $('report').onclick=()=>{download(new Blob(['\ufeff智工 CNC  工艺审核单（不可上机）\r\n\r\n'+Object.entries(meta).map(([k,v])=>k+'　'+(Array.isArray(v)?v.map(x=>typeof x==='object'?JSON.stringify(x):x).join('\r\n      '):typeof v==='object'?JSON.stringify(v):v||'待确认')).join('\r\n')],{type:'text/plain'}),job.name+'-审核单.txt');close()}
 $('json').onclick=()=>{download(new Blob([JSON.stringify(meta,null,2)],{type:'application/json'}),job.name+'-审核.json');close()}
 $('orig').onclick=async()=>{download(await api('download',{key:job.key},true),job.filename.replace(/\.dwg$/i,'.dxf'));close()}
 if(doc.profile){
  meta['程序草稿（仅轮廓，不可上机）']=['要素 / 图纸横坐标 / 半径 / 直径',...outline().map(row=>row.join(' / '))]
  $('step').onclick=()=>wait('正在构造并校验旋转实体…',async()=>download(await api('parse',{key:job.key,step:true,layer:job.layer},true),job.name+'-预览.step'))
 }
}
const examples=['零件尺寸','检查图纸','材料改成45号钢','毛坯改成圆棒 Φ50 × 90','毛坯改成圆管 Φ60 × Φ16 × 90','刀具改成1号外圆刀','添加工序 复核外径','查看工序']
$('help').onclick=()=>{
 modal('本地指令','<p>支持以下固定句式，可自行替换数值。助手不连接云端大模型。</p><div class="stack">'+examples.map((s,i)=>btn('ex'+i,s)).join('')+'</div>')
 examples.forEach((s,i)=>$('ex'+i).onclick=()=>{close();$('ask').value=s;$('ask').focus()})
}
$('talk').onsubmit=e=>{
 e.preventDefault()
 let s=$('ask').value.trim(),v='暂不支持这句话，请查看指令示例。'
 if(!s)return
 let m=s.match(/^(?:把)?(材料|毛坯|刀具|添加工序)\s*(?:改成|改为|设为|设置为|是|为|[：:])?\s*(.+)$/)
 if(m){
  if(m[1]==='添加工序')setPlan([...plan(),m[2]])
  else if(m[1]==='毛坯'){
    const spec=m[2].trim(),name=stockNames.find(n=>spec.startsWith(n))
    if(name&&name!==job.stock){
      previousSizes.set(job.stock,job.stockSize)
      $('stock').value=name
    }
    const size=spec.slice(name?.length||0).trim()
    $('stockSize').value=size||(name===job.stock?job.stockSize:previousSizes.get(name)||'')
  }else $(m[1]==='材料'?'material':'tools').value=m[2]
  changes();v='已更新'+m[1].replace('添加','')+'，请核对后保存。'
 }else if(/检查|核对/.test(s)){detail('check');v=checks()[0]+' 详见核对清单。'}
 else if(/尺寸|多长|直径/.test(s))v=summary()
 else if(/工序|工艺/.test(s))v=plan().join(' → ')
 $('reply').textContent=v;$('ask').value=''
}
const cloud=cloudTools({api,wait,modal,close,esc,btn,sync,diagram,download,changes,markDirty,setPlan,icons,get:()=>({job,doc,device})})
icons()
setInterval(()=>api('ping').catch(()=>{}),60000)
await wait('正在打开本地工作台…',async()=>{
 const project=new URLSearchParams(location.search).get('project')
 const saved=await api('list',{boot:true,id:project})
 const machine=saved.find(r=>r.kind==='machine')
 device=machine?.data||{system:'1'}
 deviceRevision=machine?.updated??null
 const entry=project&&saved.find(r=>r.kind==='job'&&r.id===project)
 if(entry)await openJob({...entry.data,id:entry.id,revision:entry.updated})
 else await sample()
})
