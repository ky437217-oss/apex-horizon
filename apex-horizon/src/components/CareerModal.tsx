import { X, Trophy, CheckCircle2, Play } from 'lucide-react';
import { CAREER_EVENTS, getModeById, getTrackById } from '../game/catalog';
import type { CareerEvent, PlayerProfile } from '../game/types';

interface CareerModalProps {
  profile: PlayerProfile;
  onStartEvent: (event: CareerEvent) => void;
  onClose: () => void;
}

export function CareerModal({ profile, onStartEvent, onClose }: CareerModalProps) {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/70">
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col bg-[#0c1018] border border-white/15 text-white">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-wider">Career Mode</h2>
            <p className="text-xs text-slate-400">
              Complete events to earn credits, XP, and unlock championship tiers
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Career"
            className="p-2 bg-white/5 hover:bg-white/15 border border-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto race-scroll p-6 grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {CAREER_EVENTS.map((evt, idx) => {
            const done = profile.completedCareerEvents.includes(evt.id);
            const track = getTrackById(evt.trackId);
            const mode = getModeById(evt.mode);
            return (
              <div
                key={evt.id}
                className={`p-4 border flex flex-col justify-between gap-3 ${
                  done
                    ? 'bg-[rgba(16,185,129,0.08)] border-emerald-500/40'
                    : 'bg-white/[0.03] border-white/10'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Tier {evt.tier} · Event {idx + 1}</span>
                    {done ? (
                      <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Completed
                      </span>
                    ) : (
                      <span className="text-amber-400 font-mono-num">
                        +${evt.rewardCredits.toLocaleString()}
                      </span>
                    )}
                  </div>
                  <h3 className="font-display text-lg font-bold text-white mt-1 flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>{evt.title}</span>
                  </h3>
                  <p className="text-xs text-slate-300 mt-1">{evt.subtitle}</p>
                  <div className="text-[11px] text-slate-400 mt-2">
                    {track.name} · {mode.name} · <span className="capitalize">{evt.weatherId}</span> · {evt.laps} Laps
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onStartEvent(evt)}
                  className="w-full py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-slate-950" />
                  <span>{done ? 'Replay Event' : 'Start Event'}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
