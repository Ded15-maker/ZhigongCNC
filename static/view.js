import * as T from './three.module.js'
const el=id=>document.getElementById(id),plot=el("plot"),overlay=el("overlay")
const size=()=>[plot.clientWidth,plot.clientHeight], fmt=n=>Number(n.toFixed(3))
let mode,doc,zoom,dx,dy,yaw,pitch,renderer,camera,scene,obj,draw,drag,labels=true,raf,progress=0
let frame=0
function redrawSoon(){
 if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw?.()})
}
function decodeMesh(str){
 if(typeof Uint8Array.fromBase64==='function')return Uint8Array.fromBase64(str)
 const data=atob(str),result=new Uint8Array(data.length)
 for(let i=0;i<data.length;i++)result[i]=data.charCodeAt(i)
 return result
}
function svg(w,h,content){return '<svg viewBox="0 0 '+w+' '+h+'" xmlns="http://www.w3.org/2000/svg">'+content+'</svg>'}
const stroke=(x,y,a,b,color='var(--leader,#548ee6)')=>'<path d="M'+x+' '+y+'L'+a+' '+b+'" stroke="'+color+'" fill="none"/>'
const text=(x,y,s,color='#234255',anchor='middle')=>'<text x="'+x+'" y="'+y+'" fill="'+color+'" font-size="13" font-weight="600" text-anchor="'+anchor+'" style="paint-order:stroke;stroke:var(--halo,#f2f7fa);stroke-width:4px">'+s+'</text>'
const foil=new T.ShaderMaterial({
 uniforms:{turned:{value:false}},
 vertexShader:'varying vec3 N; varying vec3 P; void main(){N=normalMatrix*normal;P=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:`
 varying vec3 N;varying vec3 P;
 uniform bool turned;
 void main(){
 vec3 n=normalize(N);
 vec3 r=reflect(vec3(0.,0.,-1.),n);
 float u=r.y-.14*r.x;
 // Broad soft boxes and a narrow key reflection on satin steel.
 float sky=smoothstep(-.45,.60,u);
 float band=.46*exp(-pow(abs(u-.42)*6.,2.))+.26*exp(-pow(abs(u+.77)*6.,2.));
 float fres=pow(clamp(1.-abs(n.z),0.,1.),3.);
 float a=.09+.65*sky+band+.19*fres+.09*n.x;
 float grain=fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.23)))*43758.5453);
 a+=.029*(grain-.5);
 if(turned){
   // Local X is the spindle axis. Keep the finish fixed to the part during rotation.
   vec3 localN=normalize(cross(dFdx(P),dFdy(P)));
   float r=length(P.yz);
   float radialFade=1.-smoothstep(2.,4.,fwidth(r)*5.7);
   float axialFade=1.-smoothstep(2.,4.,fwidth(P.x)*15.);
   if(abs(localN.x)>.9999){
     float angle=atan(P.z,P.y+.00001);
     float sheen=.5+.5*cos(2.*angle+.9);
     a=mix(a,.36+.22*sheen+.085*pow(sheen,10.)+.04*cos(4.*angle+.3),.70);
     a+=.024*radialFade*sin(5.7*r)+.036*(grain-.5);
   }else a+=.011*axialFade*sin(P.x*15.);
 }
 vec3 col=mix(vec3(.115,.15,.205),vec3(.985,.992,1.),a);
 gl_FragColor=vec4(col,1.);
 }`,side:T.DoubleSide})
function build(){
 if(!renderer) {
  renderer=new T.WebGLRenderer({antialias:true,alpha:true})
  renderer.setPixelRatio(Math.min(2,devicePixelRatio))
 }
 plot.replaceChildren(renderer.domElement)
 camera=new T.OrthographicCamera()
 scene=new T.Scene()
 obj=new T.Group()
 scene.add(obj)
 foil.uniforms.turned.value=!!doc.profile
 let geom,span
 if(doc.profile){
   const pts=doc.profile.map(([x,y])=>new T.Vector2(y,-x))
   if(pts[0].x)pts.unshift(new T.Vector2(0,pts[0].y))
   if(pts.at(-1).x)pts.push(new T.Vector2(0,pts.at(-1).y))
   // Separate the surface normals at shoulders so that planar ends stay flat.
   const rings=pts.slice(1).flatMap((pt,i)=>[pts[i],pt])
   geom=new T.LatheGeometry(rings,160)
   const attr=geom.getAttribute('normal')
   for(let k=0;k<=160;k++)for(let i=0;i<rings.length;i+=2){
     const angle=k*Math.PI/80, dr=rings[i+1].x-rings[i].x, dz=rings[i+1].y-rings[i].y
     const n=new T.Vector3(Math.sin(angle)*dz,-dr,Math.cos(angle)*dz).normalize()
     for(let j=0;j<2;j++)attr.setXYZ(k*rings.length+i+j,n.x,n.y,n.z)
   }
   geom.rotateZ(Math.PI/2)
   span=doc.axial+doc.diameter*.48
 }else{
   const bytes=decodeMesh(doc.mesh)
   geom=new T.BufferGeometry()
   geom.setAttribute('position',new T.BufferAttribute(new Float32Array(bytes.buffer),3))
   geom.computeVertexNormals()
   span=Math.hypot(...doc.size)
 }
 geom.center()
 obj.add(new T.Mesh(geom,foil))
 if(geom.getAttribute('position').count<210000){
   const edges=new T.EdgesGeometry(geom,29)
   obj.add(new T.LineSegments(edges,new T.LineBasicMaterial({color:0x354457,transparent:true,opacity:.28})))
 }
 const shadow=document.createElement("div")
 shadow.style.cssText="position:absolute;pointer-events:none;background:radial-gradient(ellipse,#1a284c55,transparent 68%);transform-origin:center;filter:blur(9px)"
 plot.prepend(shadow)
 let lastWidth=0,lastHeight=0
 draw=()=>{
  let [w,h]=size()
  if(!w||!h)return
  if(w!==lastWidth||h!==lastHeight){renderer.setSize(w,h,false);lastWidth=w;lastHeight=h}
  const sc=zoom*Math.min(w*.78/span,h*.80/(doc.profile?doc.diameter+doc.axial*.36:span))
  const center=new T.Vector3(-dx/sc,dy/sc,0)
  camera.left=center.x-w/(2*sc);camera.right=center.x+w/(2*sc)
  camera.top=center.y+h/(2*sc);camera.bottom=center.y-h/(2*sc)
  camera.near=.001;camera.far=span*12
  camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(span*4)
  camera.lookAt(0,0,0);camera.updateProjectionMatrix()
  renderer.render(scene,camera)
  function project(x,y,z=0){
   let v=new T.Vector3(x,y,z).project(camera)
   return [(v.x+1)*w/2,(1-v.y)*h/2]
  }
  let width=span*sc*.95
  Object.assign(shadow.style,{width:width+'px',height:width*.23+'px',left:(w/2+dx-width/2)+'px',top:(h/2+dy+span*sc*.10)+'px',transform:'rotate('+Math.sin(yaw)*Math.sin(pitch)*30+'deg)'})
  let out=''
  if(labels && doc.profile && doc.steps.length<=6 && Math.cos(yaw)>.42 && w>=310){
   const mid=(doc.profile[0][0]+doc.profile.at(-1)[0])/2
   let nextX=-Infinity
   const compact=w<460
   const gap=compact?6:11
   let remaining=doc.steps.length
   for(let step of [...doc.steps].reverse()){
     remaining--
     let x=doc.profile[0][0]-step.start-step.length/2-mid
     let [a,b]=project(x,(step.d1+step.d2)/4,0)
     const caption=step.d1===step.d2?'Ø'+fmt(step.d1):fmt(step.d1)+' → '+fmt(step.d2)
     const width=Math.max(compact?34:41,caption.length*7.5+7)
     // Leave space for the remaining leaders in the side-by-side view.
     const limit=w-7-width-remaining*(34+gap)
     const preferred=a+Math.min(24,w*.03)
     const xx=Math.max(nextX,compact?Math.max(a-16,Math.min(limit,preferred)):preferred),yy=b-Math.min(44,h*.088)
     if(xx+width>w-4||xx-a>150||yy<20)continue
     nextX=xx+width+gap
     out+=stroke(a,b,xx,yy)+stroke(xx,yy,xx+width,yy)+'<circle cx="'+a+'" cy="'+b+'" r="3.2" fill="var(--point,#1477ec)" stroke="white"/>'
     out+=text(xx+width/2,yy-6,caption,'var(--dimension,#1259ae)')
   }
   let [a,b]=project(-doc.axial/2,0),[c,d]=project(doc.axial/2,0)
   let k=doc.diameter*sc*.54+22
   let angle=Math.atan2(d-b,c-a),sx=Math.sin(angle),sy=Math.cos(angle)
   let p=a-sx*k,q=b+sy*k,r=c-sx*k,s=d+sy*k
   if(Math.max(q,s)<h-10){
     out+=stroke(p,q,r,s)+stroke(p-3,q+5,p+3,q-5)+stroke(r-3,s+5,r+3,s-5)
     out+=text((p+r)/2,(q+s)/2+4,fmt(doc.axial)+' mm','var(--dimension,#1259ae)')
   }
  }
  let [x0,y0]=project(0,0)
  for(let [v,t,c] of [[[1,0,0],'X','var(--axis-x,#bb4934)'],[[0,1,0],'Y','var(--axis-y,#087b65)'],[[0,0,1],'Z','var(--axis-z,#3567b2)']]){
   let [x,y]=project(...v)
   let tx=(x-x0)/sc,ty=(y-y0)/sc
   out+=stroke(50,h-45,50+26*tx,h-45+26*ty,c)+text(50+36*tx,h-41+36*ty,t,c)
  }
  overlay.innerHTML=svg(w,h,out)
 }
}
// Cache vector paths in centred model coordinates. Keep strokes in screen pixels.
const wireCache=new WeakMap()
function wires(data){
 const old=wireCache.get(data)
 if(old)return old
 const [l,b,r,t]=data.bounds,mx=(l+r)/2,my=(b+t)/2
 const batches=[]
 let group
 for(const [name,pts] of data.paths){
   const axis=/axis|center|中心/i.test(name)
   const color=axis?'#b65a39':name===data.selected?'#146ee9':'#2b4f6b'
   if(!group||group.color!==color||group.points>=4096){
     group={color,axis,path:new Path2D(),points:0,x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity}
     batches.push(group)
   }
   for(let i=0;i<pts.length;i++){
     const x=pts[i][0]-mx,y=my-pts[i][1]
     if(i===0)group.path.moveTo(x,y)
     else group.path.lineTo(x,y)
     group.x0=Math.min(group.x0,x);group.x1=Math.max(group.x1,x)
     group.y0=Math.min(group.y0,y);group.y1=Math.max(group.y1,y)
   }
   group.points+=pts.length
 }
 wireCache.set(data,batches)
 return batches
}
function flat(){
 if(doc.image){plot.replaceChildren();return} // The paper panel owns raster and PDF rendering.
 let canvas=document.createElement("canvas")
 plot.replaceChildren(canvas)
 function redraw(){
  let [w,h]=size(),k=Math.min(devicePixelRatio,2)
  if(!w||!h)return
  if(canvas.width!==Math.round(w*k))canvas.width=Math.round(w*k)
  if(canvas.height!==Math.round(h*k))canvas.height=Math.round(h*k)
  let ctx=canvas.getContext('2d')
  ctx.setTransform(k,0,0,k,0,0);ctx.clearRect(0,0,w,h)
  ctx.setLineDash([]);ctx.translate(w/2+dx,h/2+dy)
  const replay=mode==='replay', shaft=!!doc.profile
  let [l,b,r,t]=replay?[doc.profile.at(-1)[0],-doc.diameter/2,doc.profile[0][0],doc.diameter/2]:doc.bounds
  let sc=Math.min(w*.78/Math.max(r-l,.01),h*.68/Math.max(t-b,.01))*zoom
  let X=x=>(x-(l+r)/2)*sc,Y=y=>((b+t)/2-y)*sc
  const path=(pts,c,l=1.7)=>{
   ctx.beginPath();pts.forEach(([x,y],i)=>ctx[i?'lineTo':'moveTo'](X(x),Y(y)))
   ctx.strokeStyle=c;ctx.lineWidth=l;ctx.stroke()
  }
  if(replay){
    let p=doc.profile
    let border=[...p,...p.slice().reverse().map(([x,y])=>[x,-y]),p[0]]
    path(border,'#597284');ctx.fillStyle='#8faac833';ctx.fill()
    ctx.setLineDash([6,6]);path([[l,0],[r,0]],'#93abbd',1);ctx.setLineDash([])
    let pts=doc.travel.slice(0,1+Math.floor((doc.travel.length-1)*progress/100))
    path(pts,'#096df1',3)
    let [z,x]=pts.at(-1)
    ctx.beginPath();ctx.arc(X(z),Y(x),6,0,Math.PI*2);ctx.fillStyle='#e99923';ctx.fill()
  }else{
    ctx.save()
    ctx.scale(sc,sc)
    const left=(-w/2-dx-2)/sc,right=(w/2-dx+2)/sc,top=(-h/2-dy-2)/sc,bottom=(h/2-dy+2)/sc
    for(const batch of wires(doc)){
      if(batch.x1<left||batch.x0>right||batch.y1<top||batch.y0>bottom)continue
      ctx.setLineDash(batch.axis?[7/sc,5/sc]:[])
      ctx.lineWidth=(batch.axis?1:1.65)/sc
      ctx.strokeStyle=batch.color;ctx.stroke(batch.path)
    }
    ctx.restore()
  }
  if(shaft&&labels){
   ctx.font='600 13px Segoe UI';ctx.fillStyle='#155fb6';ctx.textAlign='center'
   let nextX=-Infinity
   for(let s of [...doc.steps].reverse()){
    const x=X(doc.profile[0][0]-s.start-s.length/2),y=Y(Math.max(s.d1,s.d2)/2)
    const caption=s.d1===s.d2?'Ø'+s.d1:s.d1+' → '+s.d2
    const half=ctx.measureText(caption).width/2
    const tx=Math.max(nextX+half,x)
    if(tx+half>w/2-dx-5||tx-x>95)continue
    nextX=tx+half+12
    const narrow=s.length*sc<2*half+12
    const baseline=narrow?Math.min(y-23,Y(doc.diameter/2)-12):y-12
    if(narrow||tx!==x){
     ctx.beginPath();ctx.moveTo(x,y-2);ctx.lineTo(tx,baseline+4)
     ctx.lineWidth=1;ctx.strokeStyle='#155fb6';ctx.stroke()
    }
    ctx.fillText(caption,tx,baseline)
   }
  }
 }
 draw=redraw
}
export function pauseReplay(){if(raf)stop()}
function stop(){cancelAnimationFrame(raf);raf=null;el('play').innerHTML='<i data-lucide="play"></i>';lucide.createIcons()}
function seek(v){progress=v;el("progress").value=v;el("percent").textContent=Math.floor(v)+'%';draw?.()}
el('progress').oninput=e=>{stop();seek(+e.target.value)}
el("play").onclick=()=>{
 if(raf){stop();return}
 if(progress>=100)seek(0)
 el("play").innerHTML='<i data-lucide="pause"></i>';lucide.createIcons()
 let start=performance.now()-progress*65
 function tick(now){seek(Math.min(100,Math.max(0,(now-start)/65)));if(progress>=100)stop();else raf=requestAnimationFrame(tick)}
 raf=requestAnimationFrame(tick)
}
export function diagram(){
 draw?.()
 return plot.querySelector('canvas')
}
let cachedModel=null
export function show(data,key){
 stop();cancelAnimationFrame(frame);frame=0;doc=data;mode=key;draw=null;drag=null
 if(cachedModel&&cachedModel.data!==data){
   for(const o of obj.children){o.geometry.dispose();if(o.material!==foil)o.material.dispose()}
   scene.clear();obj=null;scene=null;cachedModel=null
   renderer.renderLists?.dispose()
 }
 overlay.innerHTML='';progress=0
 el('stage').dataset.mode=mode
 el('playback').hidden=mode!=='replay'
 el('guide').textContent=mode==='replay'?'':(mode==='model'?'拖动旋转 · 右键平移':'拖动平移')+' · 滚轮缩放'
 el('vinfo').textContent=mode==='model'?(doc.profile?'旋转体预览  /  mm':'实体预览  /  mm'):mode==='replay'?'设计轮廓回放 · 非切削仿真':doc.image?'原图预览':'线框预览  /  '+doc.unit
 el('labels').hidden=!doc.profile
 if(mode==='model'){
   if(cachedModel){
     plot.replaceChildren(...cachedModel.nodes)
     draw=cachedModel.draw
   }else{
     build()
     cachedModel={data,draw,nodes:[...plot.children]}
   }
 }else flat()
 zoom=1;dx=dy=0;yaw=.66;pitch=.42;seek(0)
}
function reset(){zoom=1;dx=dy=0;yaw=.66;pitch=.42;draw?.()}
function scale(k){zoom=Math.max(.15,Math.min(60,zoom*k));redrawSoon()}
el('plus').onclick=()=>scale(1.2);el('minus').onclick=()=>scale(1/1.2)
el("labels").onclick=()=>{labels=!labels;el("labels").setAttribute("aria-pressed",String(labels));draw?.()}
el("reset").onclick=reset
el('expand').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.querySelector('.viewport').requestFullscreen()
plot.onwheel=e=>{e.preventDefault();scale(e.deltaY<0?1.12:1/1.12)}
plot.onpointerdown=e=>{plot.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,e.button!==0||e.shiftKey]}
plot.onpointermove=e=>{
 if(!drag)return
 let x=e.clientX-drag[0],y=e.clientY-drag[1]
 drag[0]=e.clientX;drag[1]=e.clientY
 if(mode==='model'&&!drag[2]){yaw-=x*.01;pitch=Math.max(-1.5,Math.min(1.5,pitch+y*.01))}
 else{dx+=x;dy+=y}
 redrawSoon()
}
plot.oncontextmenu=e=>e.preventDefault()
plot.onlostpointercapture=()=>drag=null
new ResizeObserver(()=>draw?.()).observe(plot)
