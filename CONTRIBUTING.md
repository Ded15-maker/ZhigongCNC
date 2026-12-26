# 开发与构建

## 从源码运行

在 Windows x64 上使用 Python 3.12 x64 和 Microsoft Edge。以下命令在项目根目录的 PowerShell 中执行。先用 `python --version` 确认版本。

```powershell
.\setup.cmd
.\.venv\Scripts\python.exe app.py
```

源码版通过本机回环地址打开界面，默认在源码目录下的 data 保存项目。桌面版用 C# 和 WebView2 承载相同界面。

## 检查改动

```powershell
$python = '.\.venv\Scripts\python.exe'
& $python check_regressions.py
& $python check_cloud.py
& $python check_ui.py
```

检查分别覆盖缓存及并发写入、模拟云端请求与人工确认、导入与界面操作。后两项使用 Edge。需要对比本机性能时可运行 bench_local.py。

## 构建桌面安装程序

使用干净的工作副本，需要系统的 .NET Framework 4.x x64 编译器、Edge 和网络。先完成源码环境安装，再执行以下命令。构建脚本会下载 Python 嵌入包、WebView2 SDK、Inno Setup 及组件源码等，校验文件后在 build-native 内准备构建环境。若上游更新文件导致校验失败，请核对来源和版本后再更新摘要。

```powershell
.\.venv\Scripts\python.exe desktop\fetch_build.py
.\.venv\Scripts\python.exe desktop\stage.py
.\desktop\compile.ps1 -Test
.\build-native\inno\tools\ISCC.exe desktop\setup.iss
```

每步成功后再执行下一步。输出文件在 release 目录。stage.py 默认要求 build-native/app 尚不存在。在干净的 Windows 测试账号中安装后，可运行 desktop/check_native.py 检查桌面窗口。打包前请复查第三方组件及其许可文件。

## 反馈问题

请附操作系统、应用版本、文件格式、复现步骤和预期结果。用自制的最小样件复现，避免上传客户图纸、密钥、个人路径、数据库或生产程序。修改解析逻辑时请附回归测试，修改云端流程时请保留发送范围提示和人工确认步骤。

## 维护者发布正式版

在本仓库 main 分支中开发。更新 desktop/Launcher.cs 的两个版本号、desktop/setup.iss 中的版本和输出文件名、desktop/check_native.py 中的版本断言、RELEASE_NOTES.md 和相关文档。检查 git diff，明确选择要公开的文件并提交。本地安装包、用户数据和凭据不得入库。

以 0.9.2 为例，第一条命令仅预览，第二条通过本机 Git 登录，将已审核的提交和版本标签一起推送至 GitHub。脚本不会替你暂存新文件。

```powershell
.\desktop\publish.ps1 -Version 0.9.2
.\desktop\publish.ps1 -Version 0.9.2 -ConfirmRelease
```

[Windows release](https://github.com/Ded15-maker/ZhigongCNC/actions/workflows/release.yml) 仅对版本标签执行，在 Windows 环境测试源码、生成安装包并验证上传后的摘要，成功后才将草稿设为正式版。失败时先检查日志和草稿。若第三方下载内容变更，应查明原因并审核新文件后更新摘要。普通本地修改和不带标签的推送不会发布版本。
