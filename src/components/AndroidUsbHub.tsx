import React, { useState, useEffect } from 'react';
import {
  Smartphone,
  Usb,
  BatteryCharging,
  Volume2,
  VolumeX,
  Volume1,
  Power,
  Home,
  ArrowLeft,
  Square,
  Camera,
  Flashlight,
  Compass,
  Terminal,
  Sliders,
  Send,
  CheckCircle2,
  AlertTriangle,
  Play,
} from 'lucide-react';
import {
  androidUsb,
  AndroidDevice,
  AdbLogEntry,
} from '../services/androidUsb';

interface Props {
  onNotifyJarvis?: (msg: string) => void;
}

export const AndroidUsbHub: React.FC<Props> = ({ onNotifyJarvis }) => {
  const [device, setDevice] = useState<AndroidDevice | null>(null);
  const [logs, setLogs] = useState<AdbLogEntry[]>([]);
  const [isConnecting, setIsConnecting] = useState(false);
  const [shellInput, setShellInput] = useState('');
  const [phoneTextInput, setPhoneTextInput] = useState('');
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const isWebUsbSupported = androidUsb.isWebUsbSupported();

  const feedbackTimerRef = React.useRef<number | null>(null);

  useEffect(() => {
    const unsubDevice = androidUsb.subscribe((d) => setDevice(d ? { ...d } : null));
    const unsubLogs = androidUsb.subscribeLogs((l) => setLogs([...l]));
    return () => {
      unsubDevice();
      unsubLogs();
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const triggerFeedback = (msg: string) => {
    setActionFeedback(msg);
    if (onNotifyJarvis) onNotifyJarvis(msg);
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => setActionFeedback(null), 4000);
  };

  const handleConnectUsb = async () => {
    setIsConnecting(true);
    try {
      const dev = await androidUsb.connectDevice();
      triggerFeedback(`Android-Smartphone "${dev.productName}" per USB verbunden!`);
    } catch (err: any) {
      if (err.name !== 'NotFoundError') {
        console.warn('USB Connection error:', err);
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const handleConnectVirtual = () => {
    const dev = androidUsb.connectVirtualDevice();
    triggerFeedback(`Android-Smartphone "${dev.productName}" über USB-Emulation gekoppelt.`);
  };

  const handleDisconnect = () => {
    androidUsb.disconnectDevice();
    triggerFeedback('Android USB-Verbindung getrennt.');
  };

  const handleKeyevent = async (keyCode: number, label: string) => {
    try {
      const res = await androidUsb.sendKeyevent(keyCode, label);
      triggerFeedback(res);
    } catch (e: any) {
      triggerFeedback(e.message);
    }
  };

  const handleLaunchApp = async (name: string, pkg: string) => {
    try {
      const res = await androidUsb.launchApp(name, pkg);
      triggerFeedback(res);
    } catch (e: any) {
      triggerFeedback(e.message);
    }
  };

  const handleToggleFlashlight = async () => {
    try {
      const state = await androidUsb.toggleFlashlight();
      triggerFeedback(`Taschenlampe ${state ? 'AN' : 'AUS'}`);
    } catch (e: any) {
      triggerFeedback(e.message);
    }
  };

  const handleTakeScreenshot = async () => {
    try {
      await androidUsb.takeScreenshot();
      triggerFeedback('Screenshot erfolgreich vom Smartphone übertragen!');
    } catch (e: any) {
      triggerFeedback(e.message);
    }
  };

  const handleShellSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shellInput.trim()) return;
    const cmd = shellInput.trim();
    setShellInput('');
    try {
      await androidUsb.executeShellCommand(cmd);
    } catch (err: any) {
      triggerFeedback(err.message);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Header Card */}
      <div className="p-4 rounded-2xl bg-slate-950/80 border border-cyan-500/30 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-gradient-to-tr from-cyan-950 to-slate-900 border border-cyan-400/50 text-cyan-400 shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <h2 className="text-base font-bold text-white tracking-wide">
                Android USB-Steuerung
              </h2>
              <span aria-hidden="true">·</span>
              <span className={device ? 'text-emerald-400 font-medium' : 'text-slate-400'}>
                {device ? 'Verbunden (ADB)' : 'Kein Gerät'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Hardware-Steuerung Ihres Android-Smartphones über WebUSB und Android Debug Bridge.
            </p>
          </div>
        </div>

        {/* Connect Action Buttons */}
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {device ? (
            <button
              onClick={handleDisconnect}
              className="px-3.5 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-rose-300 text-xs font-bold transition cursor-pointer"
            >
              USB Trennen
            </button>
          ) : (
            <>
              <button
                onClick={handleConnectUsb}
                disabled={isConnecting || !isWebUsbSupported}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-300 hover:brightness-110 text-slate-950 text-xs font-bold transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                <Usb className="w-3.5 h-3.5" />
                <span>{isConnecting ? 'Suche USB-Gerät...' : 'Handy per USB verbinden'}</span>
              </button>

              <button
                onClick={handleConnectVirtual}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-cyan-500/40 text-slate-300 hover:text-white text-xs font-medium transition cursor-pointer"
                title="Test-Kopplung (z.B. wenn kein Kabel angeschlossen ist)"
              >
                Pixel Test-Kopplung
              </button>
            </>
          )}
        </div>
      </div>

      {actionFeedback && (
        <div className="p-2.5 rounded-xl bg-cyan-950/80 border border-cyan-400/60 text-cyan-200 text-xs font-mono flex items-center gap-2 animate-fade-in">
          <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
          <span>{actionFeedback}</span>
        </div>
      )}

      {!isWebUsbSupported && (
        <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-amber-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            WebUSB wird in diesem Browser nicht nativ unterstützt (Chrome/Edge empfohlen). Die Test-Kopplung funktioniert überall.
          </span>
        </div>
      )}

      {/* Main Grid: Telemetry, Remote Controller, Live Capture & ADB Terminal */}
      {device ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Column: Device Telemetry & Quick Remote */}
          <div className="lg:col-span-5 space-y-3.5">
            {/* Telemetry Card */}
            <div className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-800/80">
                <div>
                  <span className="text-[10px] font-mono text-cyan-400 uppercase tracking-widest block">
                    {device.manufacturerName}
                  </span>
                  <h3 className="text-sm font-bold text-white">{device.productName}</h3>
                </div>
                <div className="text-right font-mono text-[11px] text-slate-400">
                  <span className="text-emerald-400 font-bold block">USB 3.1 Gen 2</span>
                  <span>{device.serialNumber}</span>
                </div>
              </div>

              {/* Hardware Stats Grid */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                {/* Battery */}
                <div className="p-3 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between text-slate-400 text-[11px]">
                    <span className="flex items-center gap-1 font-mono">
                      <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" /> Akku
                    </span>
                    <span className="text-emerald-300 font-bold font-mono">{device.batteryLevel}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]"
                      style={{ width: `${device.batteryLevel}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 block">
                    {device.isCharging ? 'Schnellladen via USB • ' : ''}
                    {device.batteryTemp}°C{device.powerSaver ? ' • Sparmodus AN' : ''}
                  </span>
                </div>

                {/* Lautstärke */}
                <div className="p-3 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between text-slate-400 text-[11px]">
                    <span className="flex items-center gap-1 font-mono">
                      <Volume2 className="w-3.5 h-3.5 text-cyan-400" /> Lautstärke
                    </span>
                    <span className="text-cyan-300 font-bold font-mono">{device.volumeLevel}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-cyan-400 shadow-[0_0_8px_#06b6d4]"
                      style={{ width: `${device.volumeLevel}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 block">Medien & Wecker</span>
                </div>
              </div>

              {/* Current App / Power Saver Row */}
              <div className="p-3 rounded-2xl bg-cyan-950/20 border border-cyan-500/20 text-xs flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[10px] font-mono text-cyan-400 uppercase">Aktive App im Vordergrund</span>
                  <p className="text-white font-medium truncate mt-0.5">{device.currentApp}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const msg = await androidUsb.enablePowerSaver(!device.powerSaver);
                      triggerFeedback(msg);
                    } catch (e: any) {
                      triggerFeedback(e?.message || 'Fehler beim Umschalten des Energiesparmodus.');
                    }
                  }}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-mono font-bold shrink-0 transition cursor-pointer ${
                    device.powerSaver
                      ? 'bg-emerald-950/70 border-emerald-400/60 text-emerald-300'
                      : 'bg-slate-900 border-slate-700 hover:border-cyan-400 text-slate-300'
                  }`}
                >
                  {device.powerSaver ? 'Sparmodus AN' : 'Sparmodus AUS'}
                </button>
              </div>
            </div>

            {/* Virtual Android Controller Pad */}
            <div className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-3">
              <h4 className="text-xs font-bold font-mono text-cyan-300 tracking-wider flex items-center gap-2">
                <Sliders className="w-3.5 h-3.5 text-cyan-400" /> SMARTPHONE STEUERUNG
              </h4>

              {/* Navigation Keypad */}
              <div className="grid grid-cols-4 gap-2">
                <button
                  onClick={() => handleKeyevent(26, 'Power / Sperre')}
                  className="p-3 rounded-2xl bg-rose-950/60 hover:bg-rose-900/80 border border-rose-500/40 text-rose-300 flex flex-col items-center justify-center gap-1.5 text-xs font-mono font-bold transition cursor-pointer shadow-sm"
                  title="Bildschirm an/aus (Power)"
                >
                  <Power className="w-4 h-4" />
                  <span className="text-[10px]">Power</span>
                </button>

                <button
                  onClick={() => handleKeyevent(3, 'Homescreen')}
                  className="p-3 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white flex flex-col items-center justify-center gap-1.5 text-xs font-mono font-bold transition cursor-pointer shadow-sm hover:border-cyan-400"
                  title="Home-Taste"
                >
                  <Home className="w-4 h-4 text-cyan-400" />
                  <span className="text-[10px]">Home</span>
                </button>

                <button
                  onClick={() => handleKeyevent(4, 'Zurück')}
                  className="p-3 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white flex flex-col items-center justify-center gap-1.5 text-xs font-mono font-bold transition cursor-pointer shadow-sm hover:border-cyan-400"
                  title="Zurück-Taste"
                >
                  <ArrowLeft className="w-4 h-4 text-sky-400" />
                  <span className="text-[10px]">Zurück</span>
                </button>

                <button
                  onClick={() => handleKeyevent(187, 'App-Übersicht')}
                  className="p-3 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white flex flex-col items-center justify-center gap-1.5 text-xs font-mono font-bold transition cursor-pointer shadow-sm hover:border-cyan-400"
                  title="Multitasking / App-Übersicht"
                >
                  <Square className="w-4 h-4 text-indigo-400" />
                  <span className="text-[10px]">Apps</span>
                </button>
              </div>

              {/* Volume & Flashlight Controls */}
              <div className="grid grid-cols-4 gap-2">
                <button
                  onClick={() => handleKeyevent(24, 'Lauter')}
                  className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 text-slate-200 text-xs font-mono flex items-center justify-center gap-1 transition cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5 text-cyan-400" /> + Lauter
                </button>

                <button
                  onClick={() => handleKeyevent(25, 'Leiser')}
                  className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 text-slate-200 text-xs font-mono flex items-center justify-center gap-1 transition cursor-pointer"
                >
                  <Volume1 className="w-3.5 h-3.5 text-cyan-400" /> - Leiser
                </button>

                <button
                  onClick={() => handleKeyevent(164, 'Stumm')}
                  className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 text-slate-200 text-xs font-mono flex items-center justify-center gap-1 transition cursor-pointer"
                >
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" /> Mute
                </button>

                <button
                  onClick={handleToggleFlashlight}
                  className={`p-2.5 rounded-xl border text-xs font-mono flex items-center justify-center gap-1 transition cursor-pointer ${
                    device.flashlightState
                      ? 'bg-amber-500/30 border-amber-400 text-amber-200 shadow-[0_0_10px_#f59e0b]'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-cyan-400'
                  }`}
                >
                  <Flashlight className="w-3.5 h-3.5 text-amber-400" /> Licht
                </button>
              </div>

              {/* App Quick Launch Bar */}
              <div className="pt-2 border-t border-slate-800/80">
                <span className="text-[10px] font-mono text-slate-400 block mb-2">SCHNELLSTART APPS:</span>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <button
                    onClick={() => handleLaunchApp('Kamera', 'com.android.camera')}
                    className="p-2.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-800 hover:border-cyan-400 text-slate-200 flex items-center gap-2 transition cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Kamera</span>
                  </button>

                  <button
                    onClick={() => handleLaunchApp('YouTube', 'com.google.android.youtube')}
                    className="p-2.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-800 hover:border-red-400 text-slate-200 flex items-center gap-2 transition cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 text-red-400" />
                    <span>YouTube</span>
                  </button>

                  <button
                    onClick={() => handleLaunchApp('Browser', 'com.android.chrome')}
                    className="p-2.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-800 hover:border-cyan-400 text-slate-200 flex items-center gap-2 transition cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5 text-sky-400" />
                    <span>Chrome</span>
                  </button>
                </div>
              </div>
              {/* Quick Text Input to Phone */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const msg = phoneTextInput.trim();
                  if (!msg) return;
                  setPhoneTextInput('');
                  try {
                    const escaped = msg.replace(/'/g, '').replace(/\s+/g, '%s');
                    await androidUsb.executeShellCommand(`shell input text '${escaped}'`);
                    triggerFeedback(`Text an Smartphone gesendet: „${msg}“`);
                  } catch (err: any) {
                    triggerFeedback(err?.message || 'Texteingabe fehlgeschlagen.');
                  }
                }}
                className="pt-2 border-t border-slate-800/80 flex gap-2"
              >
                <input
                  type="text"
                  value={phoneTextInput}
                  onChange={(e) => setPhoneTextInput(e.target.value)}
                  placeholder="Text direkt auf Smartphone tippen..."
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
                />
                <button
                  type="submit"
                  disabled={!phoneTextInput.trim()}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold transition cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  Tippen
                </button>
              </form>
            </div>
          </div>

          {/* Right Column: Live Screen Capture & ADB Shell Terminal */}
          <div className="lg:col-span-7 space-y-3.5">
            {/* Live Capture & Screenshot Card */}
            <div className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Camera className="w-4 h-4 text-cyan-400" />
                  <h4 className="text-xs font-bold text-white">
                    Bildschirm & Vorschau
                  </h4>
                </div>

                <button
                  type="button"
                  onClick={handleTakeScreenshot}
                  className="px-3 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-300 text-xs font-mono font-bold flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Screenshot</span>
                </button>
              </div>

              {/* Screen preview container */}
              <div className="relative aspect-video max-h-44 rounded-xl overflow-hidden bg-slate-900/80 border border-slate-800 flex items-center justify-center p-2.5">
                {device.lastScreenshot ? (
                  <img
                    src={device.lastScreenshot}
                    alt="Smartphone Screenshot"
                    referrerPolicy="no-referrer"
                    className="h-full object-contain rounded-lg shadow-lg border border-cyan-500/30"
                  />
                ) : (
                  <div className="text-center text-slate-500 space-y-1">
                    <Smartphone className="w-6 h-6 mx-auto text-slate-600 mb-1" />
                    <p className="text-xs font-mono text-slate-400">Kein Screenshot im Speicher</p>
                  </div>
                )}
              </div>
            </div>

            {/* ADB Command Shell Console */}
            <div className="p-4 rounded-2xl bg-slate-950/90 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-mono text-xs text-cyan-400">
                  <Terminal className="w-3.5 h-3.5" />
                  <span className="font-bold">ADB Shell Konsole</span>
                </div>
                <span className="text-[10px] font-mono text-slate-500">USB-Debugging aktiv</span>
              </div>

              {/* Console log box */}
              <div className="h-32 rounded-xl bg-slate-900/90 border border-slate-800/80 p-2.5 font-mono text-xs overflow-y-auto space-y-1">
                {logs.length === 0 ? (
                  <p className="text-slate-600">Bereit für ADB-Befehle (z.B. "dumpsys battery", "pm list packages")...</p>
                ) : (
                  logs.map((log) => (
                    <div key={log.id} className="leading-relaxed">
                      <span className="text-slate-500 text-[10px] mr-2">[{log.timestamp}]</span>
                      {log.command && <span className="text-cyan-400 font-bold mr-2">{log.command}</span>}
                      <span
                        className={
                          log.type === 'error'
                            ? 'text-rose-400'
                            : log.type === 'warn'
                            ? 'text-amber-400'
                            : log.type === 'success'
                            ? 'text-emerald-300'
                            : 'text-slate-300'
                        }
                      >
                        {log.output}
                      </span>
                    </div>
                  ))
                )}
              </div>

              {/* Shell input form */}
              <form onSubmit={handleShellSubmit} className="flex gap-2">
                <div className="relative flex-1">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-xs text-cyan-400">
                    $ adb
                  </span>
                  <input
                    type="text"
                    value={shellInput}
                    onChange={(e) => setShellInput(e.target.value)}
                    placeholder="shell input text 'Hallo', dumpsys battery, screencap..."
                    className="w-full pl-16 pr-4 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs font-mono text-white placeholder:text-slate-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!shellInput.trim()}
                  className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs font-mono transition cursor-pointer flex items-center gap-1.5 disabled:opacity-40 shadow-sm"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Senden</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      ) : (
        /* Empty State: Instructions how to connect Android via USB cable */
        <div className="p-6 sm:p-8 text-center rounded-2xl bg-slate-950/80 border border-cyan-500/30 max-w-2xl mx-auto space-y-4">
          <div className="w-12 h-12 rounded-xl bg-cyan-950/80 border border-cyan-400/50 flex items-center justify-center mx-auto">
            <Usb className="w-6 h-6 text-cyan-400" />
          </div>

          <div>
            <h3 className="text-lg font-bold text-white tracking-wide">
              Android-Smartphone per USB-Kabel verbinden
            </h3>
            <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
              Verbinden Sie Ihr Android-Handy per USB-Kabel. J.A.R.V.I.S. übernimmt die Steuerung über Lautstärke, Display, Apps und Tasten.
            </p>
          </div>

          {/* Steps */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left font-mono text-xs">
            <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1">
              <span className="text-cyan-400 font-bold">1. Kabel einstecken</span>
              <p className="text-[11px] text-slate-400 font-sans">Per USB-C Kabel verbinden.</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1">
              <span className="text-cyan-400 font-bold">2. USB-Debugging</span>
              <p className="text-[11px] text-slate-400 font-sans">In Entwickleroptionen aktivieren.</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1">
              <span className="text-cyan-400 font-bold">3. Autorisieren</span>
              <p className="text-[11px] text-slate-400 font-sans">Unten Gerät auswählen.</p>
            </div>
          </div>

          <div className="flex items-center justify-center gap-2.5 flex-wrap pt-1">
            <button
              onClick={handleConnectUsb}
              disabled={isConnecting || !isWebUsbSupported}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-300 hover:brightness-110 text-slate-950 font-bold text-xs transition cursor-pointer flex items-center gap-2 disabled:opacity-50"
            >
              <Usb className="w-4 h-4" />
              <span>{isConnecting ? 'Verbindung wird gesucht...' : 'Handy per USB verbinden'}</span>
            </button>

            <button
              onClick={handleConnectVirtual}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white font-bold text-xs transition cursor-pointer"
            >
              Virtuelles Testgerät koppeln
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
