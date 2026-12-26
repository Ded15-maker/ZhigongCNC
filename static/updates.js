// The native host owns all URLs, package verification and installation.
export function connectUpdates({$,modal,close,icons,toast,dirty}) {
 const host=window.chrome?.webview
 if(!host)return
 const send=action=>host.postMessage('updates:'+action)
 let state={},notified=false
 $('updates').hidden=false
 $('updates').onclick=()=>{
  modal('关于与更新',`<section id="updateView">
   <div class="upTitle"><img src="icon.svg" alt=""><div><strong>智工 CNC</strong><div id="upCurrent"></div></div></div>
   <div class="upCard"><strong id="upMessage" role="status"></strong>
    <progress id="upProgress" max="100" hidden></progress>
    <div id="upInfo"></div><div id="upNotes" hidden></div>
    <div class="upActions"><button id="upLater" class="bare">稍后提醒</button><button id="upCheck">检查更新</button><button id="upNext" class="primary"></button></div>
   </div>
   <label class="upAuto"><span>启动时自动检查更新</span><input type="checkbox" id="upAuto" role="switch"></label>
   <small>每 24 小时最多自动查询一次 GitHub 正式版。仅查询版本信息，下载和安装均需你确认。</small>
  </section>`)
  $('upAuto').onchange=()=>send($('upAuto').checked?'on':'off')
  $('upCheck').onclick=()=>send('check')
  $('upLater').onclick=close
  $('upNext').onclick=()=>{
   if(state.phase==='ready'&&dirty()) {
    $('upInfo').textContent='请先关闭此窗口，保存项目并等待任务结束，再回来安装。'
    return
   }
   send(state.phase==='ready'?'install':'download')
  }
  paint()
 }
 function paint(){
  const {phase,info,current,automatic,percent,version,notes,bytes}=state
  const actionable=phase==='available'||phase==='ready', loading=phase==='loading'
  $('newBuild').textContent=version?'v'+version:''
  if(!$('updateView'))return
  $('upCurrent').textContent='Windows x64  ·  '+(current?'v'+current:'正在连接…')
  $('upMessage').textContent=({
   idle:'可手动检查新版本',checking:'正在检查更新…',current:'已是最新版本',
   available:'发现新版本 v'+version,loading:percent===100?'正在校验安装包…':'正在下载 '+percent+'%',
   ready:'v'+version+' 已通过校验',installing:'正在准备安装…',error:'暂时无法检查更新'
  })[phase]||'正在读取版本…'
  $('upProgress').hidden=!loading
  $('upProgress').value=percent||0
  $('upInfo').textContent=info||(phase==='ready'?'请先保存项目。确认后将退出工作台，完成安装后自动重启。':version?'Windows x64 安装包 · '+(bytes/1048576).toFixed(1)+' MB':'')
  $('upNotes').hidden=!notes
  $('upNotes').textContent=(notes||'').replace(/^#+ +/gm,'').replaceAll('**','')
  $('upAuto').checked=!!automatic
  $('upAuto').disabled=!phase||phase==='installing'
  $('upCheck').disabled=!phase||['checking','loading','installing'].includes(phase)
  $('upCheck').hidden=phase==='ready'
  $('upLater').hidden=!actionable
  $('upNext').hidden=!actionable
  $('upNext').textContent=phase==='ready'?'安装并重启':'下载更新'
 }
 host.addEventListener('message',({data})=>{
  if(data?.kind!=='updates')return
  state=data
  paint()
  if(!notified&&state.phase==='available'){
   notified=true
   if(!$('modal').open)toast('发现新版本 v'+state.version+'，请在侧栏「关于与更新」中查看')
  }
 })
 send('init')
}
