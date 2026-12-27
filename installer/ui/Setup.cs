/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Giao diện của bộ cài. Tệp này không tự cài gì: nó gọi lại chính bộ cài NSIS ở chế độ im lặng
// (/S) và vẽ tiến độ. Biên dịch bằng csc có sẵn trong Windows (C# 5) ở scripts\installer.ps1.
//
//   MineSetupUI.exe <bộ cài> <phiên bản> <dung lượng KB> <thư mục cài mặc định>
//
// Mã thoát: 0 = đã cài, 1 = người dùng đóng. Mã khác thì minebrowser.nsi dùng giao diện cũ.

using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Input;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Threading;

[assembly: AssemblyTitle("MineBrowser Setup")]
[assembly: AssemblyProduct("MineBrowser")]
[assembly: AssemblyCompany("MineBrowser Project")]

public sealed class SetupUI
{
    const string LicenseUrl = "https://github.com/diegonguyen86/MineBrowser/blob/main/LICENSE";
    const double BarWidth = 672;
    const double SailFrom = -270;
    const double SailTo = 130;

    readonly string setup;
    readonly string version;
    readonly long totalBytes;
    readonly bool motion = SystemParameters.ClientAreaAnimation;
    readonly DispatcherTimer poll = new DispatcherTimer(DispatcherPriority.Render);

    public readonly Window Window;
    // Đổi được bằng nút ở góc trái.
    bool vietnamese = true;
    bool installing;
    double target;
    double shown;
    int ticks;
    Process worker;
    // Vẽ lại chữ của màn hình kết quả khi đổi ngôn ngữ.
    Action showResult;

    [STAThread]
    public static int Main(string[] args)
    {
        if (args.Length != 4)
        {
            return 87;
        }
        var ui = new SetupUI(args[0], args[1], long.Parse(args[2], CultureInfo.InvariantCulture) * 1024, args[3]);
        var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
        app.Run(ui.Window);
        return ui.Installed ? 0 : 1;
    }

    public bool Installed { get; private set; }

    public SetupUI(string setupPath, string productVersion, long bytes, string folder)
    {
        setup = setupPath;
        version = productVersion;
        totalBytes = Math.Max(1, bytes);
        using (Stream xaml = Assembly.GetExecutingAssembly().GetManifestResourceStream("SetupWindow.xaml"))
        {
            Window = (Window)XamlReader.Load(xaml);
        }

        Get<TextBox>("FolderBox").Text = folder;
        Get<Grid>("DragArea").MouseLeftButtonDown += delegate { Window.DragMove(); };
        Get<Button>("LangButton").Click += delegate { vietnamese = !vietnamese; Translate(); };
        Get<Button>("MinButton").Click += delegate { Window.WindowState = WindowState.Minimized; };
        Get<Button>("CloseButton").Click += delegate { Window.Close(); };
        Get<Button>("InstallButton").Click += delegate { Install(); };
        Get<Button>("OptionsButton").Click += delegate { Show("OptionsPanel"); };
        Get<Button>("BackButton").Click += delegate { Show("WelcomePanel"); };
        Get<Button>("BrowseButton").Click += delegate { Browse(); };
        Get<Button>("ResultButton").Click += delegate { ResultAction(); };
        Get<Button>("ResultClose").Click += delegate { Window.Close(); };
        // Dừng giữa chừng sẽ để lại bản cài dở.
        Window.Closing += (s, e) => e.Cancel = installing;

        poll.Interval = TimeSpan.FromMilliseconds(33);
        poll.Tick += delegate { Tick(); };
        Translate();
        if (motion)
        {
            Animate();
        }
    }

    T Get<T>(string name) where T : class
    {
        return (T)Window.FindName(name);
    }

    string L(string vi, string en)
    {
        return vietnamese ? vi : en;
    }

    // Chữ

    void Translate()
    {
        Window.Title = L("Cài đặt MineBrowser", "MineBrowser Setup");
        Name("LangButton", L("English", "Tiếng Việt"));
        Get<Button>("LangButton").Content = L("EN", "VI");
        Name("MinButton", L("Thu nhỏ", "Minimize"));
        Name("CloseButton", L("Đóng", "Close"));
        Get<TextBlock>("Tagline").Text = L(
            "Thả thuyền ra lướt web, chở video và tệp về bến.",
            "Sail the web, bring videos and files home.");
        Get<Button>("InstallButton").Content = IsMineBrowser(Folder)
            ? L("Cài lại", "Reinstall")
            : L("Cài đặt", "Install");
        Get<Button>("OptionsButton").Content = L("Tuỳ chọn", "Options");

        TextBlock license = Get<TextBlock>("License");
        license.Inlines.Clear();
        license.Inlines.Add(L("Phiên bản ", "Version ") + version + L("  ·  Mã nguồn mở, ", "  ·  Open source, "));
        var link = new Hyperlink(new Run(L("giấy phép MPL 2.0", "MPL 2.0 license")))
        {
            Foreground = new SolidColorBrush(Color.FromRgb(0x57, 0x42, 0x9F))
        };
        link.Click += delegate { Open(LicenseUrl); };
        license.Inlines.Add(link);

        Get<TextBlock>("FolderLabel").Text = L("Cài vào thư mục", "Install in");
        Name("FolderBox", L("Cài vào thư mục", "Install in"));
        Get<Button>("BrowseButton").Content = L("Chọn…", "Browse…");
        Get<CheckBox>("DesktopCheck").Content = L("Tạo biểu tượng trên màn hình", "Create a desktop shortcut");
        Get<Button>("BackButton").Content = L("Xong", "Done");
        Get<TextBlock>("ProgressTitle").Text = L("Thuyền đang về bến…", "Sailing home…");
        Get<TextBlock>("ProgressText").Text = L(
            "Đang chép MineBrowser vào máy, bạn chờ một chút nhé.",
            "Copying MineBrowser to your computer. This takes a moment.");
        Get<Button>("ResultClose").Content = L("Đóng", "Close");
        if (showResult != null)
        {
            showResult();
        }
    }

    void Name(string control, string text)
    {
        var element = Get<FrameworkElement>(control);
        AutomationProperties.SetName(element, text);
        if (element is Button)
        {
            element.ToolTip = text;
        }
    }

    // Thư mục cài

    string Folder
    {
        get { return Get<TextBox>("FolderBox").Text.Trim().TrimEnd('\\'); }
    }

    static bool IsMineBrowser(string folder)
    {
        try
        {
            return File.Exists(Path.Combine(folder, "uninstall.exe")) &&
                File.Exists(Path.Combine(folder, "minebrowser.exe"));
        }
        catch (ArgumentException)
        {
            return false;
        }
    }

    void Browse()
    {
        using (var dialog = new System.Windows.Forms.FolderBrowserDialog())
        {
            dialog.Description = L("Chọn nơi cài MineBrowser", "Choose where to install MineBrowser");
            if (dialog.ShowDialog() != System.Windows.Forms.DialogResult.OK)
            {
                return;
            }
            string picked = dialog.SelectedPath;
            // Không bao giờ cài lẫn vào thư mục đang chứa tệp khác.
            bool used = IsMineBrowser(picked) || !Directory.EnumerateFileSystemEntries(picked).Any();
            Get<TextBox>("FolderBox").Text = used && Path.GetPathRoot(picked) != picked
                ? picked
                : Path.Combine(picked, "MineBrowser");
        }
        Translate();
    }

    // Cài

    void Install()
    {
        string folder = Folder;
        // /D của NSIS chỉ nhận đường dẫn tuyệt đối có ký tự ổ đĩa.
        if (folder.Length < 4 || folder[1] != ':' || folder[2] != '\\' ||
            folder.IndexOfAny(Path.GetInvalidPathChars()) >= 0)
        {
            Fail(5);
            return;
        }
        target = shown = 0;
        installing = true;
        showResult = null;
        Get<Button>("CloseButton").IsEnabled = false;
        Show("ProgressPanel");
        Progress(0);
        Sail(SailFrom, 700);

        string options = Get<CheckBox>("DesktopCheck").IsChecked == true ? "/S" : "/S /NODESKTOP";
        try
        {
            // NSIS yêu cầu /D đứng cuối và không có dấu nháy.
            worker = Process.Start(new ProcessStartInfo(setup, options + " /D=" + folder) { UseShellExecute = false });
        }
        catch (System.ComponentModel.Win32Exception)
        {
            Finish(-1);
            return;
        }
        poll.Start();
    }

    [StructLayout(LayoutKind.Sequential)]
    struct IoCounters
    {
        public ulong Reads, Writes, Others, BytesRead, BytesWritten, BytesOther;
    }

    [DllImport("kernel32.dll")]
    static extern bool GetProcessIoCounters(IntPtr process, out IoCounters counters);

    void Tick()
    {
        if (worker.HasExited)
        {
            target = 1;
            if (worker.ExitCode != 0 || shown > 0.995)
            {
                Finish(worker.ExitCode);
                return;
            }
        }
        else if (ticks++ % 5 == 0)
        {
            // NSIS giải nén từng tệp ra chỗ tạm rồi mới chép vào thư mục cài, nên ghi tổng cộng
            // gấp đôi dung lượng. Đo thư mục cài thì thanh đứng yên lúc giải nén xul.dll.
            IoCounters io;
            if (GetProcessIoCounters(worker.Handle, out io))
            {
                target = Math.Max(target, Math.Min(0.98, io.BytesWritten / 2.0 / totalBytes));
            }
        }
        shown += Math.Min(0.03, (target - shown) * 0.12 + (target > shown ? 0.0008 : 0));
        Progress(Math.Min(shown, 1));
    }

    void Progress(double value)
    {
        Get<TextBlock>("Percent").Text = Math.Floor(value * 100 + 0.5).ToString("0") + "%";
        Get<Border>("Bar").Width = 12 + (BarWidth - 12) * value;
        if (value > 0.01)
        {
            TranslateTransform boat = Get<TranslateTransform>("BoatSail");
            boat.BeginAnimation(TranslateTransform.XProperty, null);
            boat.X = SailFrom + (SailTo - SailFrom) * value;
        }
    }

    void Finish(int code)
    {
        poll.Stop();
        installing = false;
        Get<Button>("CloseButton").IsEnabled = true;
        if (code != 0)
        {
            Fail(code);
            return;
        }
        Installed = true;
        Progress(1);
        Result(
            () => L("Về bến rồi nè!", "Home at last!"),
            () => L("MineBrowser đã sẵn sàng. Mình ra khơi thôi!", "MineBrowser is ready. Time to set sail."),
            () => L("Mở MineBrowser", "Open MineBrowser"));
        Animate("Glow", UIElement.OpacityProperty, 0.25, 1, 700, false);
        Animate("Cheer", UIElement.OpacityProperty, 0, 1, 500, false);
    }

    void Fail(int code)
    {
        Sail(0, 700);
        Result(
            () => L("Chưa cài được", "Not installed yet"),
            () => Reason(code),
            () => L("Thử lại", "Try again"));
    }

    // Mã thoát của installer\minebrowser.nsi.
    string Reason(int code)
    {
        switch (code)
        {
            case 3:
                return L("MineBrowser cần Windows 10 hoặc 11 bản 64-bit.", "MineBrowser needs 64-bit Windows 10 or 11.");
            case 4:
                return L("MineBrowser đang mở. Bạn đóng hết cửa sổ MineBrowser rồi bấm Thử lại nhé.",
                    "MineBrowser is running. Close all its windows, then try again.");
            case 5:
                return L("Không cài được vào thư mục này. Hãy chọn một thư mục trống trong Tuỳ chọn.",
                    "This folder can't be used. Choose an empty folder in Options.");
            case 6:
                return L("Không gỡ được bản MineBrowser cũ. Bạn khởi động lại máy rồi thử lại nhé.",
                    "The previous MineBrowser could not be removed. Restart your computer and try again.");
            default:
                return L("Có lỗi khi chép tệp (mã " + code + "). Kiểm tra dung lượng trống rồi thử lại nhé.",
                    "Files could not be copied (code " + code + "). Check free disk space and try again.");
        }
    }

    void Result(Func<string> title, Func<string> text, Func<string> button)
    {
        showResult = () =>
        {
            Get<TextBlock>("ResultTitle").Text = title();
            Get<TextBlock>("ResultText").Text = text();
            Get<Button>("ResultButton").Content = button();
        };
        showResult();
        Show("ResultPanel");
    }

    void ResultAction()
    {
        if (!Installed)
        {
            showResult = null;
            Show("WelcomePanel");
            return;
        }
        Open(Path.Combine(Folder, "minebrowser.exe"));
        Window.Close();
    }

    static void Open(string target)
    {
        try
        {
            Process.Start(target);
        }
        catch (System.ComponentModel.Win32Exception) { }
    }

    // Chuyển động

    void Show(string panel)
    {
        foreach (string name in new[] { "WelcomePanel", "OptionsPanel", "ProgressPanel", "ResultPanel" })
        {
            Get<Grid>(name).Visibility = name == panel ? Visibility.Visible : Visibility.Collapsed;
        }
        // Phím Enter luôn ứng với nút chính đang thấy.
        Get<Button>("InstallButton").IsDefault = panel == "WelcomePanel";
        Get<Button>("BackButton").IsDefault = panel == "OptionsPanel";
        Get<Button>("ResultButton").IsDefault = panel == "ResultPanel";
        if (panel == "WelcomePanel")
        {
            Translate();
        }
        if (motion)
        {
            Get<Grid>(panel).BeginAnimation(UIElement.OpacityProperty,
                new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(260)));
        }
    }

    void Sail(double x, int milliseconds)
    {
        TranslateTransform boat = Get<TranslateTransform>("BoatSail");
        if (!motion)
        {
            boat.X = x;
            return;
        }
        boat.BeginAnimation(TranslateTransform.XProperty,
            new DoubleAnimation(x, TimeSpan.FromMilliseconds(milliseconds))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseInOut }
            });
    }

    void Animate(string name, DependencyProperty property, double from, double to, int milliseconds, bool forever)
    {
        var animation = new DoubleAnimation(from, to, TimeSpan.FromMilliseconds(motion ? milliseconds : 0));
        if (forever)
        {
            animation.AutoReverse = true;
            animation.RepeatBehavior = RepeatBehavior.Forever;
            animation.EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut };
        }
        ((IAnimatable)Window.FindName(name)).BeginAnimation(property, animation);
    }

    void Flow(string wave, double from, double to, int seconds)
    {
        Get<TranslateTransform>(wave).BeginAnimation(TranslateTransform.XProperty,
            new DoubleAnimation(from, to, TimeSpan.FromSeconds(seconds)) { RepeatBehavior = RepeatBehavior.Forever });
    }

    void Animate()
    {
        // Mỗi con sóng lặp lại sau 380 điểm nên chạy vòng không thấy vết nối.
        Flow("WaveBack", -380, 0, 26);
        Flow("WaveMid", 0, -380, 19);
        Flow("WaveFront", -380, 0, 14);
        Animate("BoatBob", TranslateTransform.YProperty, -3, 4, 1900, true);
        Animate("BoatTilt", RotateTransform.AngleProperty, -2.4, 2.4, 2600, true);
        Animate("CloudA", TranslateTransform.XProperty, -14, 22, 15000, true);
        Animate("CloudB", TranslateTransform.XProperty, 16, -20, 18000, true);
        Animate("CloudC", TranslateTransform.XProperty, -10, 18, 21000, true);
        Animate("StarA", UIElement.OpacityProperty, 1, 0.45, 1700, true);
        Animate("StarB", UIElement.OpacityProperty, 0.35, 1, 2300, true);
        Animate("StarC", UIElement.OpacityProperty, 0.9, 0.3, 2900, true);
    }
}
