# 智工 CNC v0.9.0 第三方组件清单

原创代码采用 GPL-3.0-only，第三方代码和运行库各自保留原许可。请同时查阅 [组件声明](desktop/Notices.txt)、安装目录 Notices 和 runtime 中的许可文件。

| 来源 | 使用范围 |
| --- | --- |
| [DXF2GCODE](https://github.com/dxf2gcode/dxf2gcode/tree/908b78047de5d665b9e2a0a0086f12d2735421c4) | vendor/dxf2gcode 中的几何模块，GPL-3.0-or-later，许可见同目录 LICENSE |
| [FreeCAD TurningAddon](https://github.com/dubstar-04/TurningAddon/tree/73a9cc0be94cef727d4aff6c2da1b38a90155214) | vendor/turning/motion.py 来自 PathTurnSimulation/dexel，许可见同目录 LICENSE |
| [LibreDWG Web](https://www.npmjs.com/package/@mlightcad/libredwg-web/v/0.10.0) | 使用该版本的 dist 脚本、WASM 引导脚本与二进制。调整引导脚本导入路径，使用独立的本地 Worker。上游 [LibreDWG](https://github.com/LibreDWG/libredwg) 的 [Line.dwg](https://github.com/LibreDWG/libredwg/blob/master/test/test-data/2000/Line.dwg) 仅供本机导入测试。 |
| [Three.js](https://threejs.org/) r160 和 [Lucide](https://lucide.dev/) 0.468.0 | 三维显示和图标，许可文件在 static 目录 |
| [LibLathe](https://github.com/dubstar-04/LibLathe)、[ezdxf](https://github.com/mozman/ezdxf)、[OCP](https://github.com/CadQuery/OCP)、[RapidOCR](https://github.com/RapidAI/RapidOCR)、[pypdfium2](https://github.com/pypdfium2-team/pypdfium2)、Pillow 等 | Python 软件包和模型，确切版本列在 requirements.txt，各包许可见其发行包。Playwright 用于开发测试和生成图标。 |

构建依赖及上游源码下载位置见 [构建脚本](desktop/fetch_build.py)。Microsoft WebView2 与 Visual C++ 运行库适用各自的 Microsoft 许可。
