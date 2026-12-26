using System;
using System.IO;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using System.Diagnostics;
using Microsoft.Web.WebView2.Core;

internal sealed class StableBuild {
    const string Project = "Ded15-maker/ZhigongCNC";
    const string Endpoint = "https://api.github.com/repos/" + Project + "/releases/latest";
    public string tag_name {get;set;}
    public string body {get;set;}
    public bool? draft {get;set;}
    public bool? prerelease {get;set;}
    public Asset[] assets {get;set;}
    public sealed class Asset {
        public string name {get;set;}
        public string browser_download_url {get;set;}
        public string digest {get;set;}
        public string state {get;set;}
        public long size {get;set;}
    }
    internal Asset package;
    internal Version number;
    internal static StableBuild Parse(string text) {
        var build = new JavaScriptSerializer().Deserialize<StableBuild>(text);
        if(build == null || build.draft != false || build.prerelease != false ||
           !Regex.IsMatch(build.tag_name ?? "", @"\Av(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\.(0|[1-9]\d{0,3})\z"))
            throw new InvalidDataException();
        build.number = Version.Parse(build.tag_name.Substring(1));
        string name = "ZhigongCNC-" + build.number + "-Windows-x64-Setup.exe";
        string url = "https://github.com/" + Project + "/releases/download/" + build.tag_name + "/" + name;
        foreach(var a in build.assets ?? new Asset[0]) {
            if(a.name != name) continue;
            if(build.package != null || a.browser_download_url != url || a.state != "uploaded" ||
               a.size < 1 || a.size > 536870912 || !Regex.IsMatch(a.digest ?? "", @"\Asha256:[0-9a-f]{64}\z"))
                throw new InvalidDataException();
            build.package = a;
        }
        if(build.package == null) throw new InvalidDataException();
        return build;
    }
    static HttpWebResponse Open(string url, bool download) {
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        for(int i=0; i<4; i++) {
            var request=(HttpWebRequest)WebRequest.Create(url);
            request.UserAgent="ZhigongCNC-Desktop";
            request.Proxy=WebRequest.DefaultWebProxy;
            request.AllowAutoRedirect=false;
            request.Timeout=request.ReadWriteTimeout=download ? 45000 : 12000;
            request.CachePolicy=new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
            var response=(HttpWebResponse)request.GetResponse();
            if(response.StatusCode==HttpStatusCode.OK) return response;
            using(response) {
                Uri dest;
                int status=(int)response.StatusCode;
                if(!download || status<300 || status>=400 ||
                   !Uri.TryCreate(response.Headers["Location"],UriKind.Absolute,out dest) ||
                   dest.Scheme!="https" || !dest.IsDefaultPort || dest.UserInfo!="" ||
                   (dest.Host!="release-assets.githubusercontent.com" && dest.Host!="objects.githubusercontent.com"))
                    throw new InvalidDataException();
                url=dest.AbsoluteUri;
            }
        }
        throw new InvalidDataException();
    }
    internal static string Fetch() {
        using(var response=Open(Endpoint,false))
        using(var reader=new StreamReader(response.GetResponseStream(),Encoding.UTF8)){
            var buf=new char[262145];
            int n=reader.ReadBlock(buf,0,buf.Length);
            if(n==buf.Length)throw new InvalidDataException();
            return new string(buf,0,n);
        }
    }
    internal void Verify(Stream file) {
        if(file.Length!=package.size) throw new InvalidDataException();
        file.Position=0;
        using(var hash=SHA256.Create()) {
            var actual=BitConverter.ToString(hash.ComputeHash(file)).Replace("-","").ToLowerInvariant();
            if("sha256:"+actual!=package.digest)throw new InvalidDataException();
        }
    }
    internal string Download(string dir, IProgress<int> progress) {
        Directory.CreateDirectory(dir);
        string path=Path.Combine(dir,package.name);
        string temp=path+"."+Guid.NewGuid().ToString("N")+".part";
        try {
            if(File.Exists(path)) {
                try {
                    using(var local=File.OpenRead(path)) Verify(local);
                    return path;
                } catch(InvalidDataException) {File.Delete(path);}
            }
            using(var response=Open(package.browser_download_url,true))
            using(var input=response.GetResponseStream())
            using(var output=new FileStream(temp,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None)) {
                byte[] buf=new byte[131072];
                int count, last=-1;
                while((count=input.Read(buf,0,buf.Length))>0) {
                    if(output.Position+count>package.size)throw new InvalidDataException();
                    output.Write(buf,0,count);
                    int percent=(int)(output.Position*100/package.size);
                    if(percent!=last){ progress.Report(percent); last=percent; }
                }
                Verify(output);
            }
            File.Move(temp,path);
            return path;
        } finally { if(File.Exists(temp))File.Delete(temp); }
    }
}

sealed partial class Workbench {
    readonly Version current=Version.Parse(typeof(Workbench).Assembly.GetName().Version.ToString(3));
    StableBuild newer;
    string phase="idle", installer, info="";
    int percent;
    bool automatic, initialized;
    string updateDir {get{return Path.Combine(profile,"Updates");}}
    string disabled {get{return Path.Combine(updateDir,"disabled");}}
    void NotifyUpdate() {
        if(IsDisposed || allowClose || view.CoreWebView2==null)return;
        string notes=newer==null ? "" : newer.body ?? "";
        view.CoreWebView2.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new {
            kind="updates", current=current.ToString(), automatic, phase, info, percent,
            version=newer==null ? "" : newer.number.ToString(),
            notes=notes.Length>1600 ? notes.Substring(0,1600) : notes,
            bytes=newer==null ? 0 : newer.package.size
        }));
    }
    internal static bool Recent(DateTime written,DateTime now) {
        return written<=now && now-written<TimeSpan.FromDays(1);
    }
    async Task QueryUpdate(bool manual) {
        phase="checking";info="";NotifyUpdate();
        string cache=Path.Combine(updateDir,"stable.json");
        try {
            string text=await Task.Run(delegate {
                Directory.CreateDirectory(updateDir);
                string stamp=Path.Combine(updateDir,"checked");
                if(!manual && File.Exists(stamp) && Recent(File.GetLastWriteTimeUtc(stamp),DateTime.UtcNow)){
                    if(File.Exists(cache) && Recent(File.GetLastWriteTimeUtc(cache),DateTime.UtcNow))
                        return File.ReadAllText(cache);
                    return null;
                }
                File.WriteAllText(stamp,"");
                var json=StableBuild.Fetch();
                StableBuild.Parse(json);
                File.WriteAllText(cache,json);
                return json;
            });
            if(text==null){phase="idle";return;}
            var found=StableBuild.Parse(text);
            newer=found.number>current ? found : null;
            phase=newer==null ? "current" : "available";
        } catch(Exception) {
            phase="error";info="暂时无法从 GitHub 确认版本，请检查网络后重试。";
        } finally {NotifyUpdate();}
    }
    async Task DownloadUpdate(){
        phase="loading";percent=0;info="";NotifyUpdate();
        var progress=new Progress<int>(value=>{if(phase=="loading"){percent=value;NotifyUpdate();}});
        try{
            // Cached metadata is display-only. Only a fresh HTTPS response may authorize a download.
            var fresh=await Task.Run(()=>StableBuild.Parse(StableBuild.Fetch()));
            if(fresh.number!=newer.number || fresh.number<=current){
                newer=fresh.number>current ? fresh : null;
                phase=newer==null ? "current" : "available";
                info="发行版本已变更，请再次确认。";return;
            }
            newer=fresh;
            installer=await Task.Run(()=>newer.Download(updateDir,progress));
            phase="ready";
        }catch(Exception){
            phase="available";info="下载未完成或文件校验失败，未安装任何内容。请重试。";
        } finally {NotifyUpdate();}
    }
    async Task ApplyUpdate(){
        phase="installing";info="";NotifyUpdate();
        try {
            using(var file=File.OpenRead(installer)){
                await Task.Run(()=>newer.Verify(file));
                var core=view.CoreWebView2;
                if(IsDisposed || !loaded || closing || allowClose ||
                   await core.ExecuteScriptAsync("!!document.querySelector('#badge.dirty,#busy:not([hidden])')")!="false"){
                    info="请先保存当前项目并等待任务完成。";phase="ready";return;
                }
                if(MessageBox.Show(this,"将退出智工 CNC 并安装 v"+newer.number+"。请确认其他工作台窗口也已关闭。安装完成后自动重新打开。",Product,
                    MessageBoxButtons.OKCancel,MessageBoxIcon.Information,MessageBoxDefaultButton.Button2)!=DialogResult.OK){
                    phase="ready";return;
                }
                if(closing || IsDisposed || await core.ExecuteScriptAsync("!!document.querySelector('#badge.dirty,#busy:not([hidden])')")!="false"){
                    info="请先保存当前项目并等待任务完成。";phase="ready";return;
                }
                var start=new ProcessStartInfo(installer,"/SILENT /NORESTART /NOCLOSEAPPLICATIONS /ZGUPDATE=1");
                start.UseShellExecute=false;
                start.WorkingDirectory=updateDir;
                using(var process=Process.Start(start)) {
                    if(process==null)throw new IOException();
                }
                allowClose=true; Close();
            }
        }catch(Exception) {
            phase="available";info="无法校验或启动安装包，请重新下载。";
        }finally {NotifyUpdate();}
    }
    async void UpdateCommand(object sender,CoreWebView2WebMessageReceivedEventArgs e) {
        if(IsDisposed || allowClose || closing || view.Source==null || e.Source!=view.Source.AbsoluteUri)return;
        string command;
        try{command=e.TryGetWebMessageAsString();}catch(ArgumentException){return;}
        if(command=="updates:init"){
            if(!initialized){
                initialized=true;automatic=!File.Exists(disabled);
                if(automatic){await QueryUpdate(false);return;}
            }
            NotifyUpdate();return;
        }
        if(!initialized || phase=="installing")return;
        if(command=="updates:on" || command=="updates:off"){
            try{
                Directory.CreateDirectory(updateDir);
                if(command=="updates:on")File.Delete(disabled);else File.WriteAllText(disabled,"");
                automatic=!File.Exists(disabled);
            }catch(Exception){info="无法保存设置，请检查本机目录权限。";}
            NotifyUpdate();return;
        }
        if(phase=="checking" || phase=="loading")return;
        if(command=="updates:check") await QueryUpdate(true);
        else if(command=="updates:download" && phase=="available")await DownloadUpdate();
        else if(command=="updates:install" && phase=="ready")await ApplyUpdate();
    }
}
