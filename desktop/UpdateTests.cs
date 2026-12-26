using System;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
class UpdateTests {
    static void Reject(Action f) {
        try { f(); } catch(InvalidDataException){return;}
        throw new Exception("Invalid update accepted");
    }
    static void Main() {
        var name="ZhigongCNC-0.10.0-Windows-x64-Setup.exe";
        var release=new {
            tag_name="v0.10.0",draft=false,prerelease=false,
            assets=new[]{new {
                name=name, size=3, state="uploaded",
                browser_download_url="https://github.com/Ded15-maker/ZhigongCNC/releases/download/v0.10.0/"+name,
                digest="sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
            }}
        };
        var json=new JavaScriptSerializer().Serialize(release);
        var build=StableBuild.Parse(json);
        if(build.number<=new Version(0,9,9))throw new Exception("Version order");
        var now=DateTime.UtcNow;
        if(!Workbench.Recent(now.AddHours(-23),now)||Workbench.Recent(now.AddHours(-24),now)||Workbench.Recent(now.AddDays(1),now))
            throw new Exception("Check interval");
        Reject(()=>StableBuild.Parse(json.Replace("github.com","example.org")));
        Reject(()=>StableBuild.Parse(json.Replace("Ded15-maker","other")));
        Reject(()=>StableBuild.Parse(json.Replace("sha256","md5")));
        Reject(()=>StableBuild.Parse(json.Replace("false","true")));
        Reject(()=>StableBuild.Parse(json.Replace("v0.10.0","v0.10.0-alpha")));
        build.Verify(new MemoryStream(Encoding.ASCII.GetBytes("abc")));
        Reject(()=>build.Verify(new MemoryStream(Encoding.ASCII.GetBytes("abd"))));
        Reject(()=>build.Verify(new MemoryStream(new byte[2])));
        Console.WriteLine("PASS update interval, version ordering, metadata, URL, checksum and length");
    }
}
