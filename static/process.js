// 本地选项仅用于录入与核对。牌号不作跨标准等同替换。
export const groups=[
 ['碳钢与结构钢','10号钢|20号钢|35号钢|45号钢|50号钢|55号钢|65号钢|Q235B|Q355B|Q345B','核对交货状态、硬度及热处理要求'],
 ['合金钢','40Cr|20Cr|20CrMnTi|20CrMo|35CrMo|42CrMo|38CrMoAl|40CrNiMoA|GCr15|65Mn|60Si2Mn','确认热处理顺序、硬度及精加工余量'],
 ['工具与模具钢','T8|T10|Cr12|Cr12MoV|Cr12Mo1V1|H13|P20|SKD11|SKD61|W18Cr4V','核对预硬状态、热处理要求和精加工基准'],
 ['不锈钢','201 不锈钢|303 不锈钢|304 不锈钢|304L 不锈钢|316 不锈钢|316L 不锈钢|321 不锈钢|410 不锈钢|420 不锈钢|430 不锈钢|17-4PH|2205 双相不锈钢','核对表面要求、交货状态及刀具适用性'],
 ['铸铁','HT150|HT200|HT250|HT300|QT400-18|QT450-10|QT500-7|QT600-3|QT700-2','核对铸造表皮、缺陷和加工面余量'],
 ['铝及铝合金','1060 纯铝|2A12 铝合金|2024 铝合金|5052 铝合金|5083 铝合金|6061 铝合金|6061-T6 铝合金|6063 铝合金|6082 铝合金|7075 铝合金|7075-T6 铝合金|ZL101|ADC12','确认材料状态、变形控制及表面处理留量'],
 ['铜及铜合金','黄铜|H59 黄铜|H62 黄铜|H65 黄铜|HPb59-1 铅黄铜|T2 紫铜|TU1 无氧铜|QSn6.5-0.1 锡青铜|QAl9-4 铝青铜|ZCuSn10P1','核对材料状态、表面压痕与毛刺要求'],
 ['钛及镍合金','TA1|TA2|TC4|TC11|GH4169|Inconel 625|Inconel 718','核对材料批次、专用工艺与刀具适用范围'],
 ['工程塑料','POM 赛钢|PA6 尼龙|PA66 尼龙|MC 尼龙|PTFE 聚四氟乙烯|PEEK|PPS|PEI|ABS|PC 聚碳酸酯|PMMA 亚克力|PVC|HDPE|UHMWPE','核对调湿或温度条件、夹持变形及复测要求']
].map(([name,items,note])=>({name,items:items.split('|'),note}))

export const stockGroups=[
 ['实心棒料',['圆棒','方料','六角棒','扁棒','矩形棒']],
 ['板块与盘料',['板材','块料','圆盘','环坯']],
 ['管材与型材',['圆管','无缝管','方管','矩形管','角钢','槽钢','工字钢','异型材']],
 ['成形毛坯',['铸件','锻件','压铸件','焊接件','预加工件','其他']]
]
export const stockNames=stockGroups.flatMap(g=>g[1])
const dims=[
 [['圆棒'],'直径 × 长度','Φ50 × 90','round'],
 [['方料'],'边长 × 长度','50 × 90','square'],
 [['六角棒'],'对边 × 长度','46 × 90','square'],
 [['矩形棒','扁棒'],'宽 × 厚 × 长度','50 × 45 × 90','bar'],
 [['圆盘'],'直径 × 厚度','Φ100 × 22','round'],
 [['环坯'],'外径 × 内径 × 厚度','Φ100 × Φ40 × 22','tube'],
 [['圆管','无缝管'],'外径 × 内径 × 长度','Φ60 × Φ30 × 90','tube'],
 [['方管'],'外边长 × 壁厚 × 长度','50 × 3 × 90','box'],
 [['矩形管'],'外宽 × 外高 × 壁厚 × 长度','60 × 40 × 3 × 90','box'],
 [['板材','块料'],'长 × 宽 × 厚','120 × 80 × 20','plate']
]
export function format(stock){
 const row=dims.find(r=>r[0].includes(stock))
 return row?{label:row[1],example:row[2],type:row[3]}:{label:'规格或外形尺寸',example:'填写规格及各方向尺寸',type:'free'}
}
const fmt=n=>Number(n.toFixed(6))
const sign=n=>(n>0?'+':'')+fmt(n)
export function assess(job,doc){
 const s=job.stock,f=format(s),raw=job.stockSize?.trim()
 const warn=(text,block=false)=>({text,warning:true,block})
 if(!s||s==='待确认')return warn('毛坯类型待确认。')
 if(!raw)return warn('请补充'+s+'的'+f.label+'。')
 if(f.type==='free')return {text:'按实物核对基准和各面余量，未自动比对。'}
 const parts=raw.normalize('NFKC').replace(/mm\s*$/i,'').split(/[xX×*✕]/).map(p=>p.trim().replace(/^[φΦØø⌀]\s*/,''))
 const a=parts.map(Number)
 if(a.length!==f.label.split('×').length||parts.some((p,i)=>!/^\d+(?:\.\d+)?$/.test(p)||!Number.isFinite(a[i])||a[i]<=0))
   return warn('尺寸未识别，请按'+f.label+'填写正数。',true)
 if(f.type==='tube'&&a[1]>=a[0])return warn('内径必须小于外径，请核对尺寸顺序。',true)
 if(f.type==='box'&&a.at(-2)*2>=Math.min(...a.slice(0,-2)))return warn('壁厚的两倍应小于最小外边长。',true)
 if(doc.profile&&['round','square','tube','bar'].includes(f.type)){
   const width=f.type==='bar'?Math.min(a[0],a[1]):a[0]
   const delta=fmt(width-doc.diameter),length=fmt(a.at(-1)-doc.axial)
   const label={round:'直径',tube:'外径',square:s==='六角棒'?'对边':'边长',bar:'短边'}[f.type]
   const diff=label+'差 '+sign(delta)+'，'+(s==='圆盘'||s==='环坯'?'厚度':'长度')+'差 '+sign(length)+' mm'
   if(delta<0||length<0)return warn(s+'小于零件外包尺寸。'+diff,true)
   if(f.type==='tube'){
     const minD=Math.min(...doc.steps.flatMap(t=>[t.d1,t.d2]))
     if(a[1]>=minD)return warn('内径不小于最小轮廓直径 Ø'+minD+'，请确认内孔与轮廓。',true)
   }
   if(!delta||!length)return warn('至少一个方向无余量。'+diff)
   return {text:diff+(f.type==='tube'?'，内孔需另核。':'。')+'按同轴外形比较，未分配加工余量。'}
 }
 if(doc.size&&f.type==='plate'){
   const diff=a.map((n,i)=>fmt(n-doc.size[i]))
   const text='按长宽厚对应 X/Y/Z，尺寸差 '+diff.map(sign).join(' / ')+' mm。'
   if(diff.some(n=>n<0))return warn(text+'有方向偏小，请核对摆放方向。',true)
   if(diff.includes(0))return warn(text+'至少一个方向无余量。')
   return {text:text+'需核对实际方向。'}
 }
 return {text:'已记录规格。请对照图纸核对方向、包络与余量。'}
}

function materialNote(name){
 if(!name)return '补充材料牌号、交货状态和图纸技术要求'
 const n=name.toUpperCase()
 const match=groups.find(g=>g.items.some(item=>item.toUpperCase()===n||item.toUpperCase().split(' ')[0]===n))
 return name+'，'+(match?.note||'对照材质证明核查牌号和交货状态')
}
export function propose(job,doc){
 const list=[],add=(title,body)=>list.push(title+' · '+body)
 const stock=assess(job,doc)
 add('核料',materialNote(job.material))
 const blank=job.stock&&job.stock!=='待确认'&&job.stockSize?job.stock+' '+job.stockSize:''
 add(stock.block?'复核毛坯':'备料',(blank?blank+'，':'')+stock.text)
 if(stock.block){
   add('待修正','核实毛坯尺寸与图纸方向，修正后再排加工工序')
   return list
 }
 if(['铸件','锻件','压铸件','焊接件','预加工件'].includes(job.stock))
   add('毛坯检查','对照毛坯图与实物标记已有特征、缺陷和待加工面')
 if(['tube','box'].includes(format(job.stock).type))
   add('空心料复核','对照截面确认内腔、壁厚及装夹变形要求')
 const tools=job.tools?'核实 '+job.tools+' 的适用范围和可达性':'核对可用刀具、刀号和可达性'
 if(doc.profile){
   const steps=doc.steps, taper=steps.filter(t=>t.kind==='锥面').length
   const faces=steps.slice(0,4).map(t=>'Ø'+t.d1+(t.d2===t.d1?'':'→Ø'+t.d2)+' × '+t.length).join('、')
   add('定位','按轴线和端面核对装夹基准，确认总长 '+fmt(doc.axial)+' mm 与两端留量')
   add('粗车外形','最大外径 Ø'+fmt(doc.diameter)+'，逐段核查精加工留量。'+tools)
   add('精车轮廓','自图纸右端起核对各段直径 × 长度（mm），'+faces+(steps.length>4?' 等 '+steps.length+' 段，详见特征尺寸':''))
   add('复检','核对各段外径、轴向长度'+(taper?'、'+taper+' 处锥面':'')+'及端面基准，按图核对公差与粗糙度')
 }else if(doc.size){
   add('定基准','核对模型 X/Y/Z 外包 '+doc.size.map(fmt).join(' × ')+' mm，标出定位面和加工面')
   add('划分工序','按装夹方向区分粗加工与精加工面，确认换面基准。'+tools)
   add('复检','逐项比对尺寸图、形位公差与表面要求，外包尺寸不能替代特征尺寸')
 }else if(doc.image){
   add('读图','核对第 '+doc.page+' 页主视图、剖面、单位与技术要求'+(doc.ocr?'，对照原图复核识别文字':''))
   add('标记特征','逐项记录尺寸、公差和基准，区分外形、孔槽及特殊工序')
   add('工序待定','确认几何和装夹方式后再排工序，或用“AI 读图编程”获取建议并人工复核')
 }else{
   add('清图','确认单位与比例，区分轮廓、中心线和标注，核对厚度及基准')
   if(doc.circles?.length)add('圆形特征','逐一核实 '+doc.circles.length+' 个圆的用途、直径及深度，先区分孔和辅助线')
   add('工序待定','确认实际加工面和定位方向后再排工序。'+tools)
 }
 return list
}
