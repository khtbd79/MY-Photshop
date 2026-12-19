import React, { useState } from 'react';
import { X, Sun, Moon, RotateCcw } from 'lucide-react';
import { DEFAULT_APP_SETTINGS, type AppSettings, type ImageFormat } from '../types';
import { PAPER_PRESETS, PHOTO_PRESETS } from '../image-engine/units';

interface SettingsModalProps {
  settings: AppSettings;
  onUpdate: (next: AppSettings) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ settings, onUpdate, onClose }) => {
  const [tab, setTab] = useState<'prefs' | 'windows'>('prefs');

  const patch = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    onUpdate({ ...settings, [key]: value });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-white dark:bg-[#222428] border border-slate-300 dark:border-zinc-700 rounded-lg shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-zinc-700">
          <div className="flex items-center gap-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Settings</h2>
            <div className="flex items-center gap-1 p-0.5 rounded bg-slate-200 dark:bg-zinc-900 text-[11px]">
              <button
                onClick={() => setTab('prefs')}
                className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                  tab === 'prefs'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Preferences
              </button>
              <button
                onClick={() => setTab('windows')}
                className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                  tab === 'windows'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Windows EXE Build
              </button>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {tab === 'prefs' ? (
          <div className="p-4 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium text-slate-800 dark:text-zinc-100">Appearance Theme</div>
                <div className="text-[11px] text-slate-500 dark:text-zinc-400">Saved locally on this device</div>
              </div>
              <div className="flex items-center gap-1 p-0.5 rounded bg-slate-200 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700">
                <button
                  onClick={() => patch('theme', 'dark')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                    settings.theme === 'dark' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  <Moon className="w-3 h-3" />
                  Dark
                </button>
                <button
                  onClick={() => patch('theme', 'light')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                    settings.theme === 'light' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  <Sun className="w-3 h-3" />
                  Light
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-zinc-700/80">
              <div>
                <label className="block mb-1 text-slate-600 dark:text-zinc-300">Default Export Format</label>
                <select
                  value={settings.defaultExportFormat}
                  onChange={(e) => patch('defaultExportFormat', e.target.value as ImageFormat)}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                >
                  <option value="image/jpeg">JPEG</option>
                  <option value="image/png">PNG</option>
                  <option value="application/pdf">PDF</option>
                </select>
              </div>
              <div>
                <label className="block mb-1 text-slate-600 dark:text-zinc-300">Default Print DPI</label>
                <input
                  type="number"
                  min={72}
                  max={600}
                  value={settings.defaultDpi}
                  onChange={(e) => patch('defaultDpi', Math.max(72, Math.min(600, Number(e.target.value) || 300)))}
                  className="w-full px-2.5 py-1.5 rounded font-mono bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-zinc-300">Default Image Quality</span>
                <span className="font-mono tabular-nums text-slate-800 dark:text-zinc-100">{settings.defaultQuality}%</span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={settings.defaultQuality}
                onChange={(e) => patch('defaultQuality', Number(e.target.value))}
                className="studio-slider w-full block"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-zinc-700/80">
              <div>
                <label className="block mb-1 text-slate-600 dark:text-zinc-300">Default Paper Size</label>
                <select
                  value={settings.defaultPaperId}
                  onChange={(e) => patch('defaultPaperId', e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                >
                  {PAPER_PRESETS.filter((p) => p.id !== 'custom').map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block mb-1 text-slate-600 dark:text-zinc-300">Default Passport Size</label>
                <select
                  value={settings.defaultPassportPresetId}
                  onChange={(e) => patch('defaultPassportPresetId', e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded bg-slate-50 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-zinc-100"
                >
                  {PHOTO_PRESETS.filter((p) => p.category === 'passport').map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 space-y-3 text-xs text-slate-700 dark:text-zinc-300 leading-relaxed">
            <p>
              This project includes ready-to-use Electron desktop wrapper files in <code className="font-mono text-[11px] px-1 py-0.5 rounded bg-slate-100 dark:bg-zinc-800">electron/main.cjs</code>, <code className="font-mono text-[11px] px-1 py-0.5 rounded bg-slate-100 dark:bg-zinc-800">electron/preload.cjs</code>, and <code className="font-mono text-[11px] px-1 py-0.5 rounded bg-slate-100 dark:bg-zinc-800">electron-builder.json</code>.
            </p>
            <div className="p-3 rounded bg-slate-100 dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 font-mono text-[11px] space-y-1 text-slate-800 dark:text-zinc-200 select-text">
              <div>npm install -D electron electron-builder</div>
              <div>npm run build</div>
              <div>npx electron-builder --win --x64 --config electron-builder.json</div>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              Builds both a Windows 64-bit NSIS installer (.exe) with Desktop & Start Menu shortcuts and a portable executable inside <code className="font-mono">release/</code>. All assets and processing run 100% offline.
            </p>
          </div>
        )}

        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 dark:border-zinc-700 bg-slate-50 dark:bg-[#1c1e22]">
          <button
            onClick={() => onUpdate({ ...DEFAULT_APP_SETTINGS })}
            className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded text-xs font-medium bg-blue-600 text-white hover:bg-blue-500 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
