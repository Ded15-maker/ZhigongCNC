import {LibreDwg} from './libredwg-web.js'
self.onmessage=async({data})=>{
 try{
  const runtime=await LibreDwg.create()
  const bytes=runtime.dwg_write_dxf(data)
  if(!bytes || !bytes.length)throw Error('未生成 DXF')
  self.postMessage(bytes,[bytes.buffer])
 }catch(e){self.postMessage(null)}
}
