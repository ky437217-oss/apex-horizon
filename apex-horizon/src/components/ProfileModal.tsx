import { useState } from 'react';
import { X, RotateCcw, Award } from 'lucide-react';
import { ACHIEVEMENTS_CATALOG, CAR_CATALOG, CAREER_EVENTS, TRACK_CATALOG } from '../game/catalog';
import { formatLapTime } from '../game/storage';
import type { PlayerProfile } from '../game/types';

interface ProfileModalProps {
  profile: PlayerProfile;
  onUpdateName: (name: string) => void;
  onResetProfile: () => void;
  onClose: () => void;
}

export function ProfileModal({
  profile,
  onUpdateName,
  onResetProfile,
  onClose,
}: ProfileModalProps) {
  const [nameInput, setNameInput] = useState(profile.driverName);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSave = () => {
    const trimmed = nameInput.trim();
    if (trimmed) onUpdateName(trimmed.slice(0, 24));
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/70">
      <div className="w-full max-w-2xl bg-[#0c1018] border border-white/15 text-white flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 className="font-display text-2xl font-bold tracking-wider">Driver Profile</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Profile"
            className="p-2 bg-white/5 hover:bg-white/15 border border-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto race-scroll space-y-6">
          {/* Editable Driver Name */}
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
            <label className="flex-1 text-xs text-slate-400">
              Driver Name
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onBlur={handleSave}
                maxLength={24}
                className="mt-1 w-full bg-white/5 border border-white/15 px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </label>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs tracking-wider cursor-pointer"
            >
              Save Name
            </button>
          </div>

          {/* Core Stats Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <ProfileStat label="Driver Level" value={`LVL ${profile.level}`} />
            <ProfileStat label="Credits" value={`$${profile.credits.toLocaleString()}`} accent />
            <ProfileStat label="Races / Wins" value={`${profile.totalRaces} / ${profile.wins}`} />
            <ProfileStat label="Garage Cars" value={`${profile.ownedCars.length} / ${CAR_CATALOG.length}`} />
            <ProfileStat label="Top Speed" value={`${profile.topSpeedRecordKmh ?? 0} km/h`} />
            <ProfileStat label="Podiums" value={String(profile.podiums)} />
            <ProfileStat label="Career Events" value={`${profile.completedCareerEvents.length} / ${CAREER_EVENTS.length}`} />
            <ProfileStat label="Champ. Points" value={String(profile.championshipPoints)} />
          </div>

          {/* Achievements */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-amber-400" />
                Achievements
              </span>
              <span className="font-mono-num text-amber-400">
                {(profile.unlockedAchievements ?? []).length} / {ACHIEVEMENTS_CATALOG.length}
              </span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {ACHIEVEMENTS_CATALOG.map((ach) => {
                const unlocked = (profile.unlockedAchievements ?? []).includes(ach.id);
                return (
                  <div
                    key={ach.id}
                    className={`p-3 border ${
                      unlocked
                        ? 'bg-[rgba(245,158,11,0.12)] border-amber-400/50'
                        : 'bg-white/[0.02] border-white/10 opacity-65'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-xs font-bold ${unlocked ? 'text-amber-300' : 'text-slate-300'}`}>
                        {ach.title}
                      </span>
                      <span className="text-[10px] font-mono-num text-emerald-400">
                        +${ach.rewardCredits.toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">{ach.description}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Best Lap Records */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Personal Track Records
            </h3>
            <div className="divide-y divide-white/10 border border-white/10">
              {TRACK_CATALOG.map((t) => (
                <div key={t.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <span className="text-slate-200">{t.name}</span>
                  <span className="font-mono-num text-amber-400">
                    {formatLapTime(profile.bestLaps[t.id] ?? 0)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Reset Progress */}
          <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-400">All progress is saved locally in your browser.</span>
            {confirmReset ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onResetProfile();
                    setConfirmReset(false);
                    onClose();
                  }}
                  className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-xs font-bold cursor-pointer"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-1.5 bg-white/10 text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-red-400 border border-red-400/30 hover:bg-red-500/10 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset Save
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ProfileStat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="p-3 bg-white/[0.03] border border-white/10">
      <div className="text-[11px] text-slate-400">{label}</div>
      <div className={`font-mono-num text-base font-bold mt-0.5 ${accent ? 'text-amber-400' : 'text-white'}`}>
        {value}
      </div>
    </div>
  );
}
