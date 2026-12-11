import React, { useEffect, useState } from 'react';
import { AtSign, Check, Loader2, X } from 'lucide-react';
import { GAMER_AVATARS } from '../types/social';
import { checkGamerTagAvailable, normalizeGamerTag, validateGamerTag } from '../store/socialService';

interface GamerTagModalProps {
  open: boolean;
  defaultDisplayName: string;
  onClaim: (input: {
    gamerTag: string;
    displayName: string;
    avatarId: string;
    bio: string;
  }) => Promise<void>;
  onCancel?: () => void;
}

export const GamerTagModal: React.FC<GamerTagModalProps> = ({
  open,
  defaultDisplayName,
  onClaim,
  onCancel,
}) => {
  const [rawTag, setRawTag] = useState(() =>
    normalizeGamerTag(defaultDisplayName || 'player')
  );
  const [displayName, setDisplayName] = useState(defaultDisplayName || 'Player');
  const [avatarId, setAvatarId] = useState(GAMER_AVATARS[0].id);
  const [bio, setBio] = useState('');
  const [availability, setAvailability] = useState<'idle' | 'checking' | 'available' | 'taken' | 'invalid'>('idle');
  const [validationMsg, setValidationMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (defaultDisplayName && !displayName) {
      setDisplayName(defaultDisplayName);
    }
  }, [open, defaultDisplayName, displayName]);

  useEffect(() => {
    if (!open) return;
    const { valid, normalized, reason } = validateGamerTag(rawTag);
    if (!valid) {
      setAvailability('invalid');
      setValidationMsg(reason || 'Enter 3–20 lowercase letters, numbers, or underscores.');
      return;
    }

    let cancelled = false;
    setAvailability('checking');
    setValidationMsg('Checking availability...');
    const timer = window.setTimeout(async () => {
      try {
        const free = await checkGamerTagAvailable(normalized);
        if (cancelled) return;
        if (free) {
          setAvailability('available');
          setValidationMsg(`@${normalized} is available`);
        } else {
          setAvailability('taken');
          setValidationMsg(`@${normalized} is already claimed`);
        }
      } catch {
        if (!cancelled) {
          setAvailability('idle');
          setValidationMsg('Could not verify tag right now.');
        }
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [rawTag, open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { valid, normalized, reason } = validateGamerTag(rawTag);
    if (!valid) {
      setSubmitError(reason || 'Invalid gamer tag.');
      return;
    }
    if (availability === 'taken') {
      setSubmitError('Please pick a different gamer tag.');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onClaim({
        gamerTag: normalized,
        displayName: displayName.trim() || normalized,
        avatarId,
        bio: bio.trim(),
      });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to claim gamer tag.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-3xl border border-white/12 bg-[#161922] text-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-white">Claim your Gamer Tag</h2>
            <p className="text-xs text-[#9AA4B8] mt-1">
              Your unique @handle appears on every game you publish and share.
            </p>
          </div>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Close gamer tag setup"
              className="min-h-[40px] min-w-[40px] rounded-full bg-white/8 hover:bg-white/14 text-[#CBD5E1] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="gw-tag-input" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Gamer Tag
            </label>
            <div className="relative flex items-center">
              <AtSign className="w-4 h-4 text-[#FACC15] absolute left-3.5 pointer-events-none" />
              <input
                id="gw-tag-input"
                type="text"
                value={rawTag}
                onChange={(e) => setRawTag(normalizeGamerTag(e.target.value))}
                placeholder="apex_driver"
                maxLength={20}
                autoComplete="off"
                className="w-full min-h-[46px] pl-9 pr-10 rounded-xl bg-[#0F1219] border border-white/12 focus:border-[#FACC15] focus:outline-none text-sm text-white font-medium"
              />
              <div className="absolute right-3">
                {availability === 'checking' && (
                  <Loader2 className="w-4 h-4 text-[#9AA4B8] animate-spin" />
                )}
                {availability === 'available' && (
                  <Check className="w-4 h-4 text-emerald-400" />
                )}
              </div>
            </div>
            <p
              className={`text-[11px] mt-1.5 ${
                availability === 'available'
                  ? 'text-emerald-400'
                  : availability === 'taken' || availability === 'invalid'
                    ? 'text-rose-400'
                    : 'text-[#8E98AC]'
              }`}
            >
              {validationMsg}
            </p>
          </div>

          <div>
            <label htmlFor="gw-name-input" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Display Name
            </label>
            <input
              id="gw-name-input"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value.slice(0, 48))}
              placeholder="Your creator name"
              maxLength={48}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0F1219] border border-white/12 focus:border-[#FACC15] focus:outline-none text-sm text-white"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[#CBD5E1] mb-2">Choose Avatar</span>
            <div className="grid grid-cols-8 gap-2">
              {GAMER_AVATARS.map((opt) => {
                const selected = avatarId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAvatarId(opt.id)}
                    aria-label={`Select ${opt.label} avatar`}
                    className={`aspect-square rounded-full flex items-center justify-center font-display text-sm font-bold transition-transform cursor-pointer ${
                      selected ? 'ring-2 ring-white ring-offset-2 ring-offset-[#161922] scale-105' : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: opt.bg, color: opt.accent }}
                  >
                    {opt.glyph}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="gw-bio-input" className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
              Short Bio (optional)
            </label>
            <input
              id="gw-bio-input"
              type="text"
              value={bio}
              onChange={(e) => setBio(e.target.value.slice(0, 160))}
              placeholder="Building 3D supercar drifters and arcade challenges"
              maxLength={160}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#0F1219] border border-white/12 focus:border-[#FACC15] focus:outline-none text-sm text-white"
            />
          </div>

          {submitError && (
            <div className="rounded-xl bg-rose-500/12 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-200">
              {submitError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || availability === 'taken' || availability === 'invalid' || availability === 'checking'}
            className="w-full min-h-[48px] rounded-xl bg-[#FACC15] hover:bg-[#FDE047] disabled:opacity-45 text-[#14161D] font-display text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Claiming @{normalizeGamerTag(rawTag)}...</span>
              </>
            ) : (
              <span>Claim @{normalizeGamerTag(rawTag) || 'tag'} & Continue</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
