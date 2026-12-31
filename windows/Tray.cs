using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

internal sealed class LandiskTray : ApplicationContext
{
    private readonly string root;
    private readonly string dataDirectory;
    private readonly string workspace;
    private readonly string startupName;
    private readonly NotifyIcon tray;
    private readonly System.Windows.Forms.Timer timer;
    private Process ownedNode;
    private IntPtr job = IntPtr.Zero;
    private int port = 6100;
    private bool quitting;
    private bool openWhenReady;
    private DateTime lastStart = DateTime.MinValue;
    private TextWriter log;
    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    [STAThread] private static void Main(string[] args)
    {
        string baseDirectory = AppDomain.CurrentDomain.BaseDirectory;
        string root = File.Exists(Path.Combine(baseDirectory, "server", "index.js")) ? baseDirectory : Path.GetFullPath(Path.Combine(baseDirectory, ".."));
        if (!File.Exists(Path.Combine(root,"server","index.js"))) { MessageBox.Show("请将托盘程序放在网盘的 windows 目录中。", "方寸"); return; }
        bool installed = File.Exists(Path.Combine(baseDirectory, "server", "index.js"));
        string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Fangcun");
        string dataDirectory = installed ? Path.Combine(profile, "state") : Path.Combine(root, "data");
        string workspace = installed ? Path.Combine(profile, "files") : null;
        bool openOnStart = Array.IndexOf(args, "--open") >= 0;
        if (Array.IndexOf(args,"--check") >= 0) { ReadPort(dataDirectory); using(Icon icon = new Icon(Path.Combine(root,"windows","landisk.ico"),32,32)) { if(icon.Width != 32) Environment.Exit(1); } return; }
        string hash; using (SHA256 sha = SHA256.Create()) { hash = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(root))).Replace("-", "").Substring(0,16); }
        bool created;
        using (Mutex mutex = new Mutex(true, @"Local\Landisk-" + hash, out created))
        {
            if (!created) {
                if (openOnStart) OpenPage(ReadPort(dataDirectory), "/");
                return;
            }
            Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new LandiskTray(root, dataDirectory, workspace, installed ? "FangcunBrowser" : "Landisk", openOnStart));
        }
    }
    private LandiskTray(string directory, string data, string defaultWorkspace, string startupEntry, bool openOnStart)
    {
        root = directory;
        dataDirectory = data;
        workspace = defaultWorkspace;
        startupName = startupEntry;
        openWhenReady = openOnStart;
        port = ReadPort(dataDirectory);
        Directory.CreateDirectory(dataDirectory);
        log = TextWriter.Synchronized(new StreamWriter(Path.Combine(dataDirectory,"tray.log"), true, Encoding.UTF8) { AutoFlush = true });
        tray = new NotifyIcon { Icon = new Icon(Path.Combine(root,"windows","landisk.ico"),32,32), Text = "方寸 · 正在启动", Visible = true };
        ContextMenuStrip menu = new ContextMenuStrip();
        menu.Items.Add("打开网盘", null, delegate { Open("/"); }); menu.Items.Add("打开管理端", null, delegate { Open("/admin"); });
        menu.Items.Add("复制局域网地址", null, delegate { Clipboard.SetText(LanAddress()); tray.ShowBalloonTip(2000,"方寸","地址已复制",ToolTipIcon.Info); });
        menu.Items.Add(new ToolStripSeparator());
        ToolStripMenuItem startup = new ToolStripMenuItem("登录 Windows 时启动"); startup.CheckOnClick = true;
        using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunKey)) { startup.Checked = key != null && key.GetValue(startupName) != null; }
        startup.Click += delegate { try { using (RegistryKey key = Registry.CurrentUser.CreateSubKey(RunKey)) { if(startup.Checked) key.SetValue(startupName, "\"" + Application.ExecutablePath + "\""); else key.DeleteValue(startupName,false); } } catch(Exception error) { startup.Checked = !startup.Checked; MessageBox.Show(error.Message,"方寸"); } }; menu.Items.Add(startup);
        menu.Items.Add("重启服务", null, delegate { if(ownedNode == null) { MessageBox.Show("当前服务不是由托盘启动，请通过原启动方式或 Windows 服务重启。","方寸");return;} StopOwned(); port=ReadPort(dataDirectory);lastStart=DateTime.MinValue;StartNode(); });
        menu.Items.Add("退出",null,delegate { quitting=true;timer.Stop();StopOwned();tray.Visible=false;tray.Dispose();ExitThread(); });
        tray.ContextMenuStrip = menu; tray.DoubleClick += delegate { Open("/"); };
        timer=new System.Windows.Forms.Timer { Interval=3000 }; timer.Tick += delegate { Watch(); }; timer.Start(); Watch();
    }
    private static int ReadPort(string directory)
    {
        try { var config = new JavaScriptSerializer().Deserialize<System.Collections.Generic.Dictionary<string,object>>(File.ReadAllText(Path.Combine(directory,"config.json"),Encoding.UTF8));int value=Convert.ToInt32(config["port"]);return value>=1024&&value<=65535?value:6100; } catch { return 6100; }
    }
    private bool Healthy()
    {
        try { HttpWebRequest request=(HttpWebRequest)WebRequest.Create("http://127.0.0.1:"+port+"/api/status");request.Timeout=700;request.ReadWriteTimeout=700;using(WebResponse response=request.GetResponse())using(StreamReader reader=new StreamReader(response.GetResponseStream(),Encoding.UTF8)) { var data=new JavaScriptSerializer().Deserialize<System.Collections.Generic.Dictionary<string,object>>(reader.ReadToEnd());return data.ContainsKey("name")&&Convert.ToString(data["name"])=="方寸"; } } catch { return false; }
    }
    private void Watch()
    {
        if(quitting)return;
        if (Healthy()) {
            tray.Text = "方寸 · 服务已连接";
            if (openWhenReady) {
                openWhenReady = false;
                Open("/");
            }
            return;
        }
        tray.Text="方寸 · 服务未连接";
        if(ownedNode != null) { try { if(!ownedNode.HasExited)return; }catch{} StopOwned(); }
        if(DateTime.Now-lastStart>TimeSpan.FromSeconds(10))StartNode();
    }
    private void StartNode()
    {
        lastStart=DateTime.Now;
        try {
            string executable=Path.Combine(root,"node.exe");if(!File.Exists(executable))executable="node.exe";
            ownedNode=new Process { StartInfo=new ProcessStartInfo(executable,"\""+Path.Combine(root,"server","index.js")+"\"") { WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true,StandardOutputEncoding=Encoding.UTF8,StandardErrorEncoding=Encoding.UTF8 } };
            if (workspace != null) {
                ownedNode.StartInfo.EnvironmentVariables["LANDISK_DATA"] = dataDirectory;
                ownedNode.StartInfo.EnvironmentVariables["LANDISK_WORKSPACE"] = workspace;
                ownedNode.StartInfo.EnvironmentVariables.Remove("LANDISK_PORT");
            }
            ownedNode.OutputDataReceived+=delegate(object sender,DataReceivedEventArgs args){if(args.Data!=null)log.WriteLine(args.Data);};ownedNode.ErrorDataReceived+=delegate(object sender,DataReceivedEventArgs args){if(args.Data!=null)log.WriteLine(args.Data);};
            ownedNode.Start();job=CreateJobObject(IntPtr.Zero,null);
            JOBOBJECT_EXTENDED_LIMIT_INFORMATION info=new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();info.BasicLimitInformation.LimitFlags=0x2000;
            int size=Marshal.SizeOf(info);IntPtr pointer=Marshal.AllocHGlobal(size);
            try { Marshal.StructureToPtr(info,pointer,false);if(!SetInformationJobObject(job,9,pointer,(uint)size)||!AssignProcessToJobObject(job,ownedNode.Handle)){CloseHandle(job);job=IntPtr.Zero;} }finally{Marshal.FreeHGlobal(pointer);}
            ownedNode.BeginOutputReadLine();ownedNode.BeginErrorReadLine();
        }catch(Exception error){log.WriteLine(error.Message);tray.ShowBalloonTip(3000,"方寸启动失败",error.Message,ToolTipIcon.Error);ownedNode=null;}
    }
    private void StopOwned()
    {
        if(job!=IntPtr.Zero){CloseHandle(job);job=IntPtr.Zero;}
        if(ownedNode!=null){try{if(!ownedNode.HasExited)ownedNode.Kill();ownedNode.WaitForExit(3000);}catch{}ownedNode.Dispose();ownedNode=null;}
    }
    private void Open(string suffix)
    {
        OpenPage(port, suffix);
    }
    private static void OpenPage(int servicePort, string suffix)
    {
        try { Process.Start(new ProcessStartInfo("http://localhost:" + servicePort + suffix) { UseShellExecute = true }); }
        catch (Exception error) { MessageBox.Show(error.Message, "方寸"); }
    }
    private string LanAddress(){foreach(IPAddress address in Dns.GetHostAddresses(Dns.GetHostName()))if(address.AddressFamily==System.Net.Sockets.AddressFamily.InterNetwork&&!IPAddress.IsLoopback(address))return "http://"+address+":"+port;return "http://localhost:"+port;}
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode)]private static extern IntPtr CreateJobObject(IntPtr attributes,string name);
    [DllImport("kernel32.dll")]private static extern bool SetInformationJobObject(IntPtr job,int kind,IntPtr info,uint length);
    [DllImport("kernel32.dll")]private static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport("kernel32.dll")]private static extern bool CloseHandle(IntPtr handle);
    [StructLayout(LayoutKind.Sequential)]private struct JOBOBJECT_BASIC_LIMIT_INFORMATION{public long PerProcessUserTimeLimit;public long PerJobUserTimeLimit;public uint LimitFlags;public UIntPtr MinimumWorkingSetSize;public UIntPtr MaximumWorkingSetSize;public uint ActiveProcessLimit;public UIntPtr Affinity;public uint PriorityClass;public uint SchedulingClass;}
    [StructLayout(LayoutKind.Sequential)]private struct IO_COUNTERS{public ulong ReadOperationCount,WriteOperationCount,OtherOperationCount,ReadTransferCount,WriteTransferCount,OtherTransferCount;}
    [StructLayout(LayoutKind.Sequential)]private struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION{public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;public IO_COUNTERS IoInfo;public UIntPtr ProcessMemoryLimit,JobMemoryLimit,PeakProcessMemoryUsed,PeakJobMemoryUsed;}
}
