// This panel never replaces the active workpiece, its dimensions, or the cloud input.
export function paperViewer({api,get,changePage}){
 const $=s=>document.getElementById(s)
 const panel=$('paper'),view=$('sheetView'),image=$('sheetImage'),msg=$('sheetMessage')
 let zoom=1,x=0,y=0,drag,serial=0,active='',loading=false,objectUrl='',pages=1,n=1
 function fit(){
   if(image.hidden||panel.hidden||!image.naturalWidth)return
   const w=view.clientWidth,h=view.clientHeight
   const ratio=Math.min((w-14)/image.naturalWidth,(h-14)/image.naturalHeight)*zoom
   const iw=ratio*image.naturalWidth,ih=ratio*image.naturalHeight
   const limit=(a,b)=>Math.max(0,(a-b)/2+8)
   x=Math.min(limit(iw,w),Math.max(-limit(iw,w),x))
   y=Math.min(limit(ih,h),Math.max(-limit(ih,h),y))
   Object.assign(image.style,{width:iw+'px',height:ih+'px',left:(w-iw)/2+x+'px',top:(h-ih)/2+y+'px'})
   $('sheetFit').textContent=Math.round(zoom*100)+'%'
 }
 function reset(){zoom=1;x=y=0;fit()}
 function scale(k,px=0,py=0){
   const next=Math.min(16,Math.max(.5,zoom*k))
   x=px+(x-px)*next/zoom;y=py+(y-py)*next/zoom
   zoom=next;fit()
 }
 $('sheetPlus').onclick=()=>scale(1.25)
 $('sheetMinus').onclick=()=>scale(.8)
 $('sheetFit').onclick=reset
 view.onwheel=e=>{
   e.preventDefault()
   const b=view.getBoundingClientRect()
   scale(e.deltaY<0?1.15:1/1.15,e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2)
 }
 view.onpointerdown=e=>{view.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY]}
 view.onlostpointercapture=()=>drag=null
 view.onpointermove=e=>{
   if(!drag)return
   x+=e.clientX-drag[0];y+=e.clientY-drag[1];drag=[e.clientX,e.clientY];fit()
 }
 view.ondblclick=reset
 new ResizeObserver(fit).observe(view)
 function clear(){
   serial++;active='';loading=false;drag=null;pages=n=1
   image.hidden=true;image.removeAttribute('src')
   if(objectUrl)URL.revokeObjectURL(objectUrl)
   objectUrl='';$('sheetPages').hidden=true
 }
 function controls(){
   $('sheetPages').hidden=pages<=1
   $('sheetCount').textContent=n+' / '+pages
   $('sheetPrev').disabled=n<=1;$('sheetNext').disabled=n>=pages
 }
 function turn(delta){
   const next=n+delta
   if(next<1||next>pages)return
   if(get().doc.image)changePage(next)
   else load(next)
 }
 $('sheetPrev').onclick=()=>turn(-1)
 $('sheetNext').onclick=()=>turn(1)
 async function load(page,preview){
   const {doc,job}=get(),source=job.paper||job
   page=page||(doc.image?doc.page:n)||1
   const id=source.key+'/'+page
   if(loading)return
   if(id===active){fit();return}
   active='';loading=true
   const token=++serial
   const cad=source.key.endsWith('.dxf')
   const caption=cad?'CAD 模型空间':source.filename
   $('sheetName').textContent=caption
   $('sheetName').title=source.filename+(cad?' · 转绘预览，部分字体或图元可能有差异':' · 拖动平移，双击复位')
   msg.textContent='正在读取原图…'
   image.hidden=true;$('sheetPages').hidden=true
   try{
     const data=preview||(doc.image?doc:await api('parse',{key:source.key,page,paper:true}))
     if(token!==serial)return
     if(!data.image)throw Error('请重新启动智工 CNC 后再查看原始图纸。')
     let src=data.image
     if(!cad&&!source.key.endsWith('.pdf')&&data.reduced!==false){
       const file=await api('download',{key:source.key},true)
       if(token!==serial)return
       const type=source.key.split('.').pop().replace(/^jpg$/,'jpeg')
       const blob=URL.createObjectURL(file.slice(0,file.size,'image/'+type))
       if(objectUrl)URL.revokeObjectURL(objectUrl)
       objectUrl=blob;src=blob
     }
     image.src=src
     try{await image.decode()}catch(err){
       if(token!==serial)return
       image.src=data.image;await image.decode()
     }
     if(token!==serial)return
     active=id;pages=data.pages||1;n=page
     image.hidden=false;msg.textContent='';controls();reset()
   }catch(e){
     if(token!==serial)return
     active='';msg.textContent=e.message||'原图读取失败';controls()
   }finally{if(token===serial)loading=false}
 }
 return {clear,load}
}
