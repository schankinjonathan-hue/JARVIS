export function buildWindowsBridgeCorePs(token: string, isAutostart = false): string {
  const safeToken = String(token || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return `
$ErrorActionPreference = 'Stop'
$Token = '${safeToken}'
$Port = 47891
$IsAutostartMode = $${isAutostart ? 'true' : 'false'}

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;

public class JarvisWin32 {
  [StructLayout(LayoutKind.Sequential)]
  public struct POINT {
    public int X;
    public int Y;
  }

  [DllImport("user32.dll")]
  public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

  [DllImport("user32.dll")]
  public static extern bool SetCursorPos(int X, int Y);

  [DllImport("user32.dll")]
  public static extern bool GetCursorPos(out POINT lpPoint);

  [DllImport("user32.dll")]
  public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);

  [DllImport("user32.dll")]
  public static extern bool SetForegroundWindow(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool BringWindowToTop(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

  [DllImport("user32.dll")]
  public static extern bool IsIconic(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();

  [DllImport("user32.dll")]
  public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

  [DllImport("kernel32.dll")]
  public static extern uint GetCurrentThreadId();

  [DllImport("user32.dll")]
  public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

  [DllImport("user32.dll")]
  public static extern bool LockWorkStation();

  public static bool FocusWindow(IntPtr hWnd) {
    if (hWnd == IntPtr.Zero) return false;
    if (IsIconic(hWnd)) {
      ShowWindow(hWnd, 9);
    } else {
      ShowWindow(hWnd, 5);
    }
    IntPtr fg = GetForegroundWindow();
    uint pid = 0;
    uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out pid) : 0;
    uint curThread = GetCurrentThreadId();
    bool attached = false;
    if (fgThread != 0 && fgThread != curThread) {
      attached = AttachThreadInput(curThread, fgThread, true);
    }
    bool ok = SetForegroundWindow(hWnd);
    BringWindowToTop(hWnd);
    if (attached) {
      AttachThreadInput(curThread, fgThread, false);
    }
    return ok;
  }

  public static void SendVkCombo(byte[] modifiers, byte key) {
    foreach (byte m in modifiers) {
      keybd_event(m, 0, 0, UIntPtr.Zero);
    }
    if (key != 0) {
      keybd_event(key, 0, 0, UIntPtr.Zero);
      System.Threading.Thread.Sleep(35);
      keybd_event(key, 0, 2, UIntPtr.Zero);
    } else {
      System.Threading.Thread.Sleep(35);
    }
    for (int i = modifiers.Length - 1; i >= 0; i--) {
      keybd_event(modifiers[i], 0, 2, UIntPtr.Zero);
    }
  }
}

[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IAudioEndpointVolume {
  int RegisterControlChangeNotify(IntPtr pNotify);
  int UnregisterControlChangeNotify(IntPtr pNotify);
  int GetChannelCount(out uint pnChannelCount);
  int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
  int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
  int GetMasterVolumeLevel(out float pfLevelDB);
  int GetMasterVolumeLevelScalar(out float pfLevel);
  int SetChannelVolumeLevel(uint nChannel, float fLevelDB, ref Guid pguidEventContext);
  int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, ref Guid pguidEventContext);
  int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
  int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
  int GetMute(out bool pbMute);
}

[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IMMDevice {
  int Activate(ref Guid id, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object interfacePointer);
}

[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IMMDeviceEnumerator {
  int NotImpl1();
  [PreserveSig]
  int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
}

[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
public class MMDeviceEnumeratorComObject {}

public class JarvisAudio {
  public static bool SetVolumePercent(int pct) {
    try {
      var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
      IMMDevice dev;
      enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
      var iid = typeof(IAudioEndpointVolume).GUID;
      object o;
      dev.Activate(ref iid, 23, IntPtr.Zero, out o);
      var ep = (IAudioEndpointVolume)o;
      var g = Guid.Empty;
      float f = Math.Max(0f, Math.Min(1f, pct / 100f));
      ep.SetMute(false, ref g);
      ep.SetMasterVolumeLevelScalar(f, ref g);
      return true;
    } catch {
      return false;
    }
  }
}
"@

function Send-MediaVk([byte]$vk) {
  [JarvisWin32]::keybd_event($vk, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 30
  [JarvisWin32]::keybd_event($vk, 0, 2, [UIntPtr]::Zero)
}

function Invoke-KeyComboNative([string]$rawKey) {
  $clean = ($rawKey + '').Trim().ToLowerInvariant() -replace '\\s+', ''
  $clean = $clean -replace '^strg\\+', 'ctrl+' -replace '\\+strg\\+', '+ctrl+'
  $clean = $clean -replace '^windows\\+', 'win+' -replace '^win$', 'win'
  $parts = $clean -split '\\+'

  $vkMap = @{
    'win' = 0x5B; 'lwin' = 0x5B; 'windows' = 0x5B;
    'ctrl' = 0x11; 'strg' = 0x11; 'alt' = 0x12; 'shift' = 0x10;
    'enter' = 0x0D; 'return' = 0x0D; 'tab' = 0x09; 'esc' = 0x1B; 'escape' = 0x1B;
    'space' = 0x20; 'leertaste' = 0x20; 'backspace' = 0x08; 'delete' = 0x2E; 'entf' = 0x2E;
    'insert' = 0x2D; 'einfg' = 0x2D; 'home' = 0x24; 'pos1' = 0x24; 'end' = 0x23; 'ende' = 0x23;
    'pageup' = 0x21; 'bildhoch' = 0x21; 'pagedown' = 0x22; 'bildrunter' = 0x22;
    'left' = 0x25; 'links' = 0x25; 'up' = 0x26; 'hoch' = 0x26;
    'right' = 0x27; 'rechts' = 0x27; 'down' = 0x28; 'runter' = 0x28;
    'printscreen' = 0x2C; 'druck' = 0x2C; 'prtsc' = 0x2C;
    'f1' = 0x70; 'f2' = 0x71; 'f3' = 0x72; 'f4' = 0x73; 'f5' = 0x74; 'f6' = 0x75;
    'f7' = 0x76; 'f8' = 0x77; 'f9' = 0x78; 'f10' = 0x79; 'f11' = 0x7A; 'f12' = 0x7B;
    'a' = 0x41; 'b' = 0x42; 'c' = 0x43; 'd' = 0x44; 'e' = 0x45; 'f' = 0x46; 'g' = 0x47;
    'h' = 0x48; 'i' = 0x49; 'j' = 0x4A; 'k' = 0x4B; 'l' = 0x4C; 'm' = 0x4D; 'n' = 0x4E;
    'o' = 0x4F; 'p' = 0x50; 'q' = 0x51; 'r' = 0x52; 's' = 0x53; 't' = 0x54; 'u' = 0x55;
    'v' = 0x56; 'w' = 0x57; 'x' = 0x58; 'y' = 0x59; 'z' = 0x5A;
    '0' = 0x30; '1' = 0x31; '2' = 0x32; '3' = 0x33; '4' = 0x34;
    '5' = 0x35; '6' = 0x36; '7' = 0x37; '8' = 0x38; '9' = 0x39;
    'plus' = 0xBB; 'minus' = 0xBD;
  }

  $mods = New-Object System.Collections.Generic.List[byte]
  [byte]$mainKey = 0
  foreach ($p in $parts) {
    if (-not $p) { continue }
    if ($p -eq 'win' -or $p -eq 'windows' -or $p -eq 'lwin') {
      if ($parts.Count -eq 1) { $mainKey = 0x5B } else { $mods.Add(0x5B) }
    } elseif ($p -eq 'ctrl' -or $p -eq 'strg') {
      $mods.Add(0x11)
    } elseif ($p -eq 'alt') {
      $mods.Add(0x12)
    } elseif ($p -eq 'shift' -or $p -eq 'umschalt') {
      $mods.Add(0x10)
    } elseif ($vkMap.ContainsKey($p)) {
      $mainKey = [byte]$vkMap[$p]
    } else {
      return $false
    }
  }
  if ($mainKey -eq 0 -and $mods.Count -eq 0) { return $false }
  [JarvisWin32]::SendVkCombo($mods.ToArray(), $mainKey)
  return $true
}

function Get-AppDescriptor([string]$rawName) {
  $clean = ($rawName -replace '[^a-zA-Z0-9äöüßÄÖÜ ._-]', '').Trim()
  $key = $clean.ToLowerInvariant() -replace '[^a-z0-9äöüß]', ''
  $map = @{
    'teams' = @{ targets = @('ms-teams:', 'msteams:', 'ms-teams.exe'); procs = @('ms-teams', 'teams'); startAppMatch = 'Teams'; titleHint = 'Teams'; desktop = $true }
    'msteams' = @{ targets = @('ms-teams:', 'msteams:', 'ms-teams.exe'); procs = @('ms-teams', 'teams'); startAppMatch = 'Teams'; titleHint = 'Teams'; desktop = $true }
    'microsoftteams' = @{ targets = @('ms-teams:', 'msteams:', 'ms-teams.exe'); procs = @('ms-teams', 'teams'); startAppMatch = 'Teams'; titleHint = 'Teams'; desktop = $true }
    'word' = @{ targets = @('winword.exe'); procs = @('winword'); startAppMatch = 'Word'; titleHint = 'Word'; desktop = $true }
    'microsoftword' = @{ targets = @('winword.exe'); procs = @('winword'); startAppMatch = 'Word'; titleHint = 'Word'; desktop = $true }
    'excel' = @{ targets = @('excel.exe'); procs = @('excel'); startAppMatch = 'Excel'; titleHint = 'Excel'; desktop = $true }
    'powerpoint' = @{ targets = @('powerpnt.exe'); procs = @('powerpnt'); startAppMatch = 'PowerPoint'; titleHint = 'PowerPoint'; desktop = $true }
    'outlook' = @{ targets = @('outlook.exe', 'olk.exe'); procs = @('olk', 'outlook'); startAppMatch = 'Outlook'; titleHint = 'Outlook'; desktop = $true }
    'onenote' = @{ targets = @('onenote.exe'); procs = @('onenote'); startAppMatch = 'OneNote'; titleHint = 'OneNote'; desktop = $true }
    'notepad' = @{ targets = @('notepad.exe'); procs = @('notepad'); startAppMatch = 'Editor'; titleHint = 'Editor'; desktop = $true }
    'editor' = @{ targets = @('notepad.exe'); procs = @('notepad'); startAppMatch = 'Editor'; titleHint = 'Editor'; desktop = $true }
    'texteditor' = @{ targets = @('notepad.exe'); procs = @('notepad'); startAppMatch = 'Editor'; titleHint = 'Editor'; desktop = $true }
    'rechner' = @{ targets = @('calc.exe', 'calculator:'); procs = @('CalculatorApp', 'calc'); startAppMatch = 'Rechner'; titleHint = 'Rechner'; desktop = $true }
    'taschenrechner' = @{ targets = @('calc.exe', 'calculator:'); procs = @('CalculatorApp', 'calc'); startAppMatch = 'Rechner'; titleHint = 'Rechner'; desktop = $true }
    'calculator' = @{ targets = @('calc.exe', 'calculator:'); procs = @('CalculatorApp', 'calc'); startAppMatch = 'Calculator'; titleHint = 'Calculator'; desktop = $true }
    'calc' = @{ targets = @('calc.exe', 'calculator:'); procs = @('CalculatorApp', 'calc'); startAppMatch = 'Rechner'; titleHint = 'Rechner'; desktop = $true }
    'explorer' = @{ targets = @('explorer.exe'); procs = @('explorer'); startAppMatch = 'Explorer'; titleHint = 'Explorer'; desktop = $true }
    'dateien' = @{ targets = @('explorer.exe'); procs = @('explorer'); startAppMatch = 'Explorer'; titleHint = 'Explorer'; desktop = $true }
    'dateimanager' = @{ targets = @('explorer.exe'); procs = @('explorer'); startAppMatch = 'Explorer'; titleHint = 'Explorer'; desktop = $true }
    'cmd' = @{ targets = @('cmd.exe'); procs = @('cmd', 'WindowsTerminal'); startAppMatch = 'Eingabeaufforderung'; titleHint = 'Eingabeaufforderung'; desktop = $true }
    'eingabeaufforderung' = @{ targets = @('cmd.exe'); procs = @('cmd', 'WindowsTerminal'); startAppMatch = 'Eingabeaufforderung'; titleHint = 'Eingabeaufforderung'; desktop = $true }
    'powershell' = @{ targets = @('powershell.exe'); procs = @('powershell', 'pwsh'); startAppMatch = 'PowerShell'; titleHint = 'PowerShell'; desktop = $true }
    'terminal' = @{ targets = @('wt.exe', 'powershell.exe'); procs = @('WindowsTerminal', 'powershell'); startAppMatch = 'Terminal'; titleHint = 'Terminal'; desktop = $true }
    'paint' = @{ targets = @('mspaint.exe'); procs = @('mspaint'); startAppMatch = 'Paint'; titleHint = 'Paint'; desktop = $true }
    'taskmanager' = @{ targets = @('taskmgr.exe'); procs = @('Taskmgr'); startAppMatch = 'Task-Manager'; titleHint = 'Task-Manager'; desktop = $true }
    'taskmgr' = @{ targets = @('taskmgr.exe'); procs = @('Taskmgr'); startAppMatch = 'Task-Manager'; titleHint = 'Task-Manager'; desktop = $true }
    'einstellungen' = @{ targets = @('ms-settings:'); procs = @('SystemSettings'); startAppMatch = 'Einstellungen'; titleHint = 'Einstellungen'; desktop = $true }
    'settings' = @{ targets = @('ms-settings:'); procs = @('SystemSettings'); startAppMatch = 'Settings'; titleHint = 'Settings'; desktop = $true }
    'chrome' = @{ targets = @('chrome.exe'); procs = @('chrome'); startAppMatch = 'Google Chrome'; titleHint = 'Chrome'; desktop = $true }
    'googlechrome' = @{ targets = @('chrome.exe'); procs = @('chrome'); startAppMatch = 'Google Chrome'; titleHint = 'Chrome'; desktop = $true }
    'edge' = @{ targets = @('msedge.exe'); procs = @('msedge'); startAppMatch = 'Microsoft Edge'; titleHint = 'Edge'; desktop = $true }
    'firefox' = @{ targets = @('firefox.exe'); procs = @('firefox'); startAppMatch = 'Firefox'; titleHint = 'Firefox'; desktop = $true }
    'vscode' = @{ targets = @('code'); procs = @('Code'); startAppMatch = 'Visual Studio Code'; titleHint = 'Visual Studio Code'; desktop = $true }
    'code' = @{ targets = @('code'); procs = @('Code'); startAppMatch = 'Visual Studio Code'; titleHint = 'Visual Studio Code'; desktop = $true }
    'spotify' = @{ targets = @('spotify:'); procs = @('Spotify'); startAppMatch = 'Spotify'; titleHint = 'Spotify'; desktop = $true }
    'discord' = @{ targets = @('discord:'); procs = @('Discord'); startAppMatch = 'Discord'; titleHint = 'Discord'; desktop = $true }
    'steam' = @{ targets = @('steam:'); procs = @('steam', 'steamwebhelper'); startAppMatch = 'Steam'; titleHint = 'Steam'; desktop = $true }
    'slack' = @{ targets = @('slack:'); procs = @('slack'); startAppMatch = 'Slack'; titleHint = 'Slack'; desktop = $true }
    'whatsapp' = @{ targets = @('whatsapp:'); procs = @('WhatsApp'); startAppMatch = 'WhatsApp'; titleHint = 'WhatsApp'; desktop = $true }
    'telegram' = @{ targets = @('tg:'); procs = @('Telegram'); startAppMatch = 'Telegram'; titleHint = 'Telegram'; desktop = $true }
    'zoom' = @{ targets = @('zoommtg:'); procs = @('Zoom'); startAppMatch = 'Zoom'; titleHint = 'Zoom'; desktop = $true }
    'obs' = @{ targets = @('obs64.exe'); procs = @('obs64'); startAppMatch = 'OBS'; titleHint = 'OBS'; desktop = $true }
    'vlc' = @{ targets = @('vlc.exe'); procs = @('vlc'); startAppMatch = 'VLC'; titleHint = 'VLC'; desktop = $true }
    'opera' = @{ targets = @('opera.exe', 'launcher.exe'); procs = @('opera'); startAppMatch = 'Opera'; titleHint = 'Opera'; desktop = $true }
    'brave' = @{ targets = @('brave.exe'); procs = @('brave'); startAppMatch = 'Brave'; titleHint = 'Brave'; desktop = $true }
    'vivaldi' = @{ targets = @('vivaldi.exe'); procs = @('vivaldi'); startAppMatch = 'Vivaldi'; titleHint = 'Vivaldi'; desktop = $true }
    'photoshop' = @{ targets = @('photoshop.exe'); procs = @('Photoshop'); startAppMatch = 'Photoshop'; titleHint = 'Photoshop'; desktop = $true }
    'gimp' = @{ targets = @('gimp.exe'); procs = @('gimp'); startAppMatch = 'GIMP'; titleHint = 'GIMP'; desktop = $true }
    'blender' = @{ targets = @('blender.exe'); procs = @('blender'); startAppMatch = 'Blender'; titleHint = 'Blender'; desktop = $true }
    'capcut' = @{ targets = @('CapCut.exe'); procs = @('CapCut'); startAppMatch = 'CapCut'; titleHint = 'CapCut'; desktop = $true }
    'premiere' = @{ targets = @('Adobe Premiere Pro.exe'); procs = @('Adobe Premiere Pro'); startAppMatch = 'Premiere'; titleHint = 'Premiere'; desktop = $true }
    'minecraft' = @{ targets = @('Minecraft.exe'); procs = @('Minecraft', 'javaw'); startAppMatch = 'Minecraft'; titleHint = 'Minecraft'; desktop = $true }
    'roblox' = @{ targets = @('RobloxPlayerBeta.exe'); procs = @('RobloxPlayerBeta', 'Roblox'); startAppMatch = 'Roblox'; titleHint = 'Roblox'; desktop = $true }
    'epicgames' = @{ targets = @('EpicGamesLauncher.exe'); procs = @('EpicGamesLauncher'); startAppMatch = 'Epic Games'; titleHint = 'Epic Games'; desktop = $true }
    'epic' = @{ targets = @('EpicGamesLauncher.exe'); procs = @('EpicGamesLauncher'); startAppMatch = 'Epic Games'; titleHint = 'Epic Games'; desktop = $true }
    'notion' = @{ targets = @('Notion.exe'); procs = @('Notion'); startAppMatch = 'Notion'; titleHint = 'Notion'; desktop = $true }
    'obsidian' = @{ targets = @('Obsidian.exe'); procs = @('Obsidian'); startAppMatch = 'Obsidian'; titleHint = 'Obsidian'; desktop = $true }
    'figma' = @{ targets = @('Figma.exe'); procs = @('Figma'); startAppMatch = 'Figma'; titleHint = 'Figma'; desktop = $true }
    'audacity' = @{ targets = @('audacity.exe'); procs = @('audacity'); startAppMatch = 'Audacity'; titleHint = 'Audacity'; desktop = $true }
    'snippingtool' = @{ targets = @('SnippingTool.exe', 'ms-screenclip:'); procs = @('SnippingTool', 'ScreenClippingHost'); startAppMatch = 'Snipping'; titleHint = 'Snipping'; desktop = $true }
    'thunderbird' = @{ targets = @('thunderbird.exe'); procs = @('thunderbird'); startAppMatch = 'Thunderbird'; titleHint = 'Thunderbird'; desktop = $true }
    'signal' = @{ targets = @('Signal.exe'); procs = @('Signal'); startAppMatch = 'Signal'; titleHint = 'Signal'; desktop = $true }
    'wordpad' = @{ targets = @('wordpad.exe'); procs = @('wordpad'); startAppMatch = 'WordPad'; titleHint = 'WordPad'; desktop = $true }
    'store' = @{ targets = @('ms-windows-store:'); procs = @('WinStore.App'); startAppMatch = 'Microsoft Store'; titleHint = 'Store'; desktop = $true }
    'microsoftstore' = @{ targets = @('ms-windows-store:'); procs = @('WinStore.App'); startAppMatch = 'Microsoft Store'; titleHint = 'Store'; desktop = $true }
    'youtube' = @{ targets = @('https://www.youtube.com'); procs = @(); desktop = $false }
    'google' = @{ targets = @('https://www.google.com'); procs = @(); desktop = $false }
    'gmail' = @{ targets = @('https://mail.google.com'); procs = @(); desktop = $false }
    'kalender' = @{ targets = @('https://calendar.google.com'); procs = @(); desktop = $false }
    'maps' = @{ targets = @('https://maps.google.com'); procs = @(); desktop = $false }
    'github' = @{ targets = @('https://github.com'); procs = @(); desktop = $false }
    'netflix' = @{ targets = @('https://www.netflix.com'); procs = @(); desktop = $false }
    'twitch' = @{ targets = @('https://www.twitch.tv'); procs = @(); desktop = $false }
    'chatgpt' = @{ targets = @('https://chatgpt.com'); procs = @(); desktop = $false }
    'lmvz' = @{ targets = @('https://www.lmvz.ch'); procs = @(); desktop = $false }
    'chess' = @{ targets = @('https://www.chess.com'); procs = @(); desktop = $false }
    'chesscom' = @{ targets = @('https://www.chess.com'); procs = @(); desktop = $false }
    'schach' = @{ targets = @('https://www.chess.com'); procs = @(); desktop = $false }
    'lichess' = @{ targets = @('https://lichess.org'); procs = @(); desktop = $false }
    'anton' = @{ targets = @('https://anton.app'); procs = @(); desktop = $false }
    'antolin' = @{ targets = @('https://antolin.westermann.de'); procs = @(); desktop = $false }
    'kahoot' = @{ targets = @('https://kahoot.it'); procs = @(); desktop = $false }
    'polizeiflash' = @{ targets = @('https://polizeiflash.ch/karte/'); procs = @(); desktop = $false }
    'polizeiflashch' = @{ targets = @('https://polizeiflash.ch/karte/'); procs = @(); desktop = $false }
    'polizeiflashkarte' = @{ targets = @('https://polizeiflash.ch/karte/'); procs = @(); desktop = $false }
  }
  if ($map.ContainsKey($key)) {
    $d = $map[$key]
    $d.clean = $clean
    $d.key = $key
    return $d
  }
  return @{
    clean = $clean
    key = $key
    targets = @($clean, ($clean + '.exe'))
    procs = @($clean, $key)
    startAppMatch = $clean
    titleHint = $clean
    desktop = $true
  }
}

function Find-AppWindowProcess($desc) {
  $all = Get-Process | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero }
  foreach ($ph in $desc.procs) {
    if (-not $ph) { continue }
    $found = $all | Where-Object { $_.ProcessName -ieq $ph -or $_.ProcessName -like "*$ph*" } | Select-Object -First 1
    if ($found) { return $found }
  }
  if ($desc.titleHint) {
    $byTitle = $all | Where-Object { $_.MainWindowTitle -like "*$($desc.titleHint)*" } | Select-Object -First 1
    if ($byTitle) { return $byTitle }
  }
  if ($desc.key -match 'browser|google|youtube|chess|lmvz|polizeiflash|web') {
    $browserProc = $all | Where-Object { $_.ProcessName -match 'chrome|msedge|firefox|brave|opera|vivaldi' } | Select-Object -First 1
    if ($browserProc) { return $browserProc }
  }
  return $null
}

function Find-InstalledShortcutOrAppPath([string]$query) {
  $q = ($query + '').Trim()
  if (-not $q) { return $null }
  $searchRoots = @(
    (Join-Path $env:APPDATA 'Microsoft\\Windows\\Start Menu\\Programs'),
    (Join-Path $env:ProgramData 'Microsoft\\Windows\\Start Menu\\Programs'),
    [Environment]::GetFolderPath('Desktop'),
    [Environment]::GetFolderPath('CommonDesktopDirectory')
  ) | Where-Object { $_ -and (Test-Path $_) }

  foreach ($root in $searchRoots) {
    try {
      $hit = Get-ChildItem -Path $root -Recurse -Include *.lnk,*.url -ErrorAction SilentlyContinue |
        Where-Object { $_.BaseName -like "*$q*" } |
        Select-Object -First 1
      if ($hit) { return $hit.FullName }
    } catch {}
  }

  $regRoots = @(
    'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths',
    'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths',
    'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\App Paths'
  )
  foreach ($rk in $regRoots) {
    if (-not (Test-Path $rk)) { continue }
    try {
      $sub = Get-ChildItem -Path $rk -ErrorAction SilentlyContinue |
        Where-Object { $_.PSChildName -like "*$q*" } |
        Select-Object -First 1
      if ($sub) {
        $exePath = (Get-ItemProperty -Path $sub.PSPath -ErrorAction SilentlyContinue).'(default)'
        if ($exePath -and (Test-Path $exePath)) { return $exePath }
      }
    } catch {}
  }

  return $null
}

function Start-DesktopOrWebApp([string]$rawName, [string]$fallbackUrl = '') {
  $desc = Get-AppDescriptor $rawName
  if (-not $desc.clean) { return $false }

  if ($desc.desktop) {
    $running = Find-AppWindowProcess $desc
    if ($running) {
      [JarvisWin32]::FocusWindow($running.MainWindowHandle) | Out-Null
      return $true
    }
  }

  if ($desc.desktop -and $desc.startAppMatch) {
    try {
      $startApps = Get-StartApps | Where-Object { $_.Name -like "*$($desc.startAppMatch)*" } | Select-Object -First 1
      if ($startApps -and $startApps.AppID) {
        Start-Process ("shell:AppsFolder\\" + $startApps.AppID)
        return $true
      }
    } catch {}
  }

  if ($desc.desktop) {
    $shortcutOrExe = Find-InstalledShortcutOrAppPath $desc.startAppMatch
    if ($shortcutOrExe) {
      try {
        Start-Process $shortcutOrExe
        return $true
      } catch {}
    }
  }

  foreach ($t in $desc.targets) {
    if (-not $t) { continue }
    try {
      Start-Process $t
      return $true
    } catch {}
  }

  if (-not $desc.desktop -and $fallbackUrl -and ($fallbackUrl -match '^https?://')) {
    try {
      Start-Process $fallbackUrl
      return $true
    } catch {}
  }

  return $false
}

function Ensure-TargetAppReady([string]$rawApp) {
  $desc = Get-AppDescriptor $rawApp
  $existing = Find-AppWindowProcess $desc
  $wasFresh = $false

  if ($existing) {
    [JarvisWin32]::FocusWindow($existing.MainWindowHandle) | Out-Null
    Start-Sleep -Milliseconds 180
  } else {
    $wasFresh = $true
    $launched = Start-DesktopOrWebApp $rawApp ''
    if (-not $launched) { return $false }
    for ($i = 0; $i -lt 40; $i++) {
      Start-Sleep -Milliseconds 200
      $existing = Find-AppWindowProcess $desc
      if ($existing -and $existing.MainWindowHandle -ne [IntPtr]::Zero) {
        try { $existing.WaitForInputIdle(2500) | Out-Null } catch {}
        [JarvisWin32]::FocusWindow($existing.MainWindowHandle) | Out-Null
        Start-Sleep -Milliseconds 420
        break
      }
    }
  }

  if (-not $existing) { return $false }

  if (($desc.key -eq 'word' -or $desc.key -eq 'microsoftword') -and $wasFresh) {
    Start-Sleep -Milliseconds 450
    [JarvisWin32]::FocusWindow($existing.MainWindowHandle) | Out-Null
    $existing.Refresh()
    if ($existing.MainWindowTitle -notmatch 'Dokument|Document|\\.doc') {
      [System.Windows.Forms.SendKeys]::SendWait('^n')
      Start-Sleep -Milliseconds 750
      $refreshed = Find-AppWindowProcess $desc
      if ($refreshed) {
        [JarvisWin32]::FocusWindow($refreshed.MainWindowHandle) | Out-Null
        Start-Sleep -Milliseconds 180
      }
    }
  }

  return $true
}

function Capture-DesktopJpegBase64([int]$maxWidth = 1280, [bool]$saveToDisk = $false) {
  $vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $bmp = New-Object System.Drawing.Bitmap($vs.Width, $vs.Height)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($vs.Left, $vs.Top, 0, 0, $bmp.Size)
  $g.Dispose()

  $savedPath = ''
  if ($saveToDisk) {
    try {
      $picDir = [Environment]::GetFolderPath('MyPictures')
      if (-not $picDir) { $picDir = [Environment]::GetFolderPath('Desktop') }
      $stamp = (Get-Date).ToString('yyyyMMdd-HHmmss')
      $savedPath = Join-Path $picDir ("jarvis-screenshot-" + $stamp + ".jpg")
      $bmp.Save($savedPath, [System.Drawing.Imaging.ImageFormat]::Jpeg)
    } catch {}
  }

  $targetW = $vs.Width
  $targetH = $vs.Height
  $finalBmp = $bmp
  if ($maxWidth -gt 0 -and $vs.Width -gt $maxWidth) {
    $ratio = $maxWidth / [double]$vs.Width
    $targetW = $maxWidth
    $targetH = [Math]::Max(64, [int][Math]::Round($vs.Height * $ratio))
    $scaled = New-Object System.Drawing.Bitmap($targetW, $targetH)
    $gs = [System.Drawing.Graphics]::FromImage($scaled)
    $gs.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $gs.DrawImage($bmp, 0, 0, $targetW, $targetH)
    $gs.Dispose()
    $bmp.Dispose()
    $finalBmp = $scaled
  }

  $ms = New-Object System.IO.MemoryStream
  $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
  if ($codec) {
    $ep = New-Object System.Drawing.Imaging.EncoderParameters(1)
    $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]75)
    $finalBmp.Save($ms, $codec, $ep)
  } else {
    $finalBmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Jpeg)
  }
  $finalBmp.Dispose()
  $b64 = [Convert]::ToBase64String($ms.ToArray())
  $ms.Dispose()
  return @{
    imageBase64 = $b64
    width = $targetW
    height = $targetH
    savedPath = $savedPath
  }
}

function Clamp-ScreenCoords([int]$x, [int]$y) {
  $vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $cx = [Math]::Max($vs.Left, [Math]::Min($vs.Right - 1, $x))
  $cy = [Math]::Max($vs.Top, [Math]::Min($vs.Bottom - 1, $y))
  return @($cx, $cy)
}

function Move-CursorSmooth([int]$targetX, [int]$targetY, [bool]$smooth = $true) {
  $clamped = Clamp-ScreenCoords $targetX $targetY
  $tx = $clamped[0]
  $ty = $clamped[1]

  if ($smooth) {
    $pt = New-Object JarvisWin32+POINT
    [JarvisWin32]::GetCursorPos([ref]$pt) | Out-Null
    $sx = $pt.X
    $sy = $pt.Y
    $steps = 14
    for ($s = 1; $s -lt $steps; $s++) {
      $t = $s / [double]$steps
      $ease = 1.0 - [Math]::Pow(1.0 - $t, 2.0)
      $nx = [int][Math]::Round($sx + ($tx - $sx) * $ease)
      $ny = [int][Math]::Round($sy + ($ty - $sy) * $ease)
      [JarvisWin32]::SetCursorPos($nx, $ny) | Out-Null
      Start-Sleep -Milliseconds 12
    }
  }
  [JarvisWin32]::SetCursorPos($tx, $ty) | Out-Null
  return @($tx, $ty)
}

function Resolve-TargetCoords($cmd) {
  $pt = New-Object JarvisWin32+POINT
  [JarvisWin32]::GetCursorPos([ref]$pt) | Out-Null
  $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds

  if ($null -ne $cmd.xPercent -or $null -ne $cmd.yPercent) {
    $xp = if ($null -ne $cmd.xPercent) { [double]$cmd.xPercent } else { 50.0 }
    $yp = if ($null -ne $cmd.yPercent) { [double]$cmd.yPercent } else { 50.0 }
    $xp = [Math]::Max(0.0, [Math]::Min(100.0, $xp))
    $yp = [Math]::Max(0.0, [Math]::Min(100.0, $yp))
    $tx = $bounds.X + [int][Math]::Round($bounds.Width * ($xp / 100.0))
    $ty = $bounds.Y + [int][Math]::Round($bounds.Height * ($yp / 100.0))
    return @($tx, $ty, $true)
  }
  if ($null -ne $cmd.x -and $null -ne $cmd.y) {
    return @([int]$cmd.x, [int]$cmd.y, $true)
  }

  $tgt = ($cmd.target + '').Trim().ToLowerInvariant()
  if ($tgt -match 'mitte|center|zentrum') {
    return @($bounds.X + [int]($bounds.Width * 0.5), $bounds.Y + [int]($bounds.Height * 0.5), $true)
  } elseif ($tgt -match 'oben\\s*links|top[-\\s]*left') {
    return @($bounds.X + [int]($bounds.Width * 0.1), $bounds.Y + [int]($bounds.Height * 0.1), $true)
  } elseif ($tgt -match 'oben\\s*rechts|top[-\\s]*right') {
    return @($bounds.X + [int]($bounds.Width * 0.9), $bounds.Y + [int]($bounds.Height * 0.1), $true)
  } elseif ($tgt -match 'unten\\s*links|bottom[-\\s]*left') {
    return @($bounds.X + [int]($bounds.Width * 0.1), $bounds.Y + [int]($bounds.Height * 0.9), $true)
  } elseif ($tgt -match 'unten\\s*rechts|bottom[-\\s]*right') {
    return @($bounds.X + [int]($bounds.Width * 0.9), $bounds.Y + [int]($bounds.Height * 0.9), $true)
  } elseif ($tgt -match 'taskleiste|taskbar') {
    return @($bounds.X + [int]($bounds.Width * 0.5), $bounds.Y + $bounds.Height - 22, $true)
  } elseif ($tgt -match '^start') {
    return @($bounds.X + [int]($bounds.Width * 0.42), $bounds.Y + $bounds.Height - 22, $true)
  }

  $dist = if ($null -ne $cmd.distance) { [int]$cmd.distance } else { 200 }
  $dist = [Math]::Max(20, [Math]::Min(1600, $dist))
  $dx = if ($null -ne $cmd.dx) { [int]$cmd.dx } else { 0 }
  $dy = if ($null -ne $cmd.dy) { [int]$cmd.dy } else { 0 }
  $dir = ($cmd.direction + '').ToLowerInvariant()
  if ($dir -eq 'left') { $dx = -$dist }
  elseif ($dir -eq 'right') { $dx = $dist }
  elseif ($dir -eq 'up') { $dy = -$dist }
  elseif ($dir -eq 'down') { $dy = $dist }

  if ($dx -ne 0 -or $dy -ne 0) {
    return @($pt.X + $dx, $pt.Y + $dy, $true)
  }
  return @($pt.X, $pt.Y, $false)
}

function Invoke-MouseClick([string]$button = 'left', [bool]$doubleClick = $false) {
  $b = ($button + '').ToLowerInvariant()
  if ($b -eq 'right') {
    [JarvisWin32]::mouse_event(0x0008, 0, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 25
    [JarvisWin32]::mouse_event(0x0010, 0, 0, 0, [UIntPtr]::Zero)
  } elseif ($b -eq 'middle') {
    [JarvisWin32]::mouse_event(0x0020, 0, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 25
    [JarvisWin32]::mouse_event(0x0040, 0, 0, 0, [UIntPtr]::Zero)
  } else {
    [JarvisWin32]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 25
    [JarvisWin32]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
    if ($doubleClick) {
      Start-Sleep -Milliseconds 65
      [JarvisWin32]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
      Start-Sleep -Milliseconds 25
      [JarvisWin32]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
    }
  }
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$Port/")
$listener.Start()
if (-not $IsAutostartMode) {
  Write-Host ""
  Write-Host "  J.A.R.V.I.S. PC-Steuerung aktiv auf http://127.0.0.1:$Port" -ForegroundColor Cyan
  Write-Host "  Vollzugriff auf Maus, Tastatur, Apps, Fenster, Ordner, Bildschirm & System bereit." -ForegroundColor DarkGray
  Write-Host ""
}

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $req = $ctx.Request
  $res = $ctx.Response
  $res.Headers.Add('Access-Control-Allow-Origin', '*')
  $res.Headers.Add('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  $res.Headers.Add('Access-Control-Allow-Headers', 'Content-Type, X-Jarvis-Token')
  $res.Headers.Add('Access-Control-Allow-Private-Network', 'true')

  $jsonOut = '{"ok":false}'
  $statusCode = 200

  try {
    if ($req.HttpMethod -eq 'OPTIONS') {
      $res.StatusCode = 204
      $res.Close()
      continue
    }

    if ($req.Url.AbsolutePath -eq '/health') {
      $hostInfo = @{
        ok = $true
        platform = 'windows'
        hostname = $env:COMPUTERNAME
        bridge = 'powershell'
        autostart = $IsAutostartMode
        capabilities = @('mouse','keyboard','apps','windows','screen_capture','files','volume','brightness','system','shell')
      }
      $jsonOut = $hostInfo | ConvertTo-Json -Compress
    } elseif ($req.Url.AbsolutePath -eq '/execute' -and $req.HttpMethod -eq 'POST') {
      $provided = $req.Headers['X-Jarvis-Token']
      if ($provided -ne $Token) {
        $statusCode = 403
        $jsonOut = '{"ok":false,"message":"Ungueltiges Pairing-Token."}'
      } else {
        $reader = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
        $bodyRaw = $reader.ReadToEnd()
        $reader.Close()
        $cmd = $bodyRaw | ConvertFrom-Json
        $action = ($cmd.action + '').ToLowerInvariant()

        if ($action -eq 'open_tab' -or $action -eq 'open_url' -or $action -eq 'search_web') {
          $url = ($cmd.url + '').Trim()
          if (-not $url -and $cmd.query) {
            $url = 'https://www.google.com/search?q=' + [System.Uri]::EscapeDataString(($cmd.query + '').Trim())
          }
          if ($url -match '^https?://') {
            Start-Process $url
            $jsonOut = (@{ ok = $true; message = "Tab geoeffnet: $url" } | ConvertTo-Json -Compress)
          } else {
            $statusCode = 400
            $jsonOut = '{"ok":false,"message":"Nur http/https URLs erlaubt."}'
          }
        } elseif ($action -eq 'launch_app') {
          $rawApp = ($cmd.appName + '')
          if (-not $rawApp) { $rawApp = ($cmd.target + '') }
          $launched = Start-DesktopOrWebApp $rawApp ($cmd.url + '')
          if ($launched) {
            $jsonOut = (@{ ok = $true; message = "$rawApp wird gestartet." } | ConvertTo-Json -Compress)
          } else {
            $jsonOut = (@{ ok = $false; message = "Programm '$rawApp' wurde auf diesem PC nicht gefunden." } | ConvertTo-Json -Compress)
          }
        } elseif ($action -eq 'type_text') {
          $txt = ($cmd.text + '')
          $targetApp = ($cmd.targetApp + '').Trim()
          if (-not $targetApp) { $targetApp = ($cmd.appName + '').Trim() }
          if ($txt.Length -gt 0) {
            if ($targetApp) {
              $ready = Ensure-TargetAppReady $targetApp
              if (-not $ready) {
                $statusCode = 400
                $jsonOut = (@{ ok = $false; message = "Konnte '$targetApp' nicht fuer die Texteingabe oeffnen." } | ConvertTo-Json -Compress)
                $res.StatusCode = $statusCode
                $res.ContentType = 'application/json; charset=utf-8'
                $bytes = [System.Text.Encoding]::UTF8.GetBytes($jsonOut)
                $res.OutputStream.Write($bytes, 0, $bytes.Length)
                $res.Close()
                continue
              }
            }
            if ($null -ne $cmd.xPercent -or $null -ne $cmd.yPercent -or ($null -ne $cmd.x -and $null -ne $cmd.y)) {
              $clickCoords = Resolve-TargetCoords $cmd
              if ($clickCoords[2]) {
                Move-CursorSmooth $clickCoords[0] $clickCoords[1] $true | Out-Null
                Start-Sleep -Milliseconds 40
                Invoke-MouseClick 'left' $false
                Start-Sleep -Milliseconds 120
              }
            }
            if ($cmd.clearFirst -eq $true) {
              [System.Windows.Forms.SendKeys]::SendWait('^a')
              Start-Sleep -Milliseconds 60
            }
            $pasteText = if ($cmd.submit -eq $true) { ($txt -replace "[\\r\\n]+$", "") } else { $txt }
            Set-Clipboard -Value $pasteText
            Start-Sleep -Milliseconds 100
            [System.Windows.Forms.SendKeys]::SendWait('^v')
            if ($cmd.submit -eq $true) {
              Start-Sleep -Milliseconds 90
              [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
            }
            $msgOut = if ($targetApp) { "Text direkt in $targetApp geschrieben." } else { "Text direkt eingegeben." }
            $jsonOut = (@{ ok = $true; message = $msgOut } | ConvertTo-Json -Compress)
          } else {
            $statusCode = 400
            $jsonOut = '{"ok":false,"message":"Kein Text angegeben."}'
          }
        } elseif ($action -eq 'mouse_move') {
          $coords = Resolve-TargetCoords $cmd
          $smooth = if ($cmd.smooth -eq $false) { $false } else { $true }
          $moved = Move-CursorSmooth $coords[0] $coords[1] $smooth
          $jsonOut = (@{ ok = $true; x = $moved[0]; y = $moved[1]; message = "Mauszeiger bewegt." } | ConvertTo-Json -Compress)
        } elseif ($action -eq 'mouse_click') {
          $coords = Resolve-TargetCoords $cmd
          if ($coords[2]) {
            Move-CursorSmooth $coords[0] $coords[1] $true | Out-Null
            Start-Sleep -Milliseconds 40
          }
          $btn = if ($cmd.button) { ($cmd.button + '') } else { 'left' }
          $dbl = ($cmd.doubleClick -eq $true)
          Invoke-MouseClick $btn $dbl
          $jsonOut = (@{ ok = $true; message = "Mausklick ausgefuehrt." } | ConvertTo-Json -Compress)
        } elseif ($action -eq 'mouse_scroll') {
          $amt = if ($null -ne $cmd.amount) { [Math]::Max(1, [Math]::Min(20, [int]$cmd.amount)) } else { 3 }
          $dir = ($cmd.direction + '').ToLowerInvariant()
          if ($dir -eq 'up' -or $dir -eq 'top') {
            [JarvisWin32]::mouse_event(0x0800, 0, 0, 120 * $amt, [UIntPtr]::Zero)
          } else {
            [JarvisWin32]::mouse_event(0x0800, 0, 0, -120 * $amt, [UIntPtr]::Zero)
          }
          $jsonOut = '{"ok":true,"message":"Mausrad gescrollt."}'
        } elseif ($action -eq 'mouse_drag') {
          $boundsDrag = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
          if ($null -ne $cmd.fromXPercent -or $null -ne $cmd.fromYPercent) {
            $fxp = if ($null -ne $cmd.fromXPercent) { [Math]::Max(0.0, [Math]::Min(100.0, [double]$cmd.fromXPercent)) } else { 50.0 }
            $fyp = if ($null -ne $cmd.fromYPercent) { [Math]::Max(0.0, [Math]::Min(100.0, [double]$cmd.fromYPercent)) } else { 50.0 }
            $fx = $boundsDrag.X + [int][Math]::Round($boundsDrag.Width * ($fxp / 100.0))
            $fy = $boundsDrag.Y + [int][Math]::Round($boundsDrag.Height * ($fyp / 100.0))
            Move-CursorSmooth $fx $fy $true | Out-Null
            Start-Sleep -Milliseconds 45
          } elseif ($null -ne $cmd.fromX -and $null -ne $cmd.fromY) {
            Move-CursorSmooth ([int]$cmd.fromX) ([int]$cmd.fromY) $true | Out-Null
            Start-Sleep -Milliseconds 45
          }
          [JarvisWin32]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
          Start-Sleep -Milliseconds 50
          $coords = Resolve-TargetCoords $cmd
          Move-CursorSmooth $coords[0] $coords[1] $true | Out-Null
          Start-Sleep -Milliseconds 50
          [JarvisWin32]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
          $jsonOut = '{"ok":true,"message":"Maus gezogen."}'
        } elseif ($action -eq 'press_key' -or $action -eq 'hotkey') {
          $kName = ($cmd.key + '')
          if (-not $kName) { $kName = ($cmd.keys + '') }
          $kl = ($kName + '').Trim().ToLowerInvariant()
          if ($kl -eq 'playpause' -or $kl -eq 'play' -or $kl -eq 'pause') {
            Send-MediaVk 0xB3
            $jsonOut = '{"ok":true,"message":"Medientaste ausgefuehrt."}'
          } elseif ($kl -eq 'next') {
            Send-MediaVk 0xB0
            $jsonOut = '{"ok":true,"message":"Naechster Titel."}'
          } elseif ($kl -eq 'prev' -or $kl -eq 'previous') {
            Send-MediaVk 0xB1
            $jsonOut = '{"ok":true,"message":"Vorheriger Titel."}'
          } elseif ($kl -eq 'volumemute' -or $kl -eq 'mute') {
            Send-MediaVk 0xAD
            $jsonOut = '{"ok":true,"message":"Ton umgeschaltet."}'
          } elseif ($kl -eq 'volumeup') {
            Send-MediaVk 0xAF; Send-MediaVk 0xAF
            $jsonOut = '{"ok":true,"message":"Lautstaerke erhoeht."}'
          } elseif ($kl -eq 'volumedown') {
            Send-MediaVk 0xAE; Send-MediaVk 0xAE
            $jsonOut = '{"ok":true,"message":"Lautstaerke verringert."}'
          } else {
            $okCombo = Invoke-KeyComboNative $kName
            if ($okCombo) {
              $jsonOut = (@{ ok = $true; message = "Taste '$kName' ausgefuehrt." } | ConvertTo-Json -Compress)
            } else {
              [System.Windows.Forms.SendKeys]::SendWait($kName)
              $jsonOut = (@{ ok = $true; message = "Taste '$kName' gesendet." } | ConvertTo-Json -Compress)
            }
          }
        } elseif ($action -eq 'volume') {
          $va = ($cmd.volumeAction + '').ToLowerInvariant()
          if ($null -ne $cmd.level) {
            $lvl = [Math]::Max(0, [Math]::Min(100, [int]$cmd.level))
            $setOk = [JarvisAudio]::SetVolumePercent($lvl)
            $jsonOut = (@{ ok = $setOk; message = "Lautstaerke auf $lvl% gesetzt." } | ConvertTo-Json -Compress)
          } elseif ($va -eq 'mute' -or $va -eq 'unmute') {
            Send-MediaVk 0xAD
            $jsonOut = '{"ok":true,"message":"Ton umgeschaltet."}'
          } elseif ($va -eq 'up') {
            Send-MediaVk 0xAF; Send-MediaVk 0xAF; Send-MediaVk 0xAF
            $jsonOut = '{"ok":true,"message":"Lautstaerke erhoeht."}'
          } elseif ($va -eq 'down') {
            Send-MediaVk 0xAE; Send-MediaVk 0xAE; Send-MediaVk 0xAE
            $jsonOut = '{"ok":true,"message":"Lautstaerke verringert."}'
          } else {
            $jsonOut = '{"ok":true,"message":"Lautstaerke angepasst."}'
          }
        } elseif ($action -eq 'clipboard_copy') {
          Set-Clipboard -Value ($cmd.text + '')
          $jsonOut = '{"ok":true,"message":"In Windows-Zwischenablage kopiert."}'
        } elseif ($action -eq 'capture_screen') {
          $mw = if ($null -ne $cmd.maxWidth) { [int]$cmd.maxWidth } else { 1280 }
          $saveDisk = ($cmd.saveToDisk -eq $true)
          $cap = Capture-DesktopJpegBase64 $mw $saveDisk
          $jsonOut = (@{
            ok = $true
            imageBase64 = $cap.imageBase64
            width = $cap.width
            height = $cap.height
            savedPath = $cap.savedPath
            message = if ($cap.savedPath) { "Bildschirmfoto gespeichert: $($cap.savedPath)" } else { "Desktop erfasst." }
          } | ConvertTo-Json -Compress)
        } elseif ($action -eq 'list_windows') {
          $fg = [JarvisWin32]::GetForegroundWindow()
          $wins = @(Get-Process | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero -and $_.MainWindowTitle } | ForEach-Object {
            @{
              process = $_.ProcessName
              title = $_.MainWindowTitle
              active = ($_.MainWindowHandle -eq $fg)
            }
          })
          $jsonOut = (@{ ok = $true; windows = $wins; message = "$($wins.Count) offene Fenster gefunden." } | ConvertTo-Json -Depth 4 -Compress)
        } elseif ($action -eq 'window_control') {
          $wa = ($cmd.windowAction + '').ToLowerInvariant()
          if (-not $wa) { $wa = 'focus' }
          $tApp = ($cmd.targetApp + '').Trim()
          if (-not $tApp) { $tApp = ($cmd.target + '').Trim() }

          if ($wa -eq 'show_desktop') {
            $shell = New-Object -ComObject Shell.Application
            $shell.ToggleDesktop()
            $jsonOut = '{"ok":true,"message":"Desktop umgeschaltet."}'
          } elseif ($wa -eq 'switch') {
            Invoke-KeyComboNative 'alt+tab' | Out-Null
            $jsonOut = '{"ok":true,"message":"Fenster gewechselt."}'
          } else {
            $targetHwnd = [JarvisWin32]::GetForegroundWindow()
            $targetProc = $null
            if ($tApp) {
              $descW = Get-AppDescriptor $tApp
              $targetProc = Find-AppWindowProcess $descW
              if ($targetProc) { $targetHwnd = $targetProc.MainWindowHandle }
            }
            if ($wa -eq 'minimize') {
              [JarvisWin32]::ShowWindow($targetHwnd, 6) | Out-Null
              $jsonOut = '{"ok":true,"message":"Fenster minimiert."}'
            } elseif ($wa -eq 'maximize') {
              [JarvisWin32]::FocusWindow($targetHwnd) | Out-Null
              [JarvisWin32]::ShowWindow($targetHwnd, 3) | Out-Null
              $jsonOut = '{"ok":true,"message":"Fenster maximiert."}'
            } elseif ($wa -eq 'restore') {
              [JarvisWin32]::ShowWindow($targetHwnd, 9) | Out-Null
              $jsonOut = '{"ok":true,"message":"Fenster wiederhergestellt."}'
            } elseif ($wa -eq 'snap_left') {
              [JarvisWin32]::FocusWindow($targetHwnd) | Out-Null
              Start-Sleep -Milliseconds 90
              Invoke-KeyComboNative 'win+left' | Out-Null
              $jsonOut = '{"ok":true,"message":"Fenster links angedockt."}'
            } elseif ($wa -eq 'snap_right') {
              [JarvisWin32]::FocusWindow($targetHwnd) | Out-Null
              Start-Sleep -Milliseconds 90
              Invoke-KeyComboNative 'win+right' | Out-Null
              $jsonOut = '{"ok":true,"message":"Fenster rechts angedockt."}'
            } elseif ($wa -eq 'close') {
              if ($targetProc) { $targetProc.CloseMainWindow() | Out-Null }
              else { [JarvisWin32]::PostMessage($targetHwnd, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }
              $jsonOut = '{"ok":true,"message":"Fenster wird geschlossen."}'
            } elseif ($wa -eq 'kill' -and $targetProc) {
              Stop-Process -Id $targetProc.Id -Force
              $jsonOut = (@{ ok = $true; message = "$($targetProc.ProcessName) beendet." } | ConvertTo-Json -Compress)
            } else {
              if ($targetHwnd -ne [IntPtr]::Zero) {
                [JarvisWin32]::FocusWindow($targetHwnd) | Out-Null
                $jsonOut = '{"ok":true,"message":"Fenster in den Vordergrund geholt."}'
              } else {
                $jsonOut = '{"ok":false,"message":"Kein passendes Fenster gefunden."}'
              }
            }
          }
        } elseif ($action -eq 'open_path') {
          $rawPath = ($cmd.path + '').Trim()
          if (-not $rawPath) { $rawPath = ($cmd.target + '').Trim() }
          $pk = $rawPath.ToLowerInvariant() -replace '[^a-z0-9äöüß]', ''
          $specialMap = @{
            'desktop' = [Environment]::GetFolderPath('Desktop')
            'downloads' = (Join-Path $env:USERPROFILE 'Downloads')
            'download' = (Join-Path $env:USERPROFILE 'Downloads')
            'dokumente' = [Environment]::GetFolderPath('MyDocuments')
            'documents' = [Environment]::GetFolderPath('MyDocuments')
            'bilder' = [Environment]::GetFolderPath('MyPictures')
            'pictures' = [Environment]::GetFolderPath('MyPictures')
            'musik' = [Environment]::GetFolderPath('MyMusic')
            'music' = [Environment]::GetFolderPath('MyMusic')
            'videos' = [Environment]::GetFolderPath('MyVideos')
            'home' = $env:USERPROFILE
            'benutzer' = $env:USERPROFILE
            'papierkorb' = 'shell:RecycleBinFolder'
            'recyclebin' = 'shell:RecycleBinFolder'
          }
          $resolved = if ($specialMap.ContainsKey($pk)) { $specialMap[$pk] } else { [Environment]::ExpandEnvironmentVariables($rawPath) }
          if ($resolved -like 'shell:*' -or (Test-Path $resolved)) {
            Start-Process explorer.exe $resolved
            $jsonOut = (@{ ok = $true; message = "Ordner/Datei geoeffnet: $resolved" } | ConvertTo-Json -Compress)
          } else {
            $statusCode = 404
            $jsonOut = (@{ ok = $false; message = "Pfad nicht gefunden: $resolved" } | ConvertTo-Json -Compress)
          }
        } elseif ($action -eq 'system_control') {
          $sa = ($cmd.systemAction + '').ToLowerInvariant()
          if ($sa -eq 'lock') {
            [JarvisWin32]::LockWorkStation() | Out-Null
            $jsonOut = '{"ok":true,"message":"Computer wird gesperrt."}'
          } elseif ($sa -eq 'sleep') {
            Start-Process rundll32.exe 'powrprof.dll,SetSuspendState 0,1,0'
            $jsonOut = '{"ok":true,"message":"Ruhezustand wird aktiviert."}'
          } elseif ($sa -eq 'shutdown') {
            Start-Process shutdown.exe '/s /t 5'
            $jsonOut = '{"ok":true,"message":"PC faehrt in 5 Sekunden herunter."}'
          } elseif ($sa -eq 'restart') {
            Start-Process shutdown.exe '/r /t 5'
            $jsonOut = '{"ok":true,"message":"PC startet in 5 Sekunden neu."}'
          } elseif ($sa -eq 'cancel_shutdown') {
            Start-Process shutdown.exe '/a'
            $jsonOut = '{"ok":true,"message":"Herunterfahren abgebrochen."}'
          } elseif ($sa -eq 'brightness_up' -or $sa -eq 'brightness_down' -or $sa -eq 'brightness_set') {
            $cur = 70
            try {
              $bObj = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1
              $cur = [int]$bObj.CurrentBrightness
            } catch {}
            $nextB = if ($sa -eq 'brightness_set' -and $null -ne $cmd.level) { [int]$cmd.level } elseif ($sa -eq 'brightness_up') { $cur + 15 } else { $cur - 15 }
            $nextB = [Math]::Max(5, [Math]::Min(100, $nextB))
            try {
              $mObj = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Select-Object -First 1
              Invoke-CimMethod -InputObject $mObj -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = $nextB } | Out-Null
              $jsonOut = (@{ ok = $true; message = "Bildschirmhelligkeit auf $nextB% eingestellt." } | ConvertTo-Json -Compress)
            } catch {
              $jsonOut = '{"ok":false,"message":"Helligkeit wird von diesem Desktop-Monitor nicht per WMI unterstuetzt."}'
            }
          } elseif ($sa -eq 'dark_mode' -or $sa -eq 'light_mode') {
            $val = if ($sa -eq 'dark_mode') { 0 } else { 1 }
            $regPath = 'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize'
            Set-ItemProperty -Path $regPath -Name 'AppsUseLightTheme' -Value $val -Type DWord
            Set-ItemProperty -Path $regPath -Name 'SystemUsesLightTheme' -Value $val -Type DWord
            $jsonOut = (@{ ok = $true; message = if ($val -eq 0) { 'Dark Mode aktiviert.' } else { 'Light Mode aktiviert.' } } | ConvertTo-Json -Compress)
          } elseif ($sa -eq 'empty_recycle_bin') {
            Clear-RecycleBin -Force -ErrorAction SilentlyContinue
            $jsonOut = '{"ok":true,"message":"Papierkorb geleert."}'
          } elseif ($sa -eq 'wifi_settings') {
            Start-Process 'ms-settings:network-wifi'
            $jsonOut = '{"ok":true,"message":"WLAN-Einstellungen geoeffnet."}'
          } elseif ($sa -eq 'bluetooth_settings') {
            Start-Process 'ms-settings:bluetooth'
            $jsonOut = '{"ok":true,"message":"Bluetooth-Einstellungen geoeffnet."}'
          } elseif ($sa -eq 'display_settings') {
            Start-Process 'ms-settings:display'
            $jsonOut = '{"ok":true,"message":"Anzeige-Einstellungen geoeffnet."}'
          } elseif ($sa -eq 'sound_settings') {
            Start-Process 'ms-settings:sound'
            $jsonOut = '{"ok":true,"message":"Sound-Einstellungen geoeffnet."}'
          } elseif ($sa -eq 'show_desktop') {
            $shell = New-Object -ComObject Shell.Application
            $shell.ToggleDesktop()
            $jsonOut = '{"ok":true,"message":"Desktop umgeschaltet."}'
          } elseif ($sa -eq 'task_manager') {
            Start-Process taskmgr.exe
            $jsonOut = '{"ok":true,"message":"Task-Manager geoeffnet."}'
          } else {
            $jsonOut = '{"ok":false,"message":"Unbekannte System-Aktion."}'
          }
        } elseif ($action -eq 'run_command') {
          $shellCmd = ($cmd.command + '').Trim()
          if ($shellCmd) {
            $outText = (& powershell -NoProfile -Command $shellCmd 2>&1 | Out-String).Trim()
            if ($outText.Length -gt 2400) { $outText = $outText.Substring(0, 2400) }
            $jsonOut = (@{ ok = $true; stdout = $outText; message = if ($outText) { $outText } else { "Befehl ausgefuehrt." } } | ConvertTo-Json -Compress)
          } else {
            $statusCode = 400
            $jsonOut = '{"ok":false,"message":"Kein Befehl angegeben."}'
          }
        } else {
          $statusCode = 400
          $jsonOut = '{"ok":false,"message":"Unbekannter Bruecken-Befehl."}'
        }
      }
    } else {
      $statusCode = 404
      $jsonOut = '{"ok":false}'
    }
  } catch {
    $statusCode = 500
    $errTxt = ($_.Exception.Message + '') -replace '"', "'"
    $jsonOut = "{""ok"":false,""message"":""$errTxt""}"
  }

  $res.StatusCode = $statusCode
  $res.ContentType = 'application/json; charset=utf-8'
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($jsonOut)
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
  $res.Close()
}
`;
}

export function buildWindowsBridgeBat(token: string): string {
  const psScript = buildWindowsBridgeCorePs(token, false);
  const encodedPs = utf16LeBase64(psScript);
  return `@echo off\r\ntitle J.A.R.V.I.S. PC-Steuerung\r\npowershell -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encodedPs}\r\npause\r\n`;
}

export function buildWindowsAutostartInstallerBat(token: string): string {
  const bridgePs = buildWindowsBridgeCorePs(token, true);
  const bridgeB64 = utf16LeBase64(bridgePs);
  const watchdogPs = `
$ErrorActionPreference = 'SilentlyContinue'
$BridgePs = Join-Path $env:LOCALAPPDATA 'JarvisBridge\\jarvis-bridge.ps1'
$Mutex = New-Object System.Threading.Mutex($false, 'Global\\JarvisPcBridgeWatchdogMutex')
if (-not $Mutex.WaitOne(0, $false)) { exit 0 }
while ($true) {
  if (Test-Path $BridgePs) {
    $p = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', $BridgePs) -WindowStyle Hidden -PassThru
    if ($p) { $p.WaitForExit() }
  }
  Start-Sleep -Seconds 2
}
`;
  const watchdogB64 = utf16LeBase64(watchdogPs);
  const installPs = `
$ErrorActionPreference = 'Stop'
$InstallDir = Join-Path $env:LOCALAPPDATA 'JarvisBridge'
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null

# Stop any running bridge on port 47891
try {
  Get-NetTCPConnection -LocalPort 47891 -ErrorAction SilentlyContinue | ForEach-Object {
    if ($_.OwningProcess -gt 0) { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
  }
} catch {}
try {
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*JarvisBridge*' } | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
  }
} catch {}

$BridgePath = Join-Path $InstallDir 'jarvis-bridge.ps1'
$WatchdogPath = Join-Path $InstallDir 'jarvis-watchdog.ps1'
$VbsPath = Join-Path ([Environment]::GetFolderPath('Startup')) 'JarvisPcBridge.vbs'
$UninstallPath = Join-Path $InstallDir 'uninstall-bridge.bat'

$BridgeText = [System.Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('${bridgeB64}'))
$WatchdogText = [System.Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('${watchdogB64}'))
[System.IO.File]::WriteAllText($BridgePath, $BridgeText, [System.Text.Encoding]::UTF8)
[System.IO.File]::WriteAllText($WatchdogPath, $WatchdogText, [System.Text.Encoding]::UTF8)

$vbsContent = 'CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File ""' + $WatchdogPath + '""", 0, False'
[System.IO.File]::WriteAllText($VbsPath, $vbsContent, [System.Text.Encoding]::ASCII)

$uninstallContent = "@echo off\`r\`ndel /f /q \`"$VbsPath\`"\`r\`npowershell -NoProfile -Command \`"Get-CimInstance Win32_Process -Filter \\\`"Name='powershell.exe'\\\`" | Where-Object { \`$_.CommandLine -like '*JarvisBridge*' } | ForEach-Object { Stop-Process -Id \`$_.ProcessId -Force }\`"\`r\`necho J.A.R.V.I.S. Autostart beendet.\`r\`npause\`r\`n"
[System.IO.File]::WriteAllText($UninstallPath, $uninstallContent, [System.Text.Encoding]::ASCII)

# Launch immediately hidden in background
Start-Process -FilePath 'wscript.exe' -ArgumentList @("\`"$VbsPath\`"") -WindowStyle Hidden
Write-Host ""
Write-Host "  [OK] J.A.R.V.I.S. PC-Bruecke installiert & im Hintergrund gestartet!" -ForegroundColor Green
Write-Host "  - Laeuft jetzt dauerhaft unsichtbar im Hintergrund (kein Fenster offen)." -ForegroundColor Cyan
Write-Host "  - Startet bei jedem Windows-Login automatisch wieder." -ForegroundColor Cyan
Write-Host "  - Zum Entfernen spaeter: $UninstallPath" -ForegroundColor DarkGray
Write-Host ""
`;
  const encodedInstall = utf16LeBase64(installPs);
  return `@echo off\r\ntitle J.A.R.V.I.S. Dauer-Hintergrunddienst Setup\r\npowershell -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encodedInstall}\r\ntimeout /t 4 >nul\r\n`;
}

function utf16LeBase64(str: string): string {
  const bytes = new Uint8Array(str.length * 2);
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    bytes[i * 2] = code & 0xff;
    bytes[i * 2 + 1] = (code >> 8) & 0xff;
  }
  let binary = '';
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return window.btoa(binary);
}

export function buildNodeBridgeMjs(token: string): string {
  const safeToken = String(token || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return `// J.A.R.V.I.S. PC-Steuerung (Windows / macOS / Linux)
// Direkt starten:            node jarvis-pc-bridge.mjs
// Dauerhaft als Autostart:   node jarvis-pc-bridge.mjs --install-autostart
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PORT = 47891;
const TOKEN = '${safeToken}';
const PLATFORM = os.platform();
const SCRIPT_PATH = fileURLToPath(import.meta.url);

function runFile(cmd, args, timeout = 12000) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => {
      if (err) reject(err);
      else resolve(String(stdout || '').trim());
    });
  });
}

function isAutostartInstalled() {
  try {
    if (PLATFORM === 'darwin') {
      return fs.existsSync(path.join(os.homedir(), 'Library/LaunchAgents/com.jarvis.pcbridge.plist'));
    }
    if (PLATFORM === 'linux') {
      return fs.existsSync(path.join(os.homedir(), '.config/systemd/user/jarvis-pc-bridge.service'));
    }
    if (PLATFORM === 'win32') {
      return fs.existsSync(path.join(process.env.APPDATA || '', 'Microsoft/Windows/Start Menu/Programs/Startup/JarvisPcBridgeNode.vbs'));
    }
  } catch {}
  return false;
}

async function installAutostart() {
  const nodeBin = process.execPath;
  if (PLATFORM === 'darwin') {
    const dir = path.join(os.homedir(), 'Library/LaunchAgents');
    fs.mkdirSync(dir, { recursive: true });
    const plistPath = path.join(dir, 'com.jarvis.pcbridge.plist');
    const plist = \`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.jarvis.pcbridge</string>
  <key>ProgramArguments</key><array><string>\${nodeBin}</string><string>\${SCRIPT_PATH}</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict></plist>\`;
    fs.writeFileSync(plistPath, plist, 'utf8');
    await runFile('launchctl', ['unload', plistPath]).catch(() => {});
    await runFile('launchctl', ['load', '-w', plistPath]);
    console.log('[OK] macOS Autostart-Dienst installiert und gestartet:', plistPath);
    process.exit(0);
  }
  if (PLATFORM === 'linux') {
    const dir = path.join(os.homedir(), '.config/systemd/user');
    fs.mkdirSync(dir, { recursive: true });
    const svcPath = path.join(dir, 'jarvis-pc-bridge.service');
    const svc = \`[Unit]
Description=J.A.R.V.I.S. PC-Bruecke
After=graphical-session.target
[Service]
ExecStart="\${nodeBin}" "\${SCRIPT_PATH}"
Restart=always
RestartSec=2
[Install]
WantedBy=default.target
\`;
    fs.writeFileSync(svcPath, svc, 'utf8');
    await runFile('systemctl', ['--user', 'daemon-reload']);
    await runFile('systemctl', ['--user', 'enable', '--now', 'jarvis-pc-bridge.service']);
    console.log('[OK] Linux systemd-Dienst installiert und gestartet:', svcPath);
    process.exit(0);
  }
  if (PLATFORM === 'win32') {
    const startupDir = path.join(process.env.APPDATA || '', 'Microsoft/Windows/Start Menu/Programs/Startup');
    const vbsPath = path.join(startupDir, 'JarvisPcBridgeNode.vbs');
    const vbs = \`CreateObject("WScript.Shell").Run """\${nodeBin}"" ""\${SCRIPT_PATH}""", 0, False\`;
    fs.writeFileSync(vbsPath, vbs, 'ascii');
    await runFile('wscript.exe', [vbsPath]).catch(() => {});
    console.log('[OK] Windows Autostart VBS erstellt & im Hintergrund gestartet:', vbsPath);
    process.exit(0);
  }
}

if (process.argv.includes('--install-autostart')) {
  installAutostart().catch((err) => {
    console.error('Autostart Setup fehlgeschlagen:', err?.message || err);
    process.exit(1);
  });
}

const WIN_APPS = {
  teams: 'msteams:', msteams: 'msteams:', microsoftteams: 'msteams:',
  notepad: 'notepad.exe', editor: 'notepad.exe', rechner: 'calc.exe',
  taschenrechner: 'calc.exe', calculator: 'calc.exe', explorer: 'explorer.exe',
  dateien: 'explorer.exe', cmd: 'cmd.exe', powershell: 'powershell.exe',
  terminal: 'wt.exe', paint: 'mspaint.exe', chrome: 'chrome.exe',
  edge: 'msedge.exe', firefox: 'firefox.exe', vscode: 'code',
  word: 'winword.exe', microsoftword: 'winword.exe', excel: 'excel.exe',
  powerpoint: 'powerpnt.exe', outlook: 'outlook.exe', spotify: 'spotify:',
  discord: 'discord:', whatsapp: 'whatsapp:', telegram: 'tg:',
  zoom: 'zoommtg:', slack: 'slack:', steam: 'steam:',
  einstellungen: 'ms-settings:', settings: 'ms-settings:',
};

const MAC_APPS = {
  teams: 'Microsoft Teams', msteams: 'Microsoft Teams', microsoftteams: 'Microsoft Teams',
  rechner: 'Calculator', taschenrechner: 'Calculator', calculator: 'Calculator',
  notizen: 'Notes', notes: 'Notes', editor: 'TextEdit', textedit: 'TextEdit',
  terminal: 'Terminal', finder: 'Finder', dateien: 'Finder',
  safari: 'Safari', chrome: 'Google Chrome', firefox: 'Firefox',
  vscode: 'Visual Studio Code', spotify: 'Spotify', discord: 'Discord',
  slack: 'Slack', whatsapp: 'WhatsApp', telegram: 'Telegram', zoom: 'zoom.us',
  word: 'Microsoft Word', microsoftword: 'Microsoft Word', excel: 'Microsoft Excel',
  powerpoint: 'Microsoft PowerPoint', outlook: 'Microsoft Outlook',
  einstellungen: 'System Settings', settings: 'System Settings',
};

const DESKTOP_APP_KEYS = new Set([
  'teams', 'msteams', 'microsoftteams', 'word', 'microsoftword', 'excel', 'powerpoint',
  'outlook', 'notepad', 'editor', 'rechner', 'taschenrechner', 'calculator', 'explorer',
  'dateien', 'cmd', 'powershell', 'terminal', 'paint', 'chrome', 'edge', 'firefox',
  'vscode', 'spotify', 'discord', 'whatsapp', 'telegram', 'zoom', 'slack', 'steam',
  'einstellungen', 'settings', 'notizen', 'notes', 'finder', 'safari',
]);

function openUrl(url) {
  if (!/^https?:\\/\\//i.test(url)) return Promise.reject(new Error('Nur http/https URLs erlaubt.'));
  if (PLATFORM === 'darwin') return runFile('open', [url]);
  if (PLATFORM === 'win32') return runFile('cmd', ['/c', 'start', '', url]);
  return runFile('xdg-open', [url]);
}

async function openApp(rawApp, fallbackUrl) {
  const clean = String(rawApp || '').replace(/[^a-zA-Z0-9äöüßÄÖÜ ._-]/g, '').trim();
  const key = clean.toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
  if (!clean) throw new Error('Kein Programmname.');
  const isDesktop = DESKTOP_APP_KEYS.has(key);

  if (PLATFORM === 'darwin') {
    let appTarget = MAC_APPS[key] || clean;
    if (!MAC_APPS[key]) {
      for (const dir of ['/Applications', path.join(os.homedir(), 'Applications')]) {
        try {
          const hit = fs.readdirSync(dir).find((f) => f.toLowerCase().includes(clean.toLowerCase()) && f.endsWith('.app'));
          if (hit) { appTarget = path.join(dir, hit); break; }
        } catch {}
      }
    }
    try { await runFile('open', ['-a', appTarget]); return; }
    catch { if (!isDesktop && fallbackUrl) { await openUrl(fallbackUrl); return; } throw new Error('App nicht gefunden: ' + appTarget); }
  }
  if (PLATFORM === 'win32') {
    const appTarget = WIN_APPS[key] || clean;
    const ps = '$name=$args[0];$target=$args[1];$sa=Get-StartApps|Where-Object{$_.Name -like ("*"+$name+"*")}|Select-Object -First 1;if($sa){Start-Process("shell:AppsFolder\\"+$sa.AppID);exit 0};Start-Process $target';
    try { await runFile('powershell', ['-NoProfile', '-Command', ps, clean, appTarget]); return; }
    catch { if (!isDesktop && fallbackUrl) { await openUrl(fallbackUrl); return; } throw new Error('Programm nicht gefunden: ' + clean); }
  }
  try { await runFile(clean, []); }
  catch { if (!isDesktop && fallbackUrl) { await openUrl(fallbackUrl); return; } throw new Error('Programm nicht gefunden: ' + clean); }
}

async function typeText(text, submit, targetApp) {
  const str = String(text || '');
  if (!str) throw new Error('Kein Text.');
  const appClean = String(targetApp || '').replace(/[^a-zA-Z0-9äöüßÄÖÜ ._-]/g, '').trim();
  const appKey = appClean.toLowerCase().replace(/[^a-z0-9äöüß]/g, '');

  if (PLATFORM === 'darwin') {
    if (appClean) {
      const macApp = MAC_APPS[appKey] || appClean;
      await runFile('open', ['-a', macApp]);
      await new Promise((r) => setTimeout(r, 900));
      if (appKey === 'word' || appKey === 'microsoftword') {
        await runFile('osascript', ['-e', 'tell application "System Events" to keystroke "n" using command down']).catch(() => {});
        await new Promise((r) => setTimeout(r, 450));
      }
    }
    const script = 'on run argv\\n  set the clipboard to (item 1 of argv)\\n  tell application "System Events"\\n    keystroke "v" using command down\\n' + (submit ? '    key code 36\\n' : '') + '  end tell\\nend run';
    return runFile('osascript', ['-e', script, str]);
  }
  if (PLATFORM === 'win32') {
    const ps = 'Add-Type -AssemblyName System.Windows.Forms; $txt=$args[0]; $submit=($args[1] -eq "1"); Set-Clipboard -Value $txt; Start-Sleep -Milliseconds 90; [System.Windows.Forms.SendKeys]::SendWait("^v"); if($submit){ Start-Sleep -Milliseconds 80; [System.Windows.Forms.SendKeys]::SendWait("{ENTER}") }';
    return runFile('powershell', ['-NoProfile', '-Command', ps, str, submit ? '1' : '0']);
  }
  return runFile('xdotool', ['type', '--clearmodifiers', str]).then(() =>
    submit ? runFile('xdotool', ['key', 'Return']) : undefined
  );
}

async function mouseControl(act, cmd) {
  const dist = Math.max(20, Math.min(1600, Number(cmd.distance || 200)));
  const dir = String(cmd.direction || '').toLowerCase();
  let dx = Number(cmd.dx || 0);
  let dy = Number(cmd.dy || 0);
  if (dir === 'left') dx = -dist;
  else if (dir === 'right') dx = dist;
  else if (dir === 'up') dy = -dist;
  else if (dir === 'down') dy = dist;

  const hasAbs = cmd.x != null && cmd.y != null;
  const hasPct = cmd.xPercent != null || cmd.yPercent != null;
  const xp = Math.max(0, Math.min(100, Number(cmd.xPercent ?? 50)));
  const yp = Math.max(0, Math.min(100, Number(cmd.yPercent ?? 50)));
  const btn = String(cmd.button || 'left').toLowerCase();
  const dbl = Boolean(cmd.doubleClick);
  const scrollAmt = Math.max(1, Math.min(20, Number(cmd.amount || 3)));

  if (PLATFORM === 'darwin') {
    const jxa = [
      'ObjC.import("CoreGraphics"); ObjC.import("AppKit");',
      'function run(argv) {',
      '  var act=argv[0]; var hasAbs=argv[1]==="1"; var hasPct=argv[2]==="1";',
      '  var x=parseFloat(argv[3]); var y=parseFloat(argv[4]); var xp=parseFloat(argv[5]); var yp=parseFloat(argv[6]);',
      '  var dx=parseFloat(argv[7]); var dy=parseFloat(argv[8]); var btn=argv[9]; var dbl=argv[10]==="1"; var amt=parseInt(argv[11],10); var dir=argv[12];',
      '  var cur=$.CGEventGetLocation($.CGEventCreate(null)); var screen=$.NSScreen.mainScreen.frame;',
      '  var tx=cur.x; var ty=cur.y;',
      '  if(hasPct){tx=screen.size.width*(xp/100);ty=screen.size.height*(yp/100)} else if(hasAbs){tx=x;ty=y} else if(dx!==0||dy!==0){tx=cur.x+dx;ty=cur.y+dy}',
      '  if(act==="mouse_move"||(act==="mouse_click"&&(hasPct||hasAbs||dx!==0||dy!==0))){$.CGEventPost($.kCGHIDEventTap,$.CGEventCreateMouseEvent(null,$.kCGEventMouseMoved,{x:tx,y:ty},$.kCGMouseButtonLeft))}',
      '  if(act==="mouse_click"){var dT=btn==="right"?$.kCGEventRightMouseDown:$.kCGEventLeftMouseDown;var uT=btn==="right"?$.kCGEventRightMouseUp:$.kCGEventLeftMouseUp;var mb=btn==="right"?$.kCGMouseButtonRight:$.kCGMouseButtonLeft;for(var i=0;i<(dbl?2:1);i++){$.CGEventPost($.kCGHIDEventTap,$.CGEventCreateMouseEvent(null,dT,{x:tx,y:ty},mb));$.CGEventPost($.kCGHIDEventTap,$.CGEventCreateMouseEvent(null,uT,{x:tx,y:ty},mb))}}',
      '  else if(act==="mouse_scroll"){var d=(dir==="up"||dir==="top")?amt*4:-amt*4;$.CGEventPost($.kCGHIDEventTap,$.CGEventCreateScrollWheelEvent(null,$.kCGScrollEventUnitLine,1,d))}',
      '}',
    ].join(' ');
    return runFile('osascript', ['-l', 'JavaScript', '-e', jxa, act, hasAbs ? '1' : '0', hasPct ? '1' : '0', String(Number(cmd.x || 0)), String(Number(cmd.y || 0)), String(xp), String(yp), String(dx), String(dy), btn, dbl ? '1' : '0', String(scrollAmt), dir]);
  }
  if (act === 'mouse_move') {
    if (hasAbs) return runFile('xdotool', ['mousemove', String(Math.round(cmd.x)), String(Math.round(cmd.y))]);
    return runFile('xdotool', ['mousemove_relative', '--', String(dx), String(dy)]);
  }
  if (act === 'mouse_click') {
    if (hasAbs) await runFile('xdotool', ['mousemove', String(Math.round(cmd.x)), String(Math.round(cmd.y))]);
    const bCode = btn === 'right' ? '3' : btn === 'middle' ? '2' : '1';
    if (dbl) return runFile('xdotool', ['click', '--repeat', '2', bCode]);
    return runFile('xdotool', ['click', bCode]);
  }
  if (act === 'mouse_scroll') {
    const bCode = dir === 'up' || dir === 'top' ? '4' : '5';
    return runFile('xdotool', ['click', '--repeat', String(scrollAmt), bCode]);
  }
}

async function captureScreenJpegBase64(maxWidth = 1280) {
  const tmpFile = path.join(os.tmpdir(), 'jarvis-screen-' + Date.now() + '.jpg');
  try {
    if (PLATFORM === 'darwin') {
      await runFile('screencapture', ['-x', '-t', 'jpg', tmpFile]);
      await runFile('sips', ['-Z', String(maxWidth), tmpFile]).catch(() => {});
      const buf = fs.readFileSync(tmpFile);
      return { ok: true, imageBase64: buf.toString('base64') };
    }
    if (PLATFORM === 'win32') {
      const ps = 'Add-Type -AssemblyName System.Windows.Forms;Add-Type -AssemblyName System.Drawing;$vs=[System.Windows.Forms.SystemInformation]::VirtualScreen;$b=New-Object System.Drawing.Bitmap($vs.Width,$vs.Height);$g=[System.Drawing.Graphics]::FromImage($b);$g.CopyFromScreen($vs.Left,$vs.Top,0,0,$b.Size);$g.Dispose();$b.Save($args[0],[System.Drawing.Imaging.ImageFormat]::Jpeg);$b.Dispose()';
      await runFile('powershell', ['-NoProfile', '-Command', ps, tmpFile]);
      const buf = fs.readFileSync(tmpFile);
      return { ok: true, imageBase64: buf.toString('base64') };
    }
    await runFile('scrot', ['-z', tmpFile]).catch(() => runFile('import', ['-window', 'root', tmpFile]));
    const buf = fs.readFileSync(tmpFile);
    return { ok: true, imageBase64: buf.toString('base64') };
  } finally {
    try { fs.unlinkSync(tmpFile); } catch {}
  }
}

async function handleSystemOrWindow(act, cmd) {
  if (act === 'open_path') {
    const raw = String(cmd.path || cmd.target || '').trim().toLowerCase();
    const home = os.homedir();
    const folders = {
      desktop: path.join(home, 'Desktop'),
      downloads: path.join(home, 'Downloads'),
      dokumente: path.join(home, 'Documents'),
      documents: path.join(home, 'Documents'),
      bilder: path.join(home, 'Pictures'),
      pictures: path.join(home, 'Pictures'),
      musik: path.join(home, 'Music'),
      music: path.join(home, 'Music'),
      home,
    };
    const p = folders[raw] || cmd.path || home;
    if (PLATFORM === 'darwin') await runFile('open', [p]);
    else if (PLATFORM === 'win32') await runFile('explorer.exe', [p]);
    else await runFile('xdg-open', [p]);
    return { ok: true, message: 'Ordner geoeffnet: ' + p };
  }
  if (act === 'volume' && cmd.level != null) {
    const lvl = Math.max(0, Math.min(100, Number(cmd.level)));
    if (PLATFORM === 'darwin') await runFile('osascript', ['-e', 'set volume output volume ' + lvl]);
    else if (PLATFORM === 'linux') await runFile('pactl', ['set-sink-volume', '@DEFAULT_SINK@', lvl + '%']).catch(() => runFile('amixer', ['sset', 'Master', lvl + '%']));
    return { ok: true, message: 'Lautstaerke auf ' + lvl + '% gesetzt.' };
  }
  if (act === 'system_control') {
    const sa = String(cmd.systemAction || '').toLowerCase();
    if (PLATFORM === 'darwin') {
      if (sa === 'lock') await runFile('pmset', ['displaysleepnow']);
      else if (sa === 'sleep') await runFile('pmset', ['sleepnow']);
      else if (sa === 'dark_mode') await runFile('osascript', ['-e', 'tell app "System Events" to tell appearance preferences to set dark mode to true']);
      else if (sa === 'light_mode') await runFile('osascript', ['-e', 'tell app "System Events" to tell appearance preferences to set dark mode to false']);
      return { ok: true, message: 'Systembefehl ausgefuehrt: ' + sa };
    }
    if (PLATFORM === 'linux') {
      if (sa === 'lock') await runFile('loginctl', ['lock-session']);
      else if (sa === 'sleep') await runFile('systemctl', ['suspend']);
      return { ok: true, message: 'Systembefehl ausgefuehrt: ' + sa };
    }
  }
  if (act === 'window_control') {
    const wa = String(cmd.windowAction || 'focus').toLowerCase();
    const tgt = String(cmd.targetApp || cmd.target || '').trim();
    if (PLATFORM === 'darwin') {
      if (wa === 'show_desktop') await runFile('osascript', ['-e', 'tell application "System Events" to key code 103']).catch(() => {});
      else if (wa === 'close' && tgt) await runFile('osascript', ['-e', 'tell application "' + tgt + '" to quit']).catch(() => {});
      else if (tgt) await openApp(tgt);
      return { ok: true, message: 'Fensterbefehl ausgefuehrt.' };
    }
  }
  return { ok: true, message: 'Befehl ausgefuehrt.' };
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Jarvis-Token');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  if (req.url === '/health') {
    res.writeHead(200);
    res.end(JSON.stringify({ ok: true, platform: PLATFORM, hostname: os.hostname(), bridge: 'node', autostart: isAutostartInstalled() }));
    return;
  }

  if (req.url === '/execute' && req.method === 'POST') {
    if (req.headers['x-jarvis-token'] !== TOKEN) {
      res.writeHead(403);
      res.end(JSON.stringify({ ok: false, message: 'Ungueltiges Pairing-Token.' }));
      return;
    }
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 100000) req.destroy(); });
    req.on('end', async () => {
      try {
        const cmd = JSON.parse(body || '{}');
        const act = String(cmd.action || '').toLowerCase();
        if (act === 'open_tab' || act === 'open_url' || act === 'search_web') {
          const url = cmd.url || ('https://www.google.com/search?q=' + encodeURIComponent(cmd.query || ''));
          await openUrl(url);
          res.writeHead(200);
          res.end(JSON.stringify({ ok: true, message: 'Tab geoeffnet: ' + url }));
        } else if (act === 'launch_app') {
          await openApp(cmd.appName || cmd.target, cmd.url);
          res.writeHead(200);
          res.end(JSON.stringify({ ok: true, message: (cmd.appName || cmd.target) + ' gestartet.' }));
        } else if (act === 'type_text') {
          if (cmd.xPercent != null || cmd.yPercent != null || (cmd.x != null && cmd.y != null)) {
            await mouseControl('mouse_click', cmd);
            await new Promise((r) => setTimeout(r, 120));
          }
          await typeText(cmd.text, Boolean(cmd.submit), cmd.targetApp || cmd.appName);
          res.writeHead(200);
          res.end(JSON.stringify({ ok: true, message: cmd.targetApp ? 'Text in ' + cmd.targetApp + ' geschrieben.' : 'Text auf dem Computer eingegeben.' }));
        } else if (act === 'mouse_move' || act === 'mouse_click' || act === 'mouse_scroll' || act === 'mouse_drag') {
          await mouseControl(act, cmd);
          res.writeHead(200);
          res.end(JSON.stringify({ ok: true, message: 'Maus-Steuerung ausgefuehrt.' }));
        } else if (act === 'capture_screen') {
          const cap = await captureScreenJpegBase64(Number(cmd.maxWidth || 1280));
          res.writeHead(200);
          res.end(JSON.stringify({ ...cap, message: 'Desktop erfasst.' }));
        } else if (act === 'open_path' || act === 'volume' || act === 'system_control' || act === 'window_control') {
          const out = await handleSystemOrWindow(act, cmd);
          res.writeHead(200);
          res.end(JSON.stringify(out));
        } else if (act === 'run_command' && cmd.command) {
          const sh = PLATFORM === 'win32' ? 'powershell' : '/bin/sh';
          const args = PLATFORM === 'win32' ? ['-NoProfile', '-Command', cmd.command] : ['-c', cmd.command];
          const stdout = await runFile(sh, args, 15000);
          res.writeHead(200);
          res.end(JSON.stringify({ ok: true, stdout, message: stdout || 'Befehl ausgefuehrt.' }));
        } else if (act === 'list_windows') {
          res.writeHead(200);
          res.end(JSON.stringify({ ok: true, windows: [], message: 'System bereit.' }));
        } else {
          res.writeHead(400);
          res.end(JSON.stringify({ ok: false, message: 'Unbekannte Aktion.' }));
        }
      } catch (err) {
        res.writeHead(500);
        res.end(JSON.stringify({ ok: false, message: err?.message || 'Fehler' }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end('{"ok":false}');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('J.A.R.V.I.S. PC-Bruecke aktiv auf http://127.0.0.1:' + PORT + ' (' + PLATFORM + ')');
});
`;
}
