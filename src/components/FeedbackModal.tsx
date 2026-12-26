import { useEffect, useState } from 'react';
import { Check, Star, X } from 'lucide-react';

interface FeedbackModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const RATING_LABELS: Record<number, string> = {
  1: 'À améliorer',
  2: 'Passable',
  3: 'Correct',
  4: 'Très bien',
  5: 'Top !',
};

export function FeedbackModal({ isOpen, onClose }: FeedbackModalProps) {
  const [rating, setRating] = useState<number>(0);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleClose = () => {
    setError(null);
    if (submitted) {
      setRating(0);
      setMessage('');
      setSubmitted(false);
    }
    onClose();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (rating < 1 || rating > 5) {
      setError('Choisis une note entre 1 et 5 avant d’envoyer ton avis.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating,
          message: message.trim(),
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(
          data?.error ??
            'Impossible d’envoyer ton avis pour le moment. Réessaie plus tard.',
        );
        return;
      }
      setSubmitted(true);
    } catch {
      setError('Connexion interrompue. Réessaie dans quelques instants.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#111827]/40 backdrop-blur-[2px]"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-modal-title"
    >
      <div
        className="w-full max-w-md bg-white border border-[#E5E7EB] rounded-2xl p-6 shadow-xl animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="feedback-modal-title"
              className="font-display text-xl font-bold text-[#111827]"
            >
              Donner mon avis
            </h2>
            <p className="mt-1 text-sm text-[#6B7280]">
              Sans compte ni inscription. Ton retour aide à améliorer TekkiBac.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fermer"
            className="p-1.5 -mr-1.5 text-[#6B7280] hover:text-[#111827] hover:bg-[#F3F4F6] rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submitted ? (
          <div className="mt-6 text-center space-y-4 py-3">
            <div className="w-11 h-11 rounded-full bg-[#ECFDF5] text-[#047857] flex items-center justify-center mx-auto">
              <Check className="w-5 h-5" />
            </div>
            <div>
              <p className="font-display text-lg font-semibold text-[#111827]">
                Merci pour ton avis !
              </p>
              <p className="mt-1.5 text-sm text-[#4B5563]">
                Il a bien été transmis et va nous aider à rendre TekkiBac encore plus utile pour tes révisions.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="mt-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer"
            >
              Fermer
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-5">
            <div>
              <span className="block text-sm font-medium text-[#111827] mb-2.5">
                Ta note
              </span>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((value) => {
                  const active = value <= rating;
                  return (
                    <button
                      key={value}
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setRating(value);
                        setError(null);
                      }}
                      aria-label={`Noter ${value} sur 5`}
                      aria-pressed={rating === value}
                      className={`flex-1 py-2.5 rounded-lg border flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-60 ${
                        active
                          ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#1D4ED8]'
                          : 'bg-white border-[#E5E7EB] text-[#6B7280] hover:border-[#9CA3AF]'
                      }`}
                    >
                      <Star
                        className={`w-4 h-4 ${active ? 'fill-[#1D4ED8]' : ''}`}
                        aria-hidden="true"
                      />
                      <span className="text-xs font-medium tabular-nums">
                        {value}
                      </span>
                    </button>
                  );
                })}
              </div>
              {rating > 0 && (
                <p className="mt-2 text-xs text-[#4B5563]">
                  Note choisie : {rating}/5 — {RATING_LABELS[rating]}
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <label
                  htmlFor="feedback-message"
                  className="text-sm font-medium text-[#111827]"
                >
                  Ton message{' '}
                  <span className="font-normal text-[#6B7280]">(facultatif)</span>
                </label>
                <span className="text-xs text-[#6B7280] tabular-nums">
                  {message.length} / 1 000
                </span>
              </div>
              <textarea
                id="feedback-message"
                rows={4}
                maxLength={1000}
                disabled={submitting}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Ce qui t’a aidé, ou ce qu’on devrait améliorer…"
                className="w-full p-3 text-sm text-[#111827] bg-[#F9FAFB] border border-[#D1D5DB] rounded-lg placeholder:text-[#9CA3AF] focus:bg-white focus:border-[#1D4ED8] focus:outline-none resize-none disabled:opacity-60"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-3.5 py-2.5"
              >
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                className="px-4 py-2.5 text-sm font-medium text-[#4B5563] hover:text-[#111827] cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Envoi…' : 'Envoyer mon avis'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
