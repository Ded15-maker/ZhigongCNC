using System;
using System.IO;
using System.Text;
using System.Drawing;
using System.Windows.Forms;
using System.Threading.Tasks;
using System.Diagnostics;
using System.Reflection;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly:AssemblyTitle("智工 CNC 桌面版")]
[assembly:AssemblyProduct("智工 CNC")]
[assembly:AssemblyVersion("0.9.1.0")]
[assembly:AssemblyFileVersion("0.9.1.0")]

sealed partial class Workbench : Form
{
    const string Product = "智工 CNC";
    readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    readonly string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"ZhigongCNC");
    readonly WebView2 view = new WebView2();
    readonly Label splash = new Label();
    Process engine;
    bool closing, allowClose, loaded;

    [STAThread]
    static void Main() {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try { using (var form = new Workbench()) Application.Run(form); }
        catch(Exception e) { MessageBox.Show("无法启动应用。\n"+e.Message,Product,MessageBoxButtons.OK,MessageBoxIcon.Error); }
    }
    Workbench() {
        Text = Product + " · 加工工作台";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        AutoScaleMode = AutoScaleMode.Dpi;
        BackColor = Color.FromArgb(243,244,247);
        var area = Screen.PrimaryScreen.WorkingArea;
        MinimumSize = new Size(660,480);
        Size = new Size(Math.Min(area.Width,1460),Math.Min(area.Height,960));
        StartPosition = FormStartPosition.CenterScreen;
        if (area.Width<1480 || area.Height<970) WindowState=FormWindowState.Maximized;
        splash.Dock=DockStyle.Fill;
        splash.Font=new Font("Microsoft YaHei UI",16);
        splash.TextAlign=ContentAlignment.MiddleCenter;
        splash.ForeColor=Color.FromArgb(45,60,83);
        splash.Text="智工 CNC\r\n正在打开本地工作台…";
        view.Dock=DockStyle.Fill;
        view.DefaultBackgroundColor=BackColor;
        view.AllowExternalDrop=true;
        Controls.Add(view); Controls.Add(splash); splash.BringToFront();
        Shown += Start;
        FormClosing += Guard;
        FormClosed += delegate { StopEngine(); };
    }

    async Task<Uri> StartEngine() {
        var start=new ProcessStartInfo(Path.Combine(root,"runtime","python.exe"),"-B -X utf8 engine\\app.py --desktop");
        start.WorkingDirectory=root;
        start.UseShellExecute=false; start.CreateNoWindow=true;
        start.RedirectStandardInput=true; start.RedirectStandardOutput=true; start.RedirectStandardError=true;
        start.StandardErrorEncoding=Encoding.UTF8;
        start.EnvironmentVariables["ZG_DATA"]=Path.Combine(profile,"data");
        engine=new Process { StartInfo=start,EnableRaisingEvents=true };
        engine.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e) {
            if(e.Data!=null) try { File.AppendAllText(Path.Combine(profile,"engine.log"),e.Data+Environment.NewLine); } catch(IOException) {}
        };
        engine.Start();
        engine.BeginErrorReadLine();
        var line=engine.StandardOutput.ReadLineAsync();
        if(await Task.WhenAny(line,Task.Delay(30000))!=line)throw new TimeoutException("本地图纸引擎启动超时。");
        Uri url;
        if(!Uri.TryCreate(await line,UriKind.Absolute,out url)||url.Scheme!="http"||url.Host!="127.0.0.1")
            throw new IOException("本地图纸引擎启动失败。请检查安装文件或查看本机日志。");
        return url;
    }
    bool EnsureRuntime() {
        try { if(!String.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString()))return true; }
        catch(WebView2RuntimeNotFoundException) {}
        if(MessageBox.Show(this,"需要 Microsoft WebView2 运行时来显示工作台。现在联网安装吗？",Product,
            MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes)return false;
        using(var setup=Process.Start(Path.Combine(root,"MicrosoftEdgeWebview2Setup.exe"),"/install"))setup.WaitForExit();
        return !String.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString());
    }

    async void Start(object sender, EventArgs args) {
        try {
            Directory.CreateDirectory(profile);
            if(!EnsureRuntime()){Close();return;}
            var engineTask=StartEngine();
            var env=await CoreWebView2Environment.CreateAsync(null, Path.Combine(profile,"WebView"));
            var url=await engineTask;
            if(IsDisposed)return;
            await view.EnsureCoreWebView2Async(env);
            if(IsDisposed)return;
            var core=view.CoreWebView2;
            core.Settings.IsPasswordAutosaveEnabled=false;
            core.Settings.IsGeneralAutofillEnabled=false;
            core.Settings.IsStatusBarEnabled=false;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.AreDefaultContextMenusEnabled=true;
            core.NewWindowRequested += (s,e)=>{ e.Handled=true; };
            core.NavigationStarting += (s,e)=>{
                Uri target;
                if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out target)||target.GetLeftPart(UriPartial.Authority)!=url.GetLeftPart(UriPartial.Authority))
                    e.Cancel=true;
            };
            core.DownloadStarting += Download;
            core.WebMessageReceived += UpdateCommand;
            core.NavigationCompleted += (s,e)=>{
                if(IsDisposed)return;
                loaded=e.IsSuccess;
                if(loaded){splash.Visible=false; view.Focus();}
                else {splash.Visible=true;splash.Text="工作台载入失败，请关闭后重新打开。\r\n"+e.WebErrorStatus;}
            };
            engine.Exited+=delegate {
                if(!IsDisposed && IsHandleCreated && !allowClose)BeginInvoke((Action)delegate{
                    if(!IsDisposed&&!allowClose) MessageBox.Show(this,"本地图纸引擎已退出，请复制未保存的信息后重启应用。",Product);
                });
            };
            core.Navigate(url.AbsoluteUri);
        } catch(Exception e) {
            if(IsDisposed)return;
            File.WriteAllText(Path.Combine(profile,"startup.log"),e.ToString());
            MessageBox.Show(this,"无法启动工作台。\n"+e.Message+"\n日志目录："+profile,Product,MessageBoxButtons.OK,MessageBoxIcon.Error);
            allowClose=true;Close();
        }
    }
    void Download(object sender,CoreWebView2DownloadStartingEventArgs e) {
        var wait=e.GetDeferral();
        BeginInvoke((Action)delegate{
            try {
                using(var dialog=new SaveFileDialog()){
                    dialog.Title="导出审核资料";
                    dialog.FileName=Path.GetFileName(e.ResultFilePath);
                    dialog.OverwritePrompt=true;
                    dialog.RestoreDirectory=true;
                    if(dialog.ShowDialog(this)==DialogResult.OK) e.ResultFilePath=dialog.FileName;
                    else e.Cancel=true;
                    e.Handled=true;
                }
            } finally { wait.Complete(); }
        });
    }
    async void Guard(object sender, FormClosingEventArgs e) {
        if(allowClose||!loaded||e.CloseReason==CloseReason.WindowsShutDown){allowClose=true;return;}
        e.Cancel=true;
        if(closing)return;
        closing=true;
        bool ask=true;
        try {
            var query=view.CoreWebView2.ExecuteScriptAsync("!!document.querySelector('#badge.dirty, #busy:not([hidden])')");
            if(await Task.WhenAny(query,Task.Delay(1800))==query)ask=(await query)!="false";
        } catch(Exception){}
        if(ask&&MessageBox.Show(this,"项目有未保存的修改或正在处理的任务。确定关闭吗？",Product,
            MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes){
            closing=false;return;
        }
        allowClose=true;
        BeginInvoke((Action)Close);
    }
    void StopEngine() {
        if(engine==null)return;
        try{
            if(!engine.HasExited){
                engine.StandardInput.Close();
                if(!engine.WaitForExit(1600))engine.Kill();
            }
        } catch(InvalidOperationException){}
        finally{engine.Dispose();}
    }
}
