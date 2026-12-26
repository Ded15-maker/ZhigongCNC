"""Local geometry import. This module never emits controller instructions."""
import sys, json, math, io, base64
from pathlib import Path
from collections import Counter
ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / 'vendor'))

def turning(points):
    from turning.motion import sample_turning
    from liblathe.base.point import Point as LathePoint
    from liblathe.base.segment import Segment
    from liblathe.base.segmentgroup import SegmentGroup
    if not 2 <= len(points) <= 1000 or not any(y>0 for _,y in points):
        raise ValueError('外轮廓需要 2 至 1000 个点，且至少有一个正半径')
    if points[0][0] < points[-1][0]:
        points = points[::-1]
    if min(y for x,y in points)<0 or points[0][0]<=points[-1][0]:
        raise ValueError("需要位于水平轴线上方的开放半剖面")
    if any(a[0]<b[0] or a==b for a,b in zip(points,points[1:])) or any(y<=0 for x,y in points[1:-1]):
        raise ValueError("轮廓回折、穿轴或包含零长度边")
    from shapely.geometry import LineString
    if not LineString(points).is_simple:
        raise ValueError("存在重叠或自交")
    group=SegmentGroup()
    lp=[LathePoint(-y,x) for x,y in points]
    for a,b in zip(lp,lp[1:]):
        group.addSegment(Segment(a,b))
    edges=group.getSegments()
    length=sum(s.getLength() for s in edges)
    steps=[]
    for s in edges:
        a,b=s.start,s.end
        if a.Z!=b.Z:
            steps.append(dict(kind="外圆" if a.X==b.X else "锥面",d1=round(-2*a.X,5),d2=round(-2*b.X,5),
                              length=round(a.Z-b.Z,5),start=round(points[0][0]-a.Z,5)))
    # Internal coordinates only. Sampling gives the design outline, not tool motion.
    samples=sample_turning([("G1",{"X":y,"Z":x}) for x,y in points],length/350)
    return dict(profile=points,steps=steps,diameter=max(y for x,y in points)*2,
                axial=points[0][0]-points[-1][0],travel=[[z,x] for x,_,z in samples])

def dxf(path,layer=None):
    import ezdxf
    from ezdxf import path as ep
    from ezdxf.disassemble import recursive_decompose
    doc=ezdxf.readfile(str(path))
    m=doc.modelspace()
    texts=[]; paths=[]; circles=[]; count=Counter(); skip=Counter()
    lines=[]; total=0; candidates=[]; layers=Counter(); endpoints=[]; notes=[]
    for idx,e in enumerate(recursive_decompose(m)):
        if idx>=60000: raise ValueError("图元过多，请将单个零件另存为独立图纸")
        typ=e.dxftype()
        name=e.dxf.get("layer","0")
        count[typ]+=1
        if typ in ("TEXT","MTEXT","ATTRIB","ATTDEF"):
            if len(texts)<300: texts.append(e.plain_text()[:240])
            continue
        if typ not in ("LWPOLYLINE","POLYLINE","LINE","CIRCLE","ARC","SPLINE","ELLIPSE"):
            skip[typ]+=1
            continue
        try:
            if typ=="LINE":
                pts=[[round(p.x,7),round(p.y,7)] for p in (e.dxf.start,e.dxf.end)]
            else:
                pts=[[round(p.x,7),round(p.y,7)] for p in ep.make_path(e).flattening(.025,segments=8)]
        except Exception:
            skip[typ]+=1
            continue
        if len(pts)<2: continue
        if any(not math.isfinite(v) or abs(v)>1e10 for p in pts for v in p):
            raise ValueError("图纸坐标超出范围")
        total+=len(pts)
        if total>180000: raise ValueError("曲线过多，请先精简图纸")
        paths.append([name,pts]); layers[name]+=1
        endpoints.extend(pts)
        if typ=="CIRCLE":
            c=e.dxf.center
            circles.append([round(c.x,4),round(c.y,4),round(2*e.dxf.radius,4)])
        if typ=="LWPOLYLINE" and not e.closed and not e.has_arc and not e.dxf.elevation and tuple(e.dxf.extrusion)==(0,0,1):
            candidates.append((name,pts))
        elif typ=="LINE" and not e.dxf.start.z and not e.dxf.end.z:
            lines.append((name,pts))
    if not endpoints: raise ValueError("模型空间中没有可显示的线、圆或轮廓")
    unit={4:"mm",1:"in",5:"cm",6:"m"}.get(doc.units,"未确认")
    # Large drawings: avoid allocating a geometry object and a bounding box per segment.
    if total>4096:
        from itertools import pairwise
        dist=sum(math.dist(a,b) for _,pts in paths for a,b in pairwise(pts))
        xs=[p[0] for p in endpoints];ys=[p[1] for p in endpoints]
        bounds=[min(xs),min(ys),max(xs),max(ys)]
    else:
        from dxf2gcode.domain.geometry.linegeo import LineGeo, Point
        box=None;dist=0.
        for _,pts in paths:
            for a,b in zip(pts,pts[1:]):
                g=LineGeo(Point(*a),Point(*b))
                dist+=g.length
                box=g.BB if box is None else box.joinBB(g.BB)
        bounds=[box.Ps.x,box.Ps.y,box.Pe.x,box.Pe.y]
    if skip: notes.append("未显示的图元类型："+"、".join(skip.keys()))
    if unit!="mm": notes.append("未确认毫米制，仅显示原图，禁止推算车削尺寸")
    data=dict(kind="drawing",unit=unit,paths=paths,bounds=bounds,layers=list(layers),texts=texts,
              notes=notes,counts=dict(count),distance=round(dist,3),circles=circles[:500])
    # No automatic guessing of the axis or diameter convention.
    selected=layer if layer else next((l for l in layers if l.upper()=="PROFILE"),None)
    if unit=="mm" and selected:
        try:
            choices=[p for n,p in candidates if n==selected]
            chain=[p for n,p in lines if n==selected]
            if len(chain)==layers[selected]==1:
                choices=chain
            elif len(chain)==layers[selected] and 1<len(chain)<=1000:
                from shapely import line_merge, MultiLineString
                merged=line_merge(MultiLineString(chain))
                if merged.geom_type=="LineString":
                    choices=[list(map(list,merged.coords))]
            elif layers[selected]!=1: choices=[]
            if len(choices)!=1: raise ValueError("请选择单条开放折线或首尾相接的直线图层")
            data.update(turning(choices[0]))
            data.update(kind="shaft",selected=selected)
            notes.append("旋转假设：水平轴 Y=0，纵坐标为半径，无内孔。请对照原图。")
        except ValueError as exc:
            notes.append("无法生成旋转体："+str(exc))
    if len(circles)>500: notes.append("仅列出前 500 个圆")
    return data

def paper_view(path):
    """Render the complete model space separately from geometry extraction."""
    import ezdxf
    from ezdxf.addons.drawing import svg,layout,Frontend,RenderContext,config
    doc=ezdxf.readfile(path)
    drawing=svg.SVGBackend()
    style=config.Configuration(color_policy=config.ColorPolicy.BLACK,
                               background_policy=config.BackgroundPolicy.WHITE,
                               hatching_timeout=5)
    Frontend(RenderContext(doc),drawing,config=style).draw_layout(doc.modelspace())
    paper=layout.Page(360,255,margins=layout.Margins.all(6))
    data=drawing.get_string(paper).encode()
    if len(data)>24*1024*1024:
        raise ValueError("原图图元过多，请在 CAD 中导出 PDF 后关联。")
    if b'<path' not in data:
        raise ValueError("模型空间未能生成可见图形，请改用二维线框或关联 PDF。")
    return dict(image='data:image/svg+xml;base64,'+base64.b64encode(data).decode(),page=1,pages=1)

def raster(path,page,ocr):
    from PIL import Image, ImageOps
    texts=[]; pages=1; reduced=False
    if path.suffix.lower()=='.pdf':
        import pypdfium2 as pdfium
        pdf=pdfium.PdfDocument(str(path)); pages=len(pdf)
        if not 1<=page<=pages: raise ValueError("页码超出范围")
        sheet=pdf[page-1]
        texts=sheet.get_textpage().get_text_range()[:16000].splitlines()
        img=sheet.render(scale=min(4,2400/max(sheet.get_size()))).to_pil().convert("RGB")
    else:
        with Image.open(path) as src:
            if src.width*src.height>42000000: raise ValueError("图片过大，请缩小至 4200 万像素以内")
            reduced=max(src.size)>2400
            if src.format=='JPEG' and reduced:src.draft('RGB',(2400,2400))
            img=ImageOps.exif_transpose(src)
            if reduced:img.thumbnail((2400,2400))
            if 'A' in img.getbands() or 'transparency' in img.info:
                img=img.convert("RGBA")
                bg=Image.new("RGB",img.size,"white")
                bg.paste(img,mask=img.getchannel("A")); img=bg
            elif img.mode!='RGB':img=img.convert('RGB')
    if ocr:
        import numpy as np
        from rapidocr_onnxruntime import RapidOCR
        rows,_=RapidOCR(intra_op_num_threads=2,inter_op_num_threads=1)(np.asarray(img)[:,:,::-1].copy())
        texts=[row[1] for row in (rows or [])]
    buf=io.BytesIO()
    # Rendered previews must not carry customer EXIF, GPS or other source metadata.
    img.info.clear()
    img.save(buf,"PNG",compress_level=2)
    return dict(kind="image",reduced=reduced,pages=pages,page=page,unit="未确认",ocr=ocr,texts=texts[:500],
                image="data:image/png;base64,"+base64.b64encode(buf.getvalue()).decode(),
                notes=["文字仅供核对，不从图片比例推算工件尺寸。"])

def solid(path):
    from OCP.STEPControl import STEPControl_Reader
    from OCP.IGESControl import IGESControl_Reader
    from OCP.IFSelect import IFSelect_RetDone
    from OCP.BRepMesh import BRepMesh_IncrementalMesh
    from OCP.BRepBndLib import BRepBndLib
    from OCP.Bnd import Bnd_Box
    from OCP.TopAbs import TopAbs_FACE, TopAbs_REVERSED
    from OCP.TopoDS import TopoDS
    from OCP.TopExp import TopExp_Explorer
    from OCP.TopLoc import TopLoc_Location
    from OCP.BRep import BRep_Tool
    import array
    reader=(STEPControl_Reader if path.suffix in (".step",".stp") else IGESControl_Reader)()
    if reader.ReadFile(str(path))!=IFSelect_RetDone or not reader.TransferRoots():
        raise ValueError("未能读取模型实体，请重新导出 STEP 或 IGES")
    shape=reader.OneShape()
    bb=Bnd_Box(); BRepBndLib.AddOptimal_s(shape,bb)
    size=[round(b-a,5) for a,b in zip(bb.CornerMin().Coord(),bb.CornerMax().Coord())]
    BRepMesh_IncrementalMesh(shape,max(.01,max(size)*.0007),False,.22,False)
    exp=TopExp_Explorer(shape,TopAbs_FACE); verts=array.array("f"); faces=0
    while exp.More():
        face=TopoDS.Face(exp.Current()); exp.Next()
        loc=TopLoc_Location(); mesh=BRep_Tool.Triangulation_s(face,loc)
        if not mesh: continue
        faces+=1; tr=loc.Transformation()
        if len(verts)//9 + mesh.NbTriangles()>400000: raise ValueError("网格过密，请先简化模型")
        nodes=[mesh.Node(i).Transformed(tr).Coord() for i in range(1,mesh.NbNodes()+1)]
        for i in range(1,mesh.NbTriangles()+1):
            ids=mesh.Triangle(i).Get()
            for j in (ids[::-1] if face.Orientation()==TopAbs_REVERSED else ids): verts.extend(nodes[j-1])
    if not verts: raise ValueError("模型没有可预览的曲面")
    return dict(kind="solid",unit="mm",size=size,faces=faces,triangles=len(verts)//9,
                mesh=base64.b64encode(verts).decode(),texts=[],notes=["外包尺寸按导入坐标计算，未推断加工方向。"])

def export_step(points,output):
    from OCP.BRepBuilderAPI import BRepBuilderAPI_MakePolygon,BRepBuilderAPI_MakeFace
    from OCP.gp import gp_Pnt,gp_Ax1,gp_Dir
    from OCP.BRepPrimAPI import BRepPrimAPI_MakeRevol
    from OCP.BRepCheck import BRepCheck_Analyzer
    from OCP.STEPControl import STEPControl_Writer, STEPControl_AsIs
    from OCP.IFSelect import IFSelect_RetDone
    poly=BRepBuilderAPI_MakePolygon()
    for z,x in points: poly.Add(gp_Pnt(x,0,z))
    for z,x in (points[-1],points[0]):
        if x: poly.Add(gp_Pnt(0,0,z))
    poly.Close()
    f=BRepBuilderAPI_MakeFace(poly.Wire()).Face()
    obj=BRepPrimAPI_MakeRevol(f,gp_Ax1(gp_Pnt(0,0,0),gp_Dir(0,0,1))).Shape()
    if not BRepCheck_Analyzer(obj).IsValid(): raise ValueError("旋转体校验未通过")
    writer=STEPControl_Writer()
    if writer.Transfer(obj,STEPControl_AsIs)!=IFSelect_RetDone or writer.Write(str(output))!=IFSelect_RetDone:
        raise ValueError("STEP 写入失败")

def analyze(path,page=1,ocr=False,layer=None):
    if path.suffix==".dxf": return dxf(path,layer)
    if path.suffix in (".step",".stp",".igs",".iges"): return solid(path)
    return raster(path,page,ocr)
