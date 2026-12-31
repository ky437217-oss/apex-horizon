import {
  Play,
  Car,
  Flag,
  Trophy,
  User,
  Settings,
} from 'lucide-react';
import type { CarSpec, MenuModal, PlayerProfile, RaceConfig, TrackSpec } from '../game/types';

interface TitleMenuProps {
  profile: PlayerProfile;
  selectedCar: CarSpec;
  selectedTrack: TrackSpec;
  raceConfig: RaceConfig;
  onPlay: () => void;
  onOpenModal: (modal: MenuModal) => void;
}

export function TitleMenu({
  profile,
  selectedCar,
  selectedTrack,
  raceConfig,
  onPlay,
  onOpenModal,
}: TitleMenuProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-10">
      {/* Subtle directional gradient scrim on left edge for sharp typography legibility without blocking the car */}
      <div
        className="pointer-events-none fixed inset-y-0 left-0 w-[56%] max-w-[740px] -z-10"
        style={{
          background:
            'linear-gradient(90deg, rgba(7,9,13,0.92) 0%, rgba(7,9,13,0.68) 55%, rgba(7,9,13,0) 100%)',
        }}
      />

      {/* Top edge: Quiet driver profile readout (no pill boxes, no backdrop-blur) */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3 text-xs tracking-wide text-slate-300 hud-text-shadow">
          <span className="font-semibold text-white">{profile.driverName}</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="font-mono-num">Lvl {profile.level}</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="font-mono-num text-amber-400">${profile.credits.toLocaleString()}</span>
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-200 bg-[rgba(7,9,13,0.72)] border border-white/10 px-3 py-1">
          <span className="text-white font-medium">{selectedTrack.name}</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="capitalize">{raceConfig.weatherId.replace('_', ' ')}</span>
          {raceConfig.timeOfDay && (
            <>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="capitalize">{raceConfig.timeOfDay}</span>
            </>
          )}
        </div>
      </div>

      {/* Main Left-Third Title Lockup & Actions (Car remains hero on center-right!) */}
      <div className="pointer-events-auto flex flex-col items-start max-w-md my-auto">
        {/* Bespoke inline SVG motorsport emblem / title lockup */}
        <svg
          viewBox="0 0 380 86"
          className="w-[290px] sm:w-[360px] h-auto mb-3 drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)]"
          role="img"
          aria-label="Apex Horizon"
        >
          <polygon points="0,12 18,12 10,70 0,70" fill="#f59e0b" />
          <polygon points="22,12 31,12 23,70 14,70" fill="#ef4444" />
          <text
            x="44"
            y="45"
            fill="#f8fafc"
            fontFamily="Chakra Petch, sans-serif"
            fontWeight="700"
            fontStyle="italic"
            fontSize="44"
            letterSpacing="2"
          >
            APEX
          </text>
          <text
            x="46"
            y="74"
            fill="#cbd5e1"
            fontFamily="Chakra Petch, sans-serif"
            fontWeight="600"
            fontSize="24"
            letterSpacing="10"
          >
            HORIZON
          </text>
        </svg>

        <div className="flex items-center gap-2 text-xs text-slate-300 mb-7 hud-text-shadow">
          <span className="font-semibold text-white">{selectedCar.brand} {selectedCar.name}</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="font-mono-num">{selectedCar.powerHp} HP</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="font-mono-num">{selectedCar.topSpeedKmh} km/h</span>
        </div>

        {/* Primary Play CTA (data-start="true" per game shell contract) */}
        <button
          type="button"
          data-start="true"
          onClick={onPlay}
          className="group skew-race mb-6 flex items-center gap-3 bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 font-display font-bold text-lg tracking-wider px-9 py-3.5 transition-all cursor-pointer shadow-[0_8px_28px_rgba(245,158,11,0.35)] whitespace-nowrap"
        >
          <span className="unskew-race flex items-center gap-2.5">
            <Play className="w-5 h-5 fill-slate-950" />
            <span>Play Race</span>
          </span>
        </button>

        {/* Secondary Navigation Buttons (all wired to real screens, zero dead buttons!) */}
        <nav aria-label="Game Menu" className="flex flex-col gap-1.5 w-full max-w-[260px]">
          <MenuRowButton
            icon={<Car className="w-4 h-4 text-amber-400" />}
            label="Garage & Cars"
            meta={`${profile.ownedCars.length} Owned`}
            onClick={() => onOpenModal('garage')}
          />
          <MenuRowButton
            icon={<Flag className="w-4 h-4 text-sky-400" />}
            label="Race Modes"
            meta="8 Modes"
            onClick={() => onOpenModal('modes')}
          />
          <MenuRowButton
            icon={<Trophy className="w-4 h-4 text-emerald-400" />}
            label="Career Mode"
            meta={`${profile.completedCareerEvents.length}/6`}
            onClick={() => onOpenModal('career')}
          />
          <MenuRowButton
            icon={<User className="w-4 h-4 text-slate-300" />}
            label="Driver Profile"
            meta={`${profile.wins} Wins`}
            onClick={() => onOpenModal('profile')}
          />
          <MenuRowButton
            icon={<Settings className="w-4 h-4 text-slate-300" />}
            label="Settings"
            meta="Graphics & Audio"
            onClick={() => onOpenModal('settings')}
          />
        </nav>
      </div>

      {/* Bottom flat borderless control hint */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-slate-300/90 hud-text-shadow">
        <div>
          W/A/S/D or Arrows Drive · Space Handbrake · Shift Nitro · C Camera · R Reset · Esc Pause
        </div>
        <div className="text-slate-400 hidden sm:block">
          Press Enter to Start
        </div>
      </div>
    </div>
  );
}

function MenuRowButton({
  icon,
  label,
  meta,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  meta: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center justify-between px-3.5 py-2.5 bg-[rgba(12,16,24,0.82)] hover:bg-[rgba(26,33,48,0.94)] border border-white/10 hover:border-amber-400/60 text-left transition-colors cursor-pointer whitespace-nowrap"
    >
      <span className="flex items-center gap-2.5 text-sm font-medium text-slate-100">
        {icon}
        <span>{label}</span>
      </span>
      <span className="text-[11px] text-slate-400 font-mono-num">{meta}</span>
    </button>
  );
}
