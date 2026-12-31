import { X } from 'lucide-react';
import type { CameraModeId, GameSettings, GraphicsQuality, TransmissionMode } from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
}

export function SettingsModal({ settings, onChange, onClose }: SettingsModalProps) {
  const update = (patch: Partial<GameSettings>) => onChange({ ...settings, ...patch });

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/70">
      <div className="w-full max-w-xl bg-[#0c1018] border border-white/15 text-white flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 className="font-display text-2xl font-bold tracking-wider">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="p-2 bg-white/5 hover:bg-white/15 border border-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto race-scroll space-y-5 text-sm">
          {/* Graphics Quality */}
          <div>
            <div className="flex items-center justify-between text-xs uppercase tracking-wider text-slate-400 mb-2">
              <span>Graphics Quality</span>
              <span className="normal-case tracking-normal text-[10px] text-slate-500">
                Low/Medium recommended for integrated GPUs
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {([
                { id: 'performance', label: 'Low' },
                { id: 'balanced', label: 'Medium' },
                { id: 'high', label: 'High' },
              ] as Array<{ id: GraphicsQuality; label: string }>).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ graphicsQuality: opt.id })}
                  className={`py-2 text-xs border cursor-pointer ${
                    settings.graphicsQuality === opt.id
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                      : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between pt-3 mt-2 border-t border-white/10 text-xs">
              <div>
                <div className="text-slate-200">Adaptive Quality Scaling</div>
                <div className="text-[10px] text-slate-400">
                  Auto-steps graphics down if frame rate drops on integrated GPUs
                </div>
              </div>
              <button
                type="button"
                onClick={() => update({ adaptiveQuality: !(settings.adaptiveQuality ?? true) })}
                className={`px-4 py-1 text-xs font-bold border cursor-pointer ${
                  (settings.adaptiveQuality ?? true)
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                    : 'bg-white/5 text-slate-400 border-white/15'
                }`}
              >
                {(settings.adaptiveQuality ?? true) ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          {/* Default Camera */}
          <div>
            <div className="text-xs uppercase tracking-wider text-slate-400 mb-2">
              Default Camera
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {(['chase', 'cockpit', 'hood', 'wheel', 'cinematic'] as CameraModeId[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => update({ defaultCamera: c })}
                  className={`py-2 text-xs capitalize border cursor-pointer ${
                    settings.defaultCamera === c
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                      : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {/* Transmission */}
          <div>
            <div className="text-xs uppercase tracking-wider text-slate-400 mb-2">
              Transmission
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(['auto', 'manual'] as TransmissionMode[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => update({ transmission: t })}
                  className={`py-2 text-xs capitalize border cursor-pointer ${
                    settings.transmission === t
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                      : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  {t === 'manual' ? 'Manual (Q/E)' : 'Automatic'}
                </button>
              ))}
            </div>
          </div>

          {/* Driving Assists */}
          <div className="flex items-center justify-between py-2 border-t border-white/10">
            <span>ABS Braking Simulation</span>
            <button
              type="button"
              onClick={() => update({ absEnabled: !settings.absEnabled })}
              className={`px-4 py-1 text-xs font-bold border cursor-pointer ${
                settings.absEnabled
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                  : 'bg-white/5 text-slate-400 border-white/15'
              }`}
            >
              {settings.absEnabled ? 'On' : 'Off'}
            </button>
          </div>
          <div className="flex items-center justify-between py-2 border-t border-white/10">
            <span>Traction Control</span>
            <button
              type="button"
              onClick={() => update({ tractionControl: !settings.tractionControl })}
              className={`px-4 py-1 text-xs font-bold border cursor-pointer ${
                settings.tractionControl
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                  : 'bg-white/5 text-slate-400 border-white/15'
              }`}
            >
              {settings.tractionControl ? 'On' : 'Off'}
            </button>
          </div>

          {/* Audio Sliders */}
          <div className="space-y-3 pt-2 border-t border-white/10">
            <label className="block text-xs text-slate-300">
              <div className="flex justify-between mb-1">
                <span>Master Volume</span>
                <span className="font-mono-num">{Math.round(settings.masterVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.masterVolume}
                onChange={(e) => update({ masterVolume: parseFloat(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>

            <label className="block text-xs text-slate-300">
              <div className="flex justify-between mb-1">
                <span>Engine Volume</span>
                <span className="font-mono-num">{Math.round(settings.engineVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.engineVolume}
                onChange={(e) => update({ engineVolume: parseFloat(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </label>

            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-300">Background Synth Pulse</span>
              <button
                type="button"
                onClick={() => update({ musicEnabled: !settings.musicEnabled })}
                className={`px-4 py-1 text-xs font-bold border cursor-pointer ${
                  settings.musicEnabled
                    ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                    : 'bg-white/5 text-slate-400 border-white/15'
                }`}
              >
                {settings.musicEnabled ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          {/* Touch Controls Mode */}
          <div className="pt-2 border-t border-white/10">
            <div className="text-xs uppercase tracking-wider text-slate-400 mb-2">
              On-Screen Touch Controls
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(['auto', 'on', 'off'] as Array<GameSettings['touchControls']>).map((tc) => (
                <button
                  key={tc}
                  type="button"
                  onClick={() => update({ touchControls: tc })}
                  className={`py-2 text-xs capitalize border cursor-pointer ${
                    settings.touchControls === tc
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                      : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                  }`}
                >
                  {tc}
                </button>
              ))}
            </div>
          </div>

          {/* Controls Reference */}
          <div className="pt-3 border-t border-white/10">
            <div className="text-xs uppercase tracking-wider text-slate-400 mb-2">
              Controls Reference
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px] text-slate-300">
              <div className="flex justify-between"><span>Drive / Steer</span><span className="font-mono-num text-amber-400">W/A/S/D or Arrows</span></div>
              <div className="flex justify-between"><span>Handbrake Drift</span><span className="font-mono-num text-amber-400">Space</span></div>
              <div className="flex justify-between"><span>Nitro Boost</span><span className="font-mono-num text-amber-400">Shift</span></div>
              <div className="flex justify-between"><span>Manual Shift</span><span className="font-mono-num text-amber-400">Q / E</span></div>
              <div className="flex justify-between"><span>Cycle Camera</span><span className="font-mono-num text-amber-400">C</span></div>
              <div className="flex justify-between"><span>Reset to Track</span><span className="font-mono-num text-amber-400">R</span></div>
              <div className="flex justify-between"><span>Mute Audio</span><span className="font-mono-num text-amber-400">M</span></div>
              <div className="flex justify-between"><span>Pause</span><span className="font-mono-num text-amber-400">Esc / P</span></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
