import { X, Play, CloudRain, Sun, Cloud, CloudFog, Moon, RefreshCw } from 'lucide-react';
import {
  GAME_MODE_CATALOG,
  TIME_OF_DAY_PRESETS,
  TRACK_CATALOG,
  WEATHER_CATALOG,
} from '../game/catalog';
import type {
  DifficultyId,
  GameModeId,
  RaceConfig,
  TimeOfDayPreset,
  TrackId,
  TransmissionMode,
  WeatherId,
} from '../game/types';

interface RaceSetupModalProps {
  config: RaceConfig;
  transmission: TransmissionMode;
  onChange: (next: RaceConfig) => void;
  onTransmissionChange: (t: TransmissionMode) => void;
  onStart: () => void;
  onClose: () => void;
}

const WEATHER_ICON: Record<WeatherId, React.ReactNode> = {
  sunny: <Sun className="w-4 h-4 text-amber-400" />,
  cloudy: <Cloud className="w-4 h-4 text-slate-300" />,
  light_rain: <CloudRain className="w-4 h-4 text-sky-300" />,
  heavy_rain: <CloudRain className="w-4 h-4 text-blue-400" />,
  rain: <CloudRain className="w-4 h-4 text-sky-400" />,
  fog: <CloudFog className="w-4 h-4 text-slate-300" />,
  night: <Moon className="w-4 h-4 text-indigo-300" />,
  dynamic: <RefreshCw className="w-4 h-4 text-emerald-400" />,
};

export function RaceSetupModal({
  config,
  transmission,
  onChange,
  onTransmissionChange,
  onStart,
  onClose,
}: RaceSetupModalProps) {
  const update = (patch: Partial<RaceConfig>) => onChange({ ...config, ...patch });

  const selectMode = (mode: GameModeId) => {
    const spec = GAME_MODE_CATALOG.find((m) => m.id === mode);
    update({ mode, laps: spec?.laps ?? 3, careerEventId: undefined });
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/70">
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col bg-[#0c1018] border border-white/15 text-white overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-wider">Race Setup &amp; Modes</h2>
            <p className="text-xs text-slate-400">
              Choose game mode, environment, dynamic weather, AI skill, and transmission
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Race Setup"
            className="p-2 bg-white/5 hover:bg-white/15 border border-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto race-scroll p-6 space-y-6">
          {/* 1. Race Modes (All 8 modes) */}
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-400 mb-3">
              01. Game Mode ({GAME_MODE_CATALOG.length})
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              {GAME_MODE_CATALOG.map((m) => {
                const active = config.mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => selectMode(m.id)}
                    className={`p-3 text-left border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[rgba(245,158,11,0.16)] border-amber-400'
                        : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="font-display font-bold text-sm text-white">{m.name}</div>
                    <p className="text-[11px] text-slate-400 mt-1 leading-snug">{m.shortDesc}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Tracks (All 6 requested environments!) */}
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-400 mb-3">
              02. Location &amp; Track
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {TRACK_CATALOG.map((t) => {
                const active = config.trackId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => update({ trackId: t.id as TrackId })}
                    className={`p-3.5 text-left border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[rgba(245,158,11,0.16)] border-amber-400'
                        : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>{t.region}</span>
                      <span className="font-mono-num">{t.lengthLabel}</span>
                    </div>
                    <div className="font-display font-bold text-base text-white mt-0.5">{t.name}</div>
                    <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{t.description}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Dynamic Weather & Time */}
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-400 mb-3">
              03. Weather &amp; Time of Day
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 mb-3">
              {WEATHER_CATALOG.map((w) => {
                const active = config.weatherId === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => update({ weatherId: w.id })}
                    className={`p-2.5 text-left border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[rgba(245,158,11,0.16)] border-amber-400'
                        : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      {WEATHER_ICON[w.id]}
                      <span className="truncate">{w.name}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-1 font-mono-num">
                      Grip {Math.round(w.gripMultiplier * 100)}%
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 mr-1">
                Time of Day:
              </span>
              <button
                type="button"
                onClick={() => update({ timeOfDay: undefined })}
                className={`px-3 py-1 text-[11px] border cursor-pointer ${
                  !config.timeOfDay
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                    : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                }`}
              >
                Auto
              </button>
              {TIME_OF_DAY_PRESETS.map((tod) => {
                const active = config.timeOfDay === tod.id;
                return (
                  <button
                    key={tod.id}
                    type="button"
                    onClick={() => update({ timeOfDay: tod.id as TimeOfDayPreset })}
                    className={`px-3 py-1 text-[11px] border cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                        : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    {tod.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 4. AI Difficulty, Laps & Transmission */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2 border-t border-white/10">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                AI Difficulty
              </div>
              <div className="flex gap-1.5">
                {(['easy', 'pro', 'legend'] as DifficultyId[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => update({ difficulty: d })}
                    className={`flex-1 py-2 text-xs font-medium capitalize border cursor-pointer ${
                      config.difficulty === d
                        ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                        : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    {d === 'legend' ? 'Apex' : d}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Laps {config.mode === 'free_roam' ? '(Endless)' : ''}
              </div>
              <div className="flex gap-1.5">
                {[1, 2, 3, 5].map((l) => (
                  <button
                    key={l}
                    type="button"
                    disabled={config.mode === 'free_roam'}
                    onClick={() => update({ laps: l })}
                    className={`flex-1 py-2 text-xs font-mono-num border cursor-pointer disabled:opacity-40 ${
                      config.laps === l && config.mode !== 'free_roam'
                        ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                        : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Transmission
              </div>
              <div className="flex gap-1.5">
                {(['auto', 'manual'] as TransmissionMode[]).map((tr) => (
                  <button
                    key={tr}
                    type="button"
                    onClick={() => onTransmissionChange(tr)}
                    className={`flex-1 py-2 text-xs font-medium capitalize border cursor-pointer ${
                      transmission === tr
                        ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                        : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                    }`}
                  >
                    {tr === 'manual' ? 'Manual (Q/E)' : 'Automatic'}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* Footer CTA */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-white/10 bg-[#090c13]">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 text-sm text-slate-300 hover:text-white border border-white/15 cursor-pointer"
          >
            Back
          </button>
          <button
            type="button"
            onClick={onStart}
            className="flex items-center gap-2 px-7 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold tracking-wider text-sm cursor-pointer"
          >
            <Play className="w-4 h-4 fill-slate-950" />
            <span>Launch Event</span>
          </button>
        </div>
      </div>
    </div>
  );
}
