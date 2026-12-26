// Keep only summaries here. Opening a project always fetches its latest revision.
export function projectSidebar({api,wait,guard,sample,openJob,current,onRemove,isBusy}){
 const $=id=>document.getElementById(id)
 const panel=$('projectPanel'),toggle=$('openProjects'),query=$('projectQuery'),list=$('projectList')
 const narrow=matchMedia('(max-width:759px)')
 const workspace=document.querySelector('.workspace')
 const folder=lucide.createElement(lucide.icons.Folder),trash=lucide.createElement(lucide.icons.Trash2)
 let items=[],request=0
 const header=document.querySelector('header')
 new ResizeObserver(()=>document.body.style.setProperty('--bar-height',header.offsetHeight+'px')).observe(header)

 // Desktop always starts open. Keep the preferred width separate from the
 // displayed one so shrinking the window does not overwrite a wider setting.
 const divider=$('projectDivider'),key='zg.projectRailWidth'
 const minimum=176
 let preferred=null,collapsed=false,drag=null,frame=0
 try{
   const stored=Number(localStorage.getItem(key))
   if(stored>=minimum&&stored<=420)preferred=stored
 }catch{}
 function maximum(){
   return Math.min(420,Math.floor(innerWidth*.4),innerWidth-540)
 }
 function clamp(width){
   return Math.max(minimum,Math.min(maximum(),Math.round(width)))
 }
 function setWidth(value){
   if(narrow.matches)return
   const width=value===null?Math.min(252,Math.max(184,innerWidth*.16)):clamp(value)
   document.body.style.setProperty('--rail-width',width+'px')
   divider.setAttribute('aria-valuemin',minimum)
   divider.setAttribute('aria-valuemax',maximum())
   divider.setAttribute('aria-valuenow',Math.round(width))
   divider.setAttribute('aria-valuetext',Math.round(width)+' 像素')
 }
 function saveWidth(value){
   preferred=value===null?null:clamp(value)
   setWidth(preferred)
   try{
     if(preferred===null)localStorage.removeItem(key)
     else localStorage.setItem(key,String(preferred))
   }catch{}
 }
 function finishDrag(commit){
   if(!drag)return
   const {id,width}=drag
   drag=null
   cancelAnimationFrame(frame);frame=0
   document.body.classList.remove('sizingRail')
   if(divider.hasPointerCapture(id))divider.releasePointerCapture(id)
   if(commit&&width!==null)saveWidth(width)
   else setWidth(preferred)
 }
 divider.onpointerdown=e=>{
   if(narrow.matches||drag||e.button!==0||!e.isPrimary)return
   e.preventDefault()
   divider.setPointerCapture(e.pointerId)
   drag={id:e.pointerId,start:e.clientX,base:panel.getBoundingClientRect().width,width:null}
   document.body.classList.add('sizingRail')
 }
 divider.onpointermove=e=>{
   if(drag?.id!==e.pointerId)return
   drag.width=drag.base+e.clientX-drag.start
   if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(drag)setWidth(drag.width)})
 }
 divider.onpointerup=e=>{if(drag?.id===e.pointerId)finishDrag(true)}
 divider.onlostpointercapture=divider.onpointercancel=e=>{if(drag?.id===e.pointerId)finishDrag(false)}
 divider.ondblclick=()=>saveWidth(null)
 divider.onkeydown=e=>{
   const width=panel.getBoundingClientRect().width,step=e.shiftKey?32:8
   const values={ArrowLeft:width-step,ArrowRight:width+step,Home:minimum,End:maximum()}
   if(!Object.hasOwn(values,e.key))return
   e.preventDefault()
   saveWidth(values[e.key])
 }
 window.addEventListener('blur',()=>finishDrag(false))
 window.addEventListener('resize',()=>{finishDrag(false);setWidth(preferred)})

 function layout(overlay=false){
   const drawer=narrow.matches&&overlay
   panel.hidden=narrow.matches?!drawer:collapsed
   $('projectShade').hidden=!drawer
   workspace.inert=drawer
   toggle.setAttribute('aria-expanded',String(!panel.hidden))
   toggle.title=panel.hidden?'展开项目侧栏':'收起项目侧栏'
   toggle.setAttribute('aria-label',toggle.title)
   document.body.classList.toggle('railClosed',collapsed&&!narrow.matches)
   document.body.classList.toggle('projectOverlay',drawer)
   if(panel.hidden){
     ++request
     list.removeAttribute('aria-busy')
   }
 }
 function hide(restore=true){
   if(panel.hidden)return
   finishDrag(false)
   if(!narrow.matches)collapsed=true
   layout()
   if(restore)toggle.focus({preventScroll:true})
 }
 function show(keyboard){
   if(!narrow.matches)collapsed=false
   layout(true)
   if(keyboard)query.focus({preventScroll:true})
   else if(narrow.matches)$('collapseProjects').focus({preventScroll:true})
   refresh()
 }
 function markCurrent(){
   if(panel.hidden)return
   for(const entry of list.querySelectorAll('.projectEntry')){
     const button=entry.querySelector('.projectOpen')
     if(entry.dataset.id===current())button.setAttribute('aria-current','true')
     else button.removeAttribute('aria-current')
   }
 }
 function filter(){
   const value=query.value.trim().toLowerCase()
   let count=0
   for(const section of list.children){
     let visible=0
     for(const entry of section.querySelectorAll('.projectEntry')){
       entry.hidden=!entry.dataset.match.includes(value)
       if(!entry.hidden)visible++
     }
     section.hidden=!visible
     count+=visible
   }
   $('projectNotice').textContent=count?'':items.length?'没有匹配的项目，试试其他名称或材料。':'还没有项目。点击工作台的「保存项目」后，项目会显示在这里。'
   $('projectCount').textContent=(value?count+' / ':'')+items.length+' 个项目'
 }
 function render(){
   const focused=document.activeElement
   const focusId=focused.closest('.projectEntry')?.dataset.id
   const now=new Date(),day=new Date(now.getFullYear(),now.getMonth(),now.getDate())
   const since=n=>new Date(day.getFullYear(),day.getMonth(),day.getDate()-n).getTime()
   const yesterday=since(1),week=since(6)
   const date=new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric'})
   const clock=new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
   const fragment=document.createDocumentFragment()
   let section,group
   items.forEach((item,i)=>{
     const t=new Date(item.updated)
     const label=t>=day?'今天':t>=yesterday?'昨天':t>=week?'最近 7 天':'更早'
     if(group!==label){
       group=label
       section=document.createElement('section')
       const heading=document.createElement('h3')
       heading.textContent=label
       section.append(heading)
       fragment.append(section)
     }
     const material=String(item.data.material||'').trim()
     const entry=document.createElement('div')
     entry.className='projectEntry'
     entry.dataset.id=item.id
     entry.dataset.match=(item.name+' '+material).toLowerCase()
     entry.innerHTML='<button class="projectOpen"><span><b></b><small></small></span></button><button class="projectDelete bare"></button>'
     const [open,remove]=entry.children
     open.id='open'+i
     open.prepend(folder.cloneNode(true))
     open.title=item.name+' · '+t.toLocaleString()
     open.querySelector('b').textContent=item.name
     const stamp=t>=day?clock.format(t):t.getFullYear()===now.getFullYear()?date.format(t):t.toLocaleDateString()
     open.querySelector('small').textContent=[material,stamp].filter(Boolean).join(' · ')
     remove.id='del'+i
     remove.append(trash.cloneNode(true))
     remove.title='删除项目记录'
     remove.setAttribute('aria-label','删除项目 '+item.name)
     open.onclick=()=>restore(item)
     remove.onclick=()=>discard(item)
     section.append(entry)
   })
   list.replaceChildren(fragment)
   markCurrent()
   filter()
   if(focusId){
     const index=items.findIndex(item=>item.id===focusId)
     const next=$(focused.classList.contains('projectDelete')?'del'+index:'open'+index)
     const target=next||query
     target.focus({preventScroll:true})
   }
 }
 async function refresh(){
   if(panel.hidden)return
   const serial=++request
   list.setAttribute('aria-busy','true')
   try{
     const result=await api('list',{kind:'job',summary:true})
     if(serial!==request)return
     items=result.filter(r=>r.kind==='job')
     render()
   }catch(e){
     if(serial!==request)return
     $('projectNotice').textContent='刷新失败，请重试。'+e.message
   }finally{
     if(serial===request)list.removeAttribute('aria-busy')
   }
 }
 function restore(item){
   if(isBusy()||!guard())return
   wait(item?'正在恢复项目…':'正在打开样件…',async()=>{
     if(item){
       const latest=(await api('list',{id:item.id})).find(r=>r.kind==='job'&&r.id===item.id)
       if(!latest){refresh();throw Error('这条项目记录已被删除。')}
       await openJob({...latest.data,id:item.id,revision:latest.updated})
       if(latest.updated!==item.updated)refresh()
     }else await sample()
     if(narrow.matches)hide()
     window.scrollTo(0,0)
   })
 }
 function discard(item){
   if(isBusy()||!confirm('删除项目记录“'+item.name+'”？本地图纸缓存会保留。'))return
   wait('正在删除项目记录…',async()=>{
     try{
       await api('delete',{id:item.id,expected:item.updated})
       if(current()===item.id)onRemove()
     }finally{await refresh()}
   })
 }
 toggle.onclick=e=>panel.hidden?show(e.detail===0):hide()
 $('collapseProjects').onclick=() => hide()
 $('projectShade').onclick=() => hide()
 $('refreshProjects').onclick=refresh
 $('demo').onclick=()=>restore(null)
 query.oninput=()=>{filter();$('projectScroll').scrollTop=0}
 $('home').onclick=()=>{if(narrow.matches)hide(false);window.scrollTo(0,0)}
 function adapt(){
   finishDrag(false)
   setWidth(preferred)
   const inPanel=panel.contains(document.activeElement)
   layout()
   if(inPanel&&panel.hidden)toggle.focus({preventScroll:true})
   if(!panel.hidden)refresh()
 }
 narrow.addEventListener('change',adapt)
 adapt()
 window.addEventListener('focus',()=>{
   if(!panel.hidden&&!isBusy()&&!$('modal').open)refresh()
 })
 document.addEventListener('keydown',event=>{
   if(event.key==='Escape'&&drag){event.preventDefault();finishDrag(false);return}
   if(event.key==='Escape'&&narrow.matches&&!event.isComposing&&!panel.hidden&&!$('modal').open&&!document.fullscreenElement&&!isBusy()){
     event.preventDefault()
     hide()
   }
 })
 async function afterSave(){
   query.value=''
   $('projectScroll').scrollTop=0
   await refresh()
 }
 return {afterSave,markCurrent}
}
