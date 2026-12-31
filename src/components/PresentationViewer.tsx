import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  HelpCircle,
  Lightbulb,
  Maximize2,
  Minimize2,
  RotateCw,
} from 'lucide-react';
import type {
  PresentationData,
  PresentationSlide,
  SlideDiagram,
  SlideKind,
  StudyTab,
} from '../types';
import { SourceExcerptBlock } from './SourceExcerptBlock';

interface PresentationViewerProps {
  presentation: PresentationData;
  onJumpToSource: (excerpt: string) => void;
  onOpenTab?: (tab: StudyTab) => void;
}

const SLIDE_ACCENTS: Record<
  SlideKind,
  { bar: string; labelText: string; badgeBg: string; softBg: string; border: string; defaultKicker: string }
> = {
  titre: {
    bar: 'bg-[#1D4ED8]',
    labelText: 'text-[#1D4ED8]',
    badgeBg: 'bg-[#EFF6FF]',
    softBg: 'bg-[#EFF6FF]/60',
    border: 'border-[#BFDBFE]',
    defaultKicker: 'Présentation du cours',
  },
  plan: {
    bar: 'bg-[#1E40AF]',
    labelText: 'text-[#1E40AF]',
    badgeBg: 'bg-[#EFF6FF]',
    softBg: 'bg-[#F8FAFC]',
    border: 'border-[#E2E8F0]',
    defaultKicker: 'Plan du cours',
  },
  idee: {
    bar: 'bg-[#1D4ED8]',
    labelText: 'text-[#1D4ED8]',
    badgeBg: 'bg-[#EFF6FF]',
    softBg: 'bg-[#EFF6FF]/55',
    border: 'border-[#BFDBFE]',
    defaultKicker: 'Idée clé',
  },
  exemple: {
    bar: 'bg-[#047857]',
    labelText: 'text-[#047857]',
    badgeBg: 'bg-[#ECFDF5]',
    softBg: 'bg-[#ECFDF5]/70',
    border: 'border-[#A7F3D0]',
    defaultKicker: 'Exemple du cours',
  },
  schema: {
    bar: 'bg-[#6D28D9]',
    labelText: 'text-[#6D28D9]',
    badgeBg: 'bg-[#F5F3FF]',
    softBg: 'bg-[#F5F3FF]/60',
    border: 'border-[#DDD6FE]',
    defaultKicker: 'Schéma simplifié',
  },
  resume: {
    bar: 'bg-[#B45309]',
    labelText: 'text-[#B45309]',
    badgeBg: 'bg-[#FFFBEB]',
    softBg: 'bg-[#FFFBEB]/75',
    border: 'border-[#FDE68A]',
    defaultKicker: 'En résumé',
  },
  questions: {
    bar: 'bg-[#0F766E]',
    labelText: 'text-[#0F766E]',
    badgeBg: 'bg-[#F0FDFA]',
    softBg: 'bg-[#F0FDFA]/70',
    border: 'border-[#99F6E4]',
    defaultKicker: 'Pour t’entraîner',
  },
};

function normalizeMatch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function SlideDiagramBlock({ diagram }: { diagram: SlideDiagram }) {
  const nodes = diagram.nodes.slice(0, 6);

  if (diagram.type === 'comparaison') {
    return (
      <div className="space-y-4">
        {diagram.caption && (
          <p className="text-sm font-medium text-[#5B21B6]">{diagram.caption}</p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {nodes.map((node, idx) => (
            <div
              key={idx}
              className="rounded-xl bg-[#F5F3FF]/65 border border-[#DDD6FE] p-4 sm:p-5 space-y-1.5"
            >
              <div className="text-xs font-semibold uppercase tracking-wide text-[#6D28D9] tabular-nums">
                Point {idx + 1}
              </div>
              <h3 className="font-display text-lg sm:text-xl font-bold text-[#111827] leading-snug">
                {node.label}
              </h3>
              {node.detail && (
                <p className="text-base text-[#374151] leading-relaxed">
                  {node.detail}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (diagram.type === 'bloc_central') {
    const centerLabel = diagram.caption || 'Idée centrale';
    return (
      <div className="space-y-5">
        <div className="flex justify-center">
          <div className="inline-flex items-center justify-center text-center px-6 py-3.5 rounded-2xl bg-[#6D28D9] text-white font-display text-lg sm:text-2xl font-bold shadow-sm max-w-md">
            {centerLabel}
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {nodes.map((node, idx) => (
            <div
              key={idx}
              className="rounded-xl bg-white border-2 border-[#DDD6FE] p-4 space-y-1.5"
            >
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#F5F3FF] text-[#6D28D9] text-xs font-bold inline-flex items-center justify-center shrink-0 tabular-nums">
                  {idx + 1}
                </span>
                <h3 className="font-display text-base sm:text-lg font-bold text-[#111827] leading-snug">
                  {node.label}
                </h3>
              </div>
              {node.detail && (
                <p className="text-sm sm:text-base text-[#4B5563] leading-relaxed pl-8">
                  {node.detail}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (diagram.type === 'cycles') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {diagram.caption && (
            <p className="text-sm font-medium text-[#5B21B6]">{diagram.caption}</p>
          )}
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6D28D9]">
            <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
            Enchaînement continu
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {nodes.map((node, idx) => (
            <div
              key={idx}
              className="rounded-xl bg-white border-2 border-[#DDD6FE] p-4 flex items-start gap-3"
            >
              <span className="w-8 h-8 rounded-full bg-[#6D28D9] text-white text-sm font-bold inline-flex items-center justify-center shrink-0 tabular-nums">
                {idx + 1}
              </span>
              <div className="min-w-0 space-y-1">
                <h3 className="font-display text-base sm:text-lg font-bold text-[#111827] leading-snug">
                  {node.label}
                </h3>
                {node.detail && (
                  <p className="text-sm sm:text-base text-[#4B5563] leading-relaxed">
                    {node.detail}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Default: 'etapes' (vertical flow on mobile, horizontal arrows on wide screens)
  return (
    <div className="space-y-4">
      {diagram.caption && (
        <p className="text-sm font-medium text-[#5B21B6]">{diagram.caption}</p>
      )}
      <div className="flex flex-col lg:flex-row lg:items-stretch gap-2.5 lg:gap-2">
        {nodes.map((node, idx) => (
          <div key={idx} className="flex flex-col lg:flex-row lg:items-center flex-1 min-w-0 gap-2">
            <div className="flex-1 rounded-xl bg-white border-2 border-[#DDD6FE] p-4 space-y-1.5 min-w-0">
              <div className="text-xs font-bold text-[#6D28D9] tabular-nums">
                Étape {idx + 1}
              </div>
              <h3 className="font-display text-base sm:text-lg font-bold text-[#111827] leading-snug">
                {node.label}
              </h3>
              {node.detail && (
                <p className="text-sm sm:text-base text-[#4B5563] leading-relaxed">
                  {node.detail}
                </p>
              )}
            </div>
            {idx < nodes.length - 1 && (
              <div className="flex items-center justify-center text-[#7C3AED] shrink-0 py-0.5 lg:py-0">
                <ArrowDown className="w-5 h-5 lg:hidden" aria-hidden="true" />
                <ArrowRight className="w-5 h-5 hidden lg:block" aria-hidden="true" />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function PresentationViewer({
  presentation,
  onJumpToSource,
  onOpenTab,
}: PresentationViewerProps) {
  const slides = presentation.slides;
  const totalSlides = slides.length;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [revealedAnswers, setRevealedAnswers] = useState<Record<string, boolean>>({});
  const [shownHints, setShownHints] = useState<Record<string, boolean>>({});

  const wrapperRef = useRef<HTMLDivElement>(null);
  const slideScrollRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const safeIndex = Math.max(0, Math.min(totalSlides - 1, currentIndex));
  const slide: PresentationSlide | undefined = slides[safeIndex];
  const progressPct = totalSlides > 0 ? Math.round(((safeIndex + 1) / totalSlides) * 100) : 0;

  const goToSlide = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(totalSlides - 1, index));
      setCurrentIndex(clamped);
      if (slideScrollRef.current) {
        slideScrollRef.current.scrollTop = 0;
      }
    },
    [totalSlides],
  );

  const goPrev = useCallback(() => {
    goToSlide(safeIndex - 1);
  }, [goToSlide, safeIndex]);

  const goNext = useCallback(() => {
    goToSlide(safeIndex + 1);
  }, [goToSlide, safeIndex]);

  const toggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => {
      const next = !prev;
      try {
        if (next && wrapperRef.current?.requestFullscreen) {
          void wrapperRef.current.requestFullscreen().catch(() => {
            // CSS fixed overlay remains active as reliable fallback
          });
        } else if (!next && document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen().catch(() => {
            // Ignore exit errors inside embedded frames
          });
        }
      } catch {
        // Fallback overlay handles fullscreen cleanly
      }
      return next;
    });
  }, []);

  // Keep state synced when user exits native fullscreen with browser UI / Esc
  useEffect(() => {
    const handleFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen((prev) => (prev ? false : prev));
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Lock body scroll while in fullscreen overlay
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreen]);

  // Keyboard navigation (arrows, space, f, Escape)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        goNext();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goPrev();
      } else if (event.key === ' ' && tag !== 'button' && tag !== 'a') {
        event.preventDefault();
        goNext();
      } else if (event.key === 'Escape' && isFullscreen) {
        event.preventDefault();
        setIsFullscreen(false);
        if (document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen().catch(() => {});
        }
      } else if (event.key.toLowerCase() === 'f' && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        toggleFullscreen();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goNext, goPrev, isFullscreen, toggleFullscreen]);

  // Reset reveal toggles when switching decks
  useEffect(() => {
    setCurrentIndex(0);
    setRevealedAnswers({});
    setShownHints({});
  }, [presentation]);

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    // Trigger slide flip only on clear horizontal swipes
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) goNext();
      else goPrev();
    }
  };

  const handleJumpFromSource = (excerpt: string) => {
    if (isFullscreen) {
      setIsFullscreen(false);
      if (document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => {});
      }
    }
    onJumpToSource(excerpt);
  };

  const jumpToPlanTarget = (label: string) => {
    const target = normalizeMatch(label);
    if (!target) return;
    const matchIndex = slides.findIndex((s, idx) => {
      if (idx === safeIndex || s.kind === 'titre' || s.kind === 'plan') return false;
      const titleNorm = normalizeMatch(s.title);
      return titleNorm.includes(target) || target.includes(titleNorm);
    });
    if (matchIndex !== -1) {
      goToSlide(matchIndex);
    }
  };

  if (!slide || totalSlides === 0) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center text-base text-[#4B5563]">
        Aucune diapositive disponible pour cette fiche.
      </div>
    );
  }

  const accent = SLIDE_ACCENTS[slide.kind] || SLIDE_ACCENTS.idee;
  const kickerText = slide.kicker || accent.defaultKicker;

  return (
    <div
      ref={wrapperRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-[#F1F5F9] flex flex-col p-3 sm:p-6 overflow-hidden'
          : 'space-y-4 animate-fade-in'
      }
    >
      {/* Top control bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-sm sm:text-base font-semibold text-[#111827] tabular-nums whitespace-nowrap">
            Diapo {safeIndex + 1} sur {totalSlides}
          </span>
          <span className="hidden sm:inline text-sm text-[#6B7280] truncate">
            {presentation.deckTitle}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden md:inline text-xs text-[#6B7280] mr-1">
            Glisse ou utilise ← →
          </span>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#111827] bg-white border border-[#D1D5DB] hover:border-[#111827] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                Quitter plein écran
              </>
            ) : (
              <>
                <Maximize2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                Plein écran
              </>
            )}
          </button>
        </div>
      </div>

      {/* Slim progress indicator */}
      <div
        className="h-2 w-full bg-[#E5E7EB] rounded-full overflow-hidden shrink-0"
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={totalSlides}
        aria-valuenow={safeIndex + 1}
        aria-label={`Progression : diapositive ${safeIndex + 1} sur ${totalSlides}`}
      >
        <div
          className="h-full bg-[#1D4ED8] transition-all duration-300 ease-out"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Main Slide Canvas */}
      <article
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={`relative bg-white border border-[#E5E7EB] rounded-2xl shadow-sm flex flex-col overflow-hidden ${
          isFullscreen
            ? 'flex-1 min-h-0 max-w-5xl w-full mx-auto'
            : 'min-h-[420px] sm:min-h-[480px]'
        }`}
      >
        {/* Top accent stripe */}
        <div className={`h-1.5 w-full shrink-0 ${accent.bar}`} aria-hidden="true" />

        {/* Scrollable slide body so big mobile text never clips */}
        <div
          ref={slideScrollRef}
          className="flex-1 overflow-y-auto px-5 py-7 sm:px-10 sm:py-10 lg:px-14 lg:py-12 flex flex-col justify-between gap-7"
        >
          {/* Slide main content */}
          <div className={slide.kind === 'titre' ? 'my-auto space-y-6 max-w-3xl' : 'space-y-6'}>
            <div className="space-y-3">
              <span
                className={`inline-block px-3 py-1 rounded-full text-xs sm:text-sm font-semibold ${accent.badgeBg} ${accent.labelText}`}
              >
                {kickerText}
              </span>

              <h2
                className={
                  slide.kind === 'titre'
                    ? 'font-display text-3xl sm:text-5xl font-bold text-[#111827] tracking-tight leading-[1.12] text-balance'
                    : 'font-display text-2xl sm:text-4xl font-bold text-[#111827] tracking-tight leading-[1.18] text-balance'
                }
              >
                {slide.title}
              </h2>

              {slide.kind === 'titre' && presentation.subjectLabel && (
                <p className="text-base sm:text-lg font-medium text-[#1D4ED8]">
                  {presentation.subjectLabel}
                </p>
              )}

              {slide.subtitle && (
                <p className="text-lg sm:text-xl text-[#4B5563] leading-relaxed max-w-2xl">
                  {slide.subtitle}
                </p>
              )}
            </div>

            {/* Slide Kind: TITRE */}
            {slide.kind === 'titre' && totalSlides > 1 && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={goNext}
                  className="min-h-[52px] inline-flex items-center gap-2.5 px-7 py-3.5 text-base font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-xl transition-colors cursor-pointer"
                >
                  Commencer la présentation
                  <ChevronRight className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Slide Kind: PLAN */}
            {slide.kind === 'plan' && slide.bullets && slide.bullets.length > 0 && (
              <ol className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                {slide.bullets.map((item, idx) => (
                  <li key={idx}>
                    <button
                      type="button"
                      onClick={() => jumpToPlanTarget(item)}
                      className="w-full min-h-[58px] text-left flex items-center gap-4 p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] hover:border-[#1D4ED8] hover:bg-[#EFF6FF]/60 transition-colors cursor-pointer"
                    >
                      <span className="font-display text-xl sm:text-2xl font-bold text-[#1D4ED8] tabular-nums shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="text-base sm:text-lg font-medium text-[#111827] leading-snug">
                        {item}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            )}

            {/* Slide Kind: IDEE */}
            {slide.kind === 'idee' && (
              <div className="space-y-6">
                {slide.keyIdea && (
                  <div
                    className={`rounded-2xl border p-5 sm:p-6 ${accent.softBg} ${accent.border}`}
                  >
                    <p className="text-xl sm:text-2xl font-semibold text-[#111827] leading-snug">
                      {slide.keyIdea}
                    </p>
                  </div>
                )}

                {slide.bullets && slide.bullets.length > 0 && (
                  <ul className="space-y-3.5">
                    {slide.bullets.map((bullet, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-3.5 text-lg sm:text-xl text-[#1F2937] leading-relaxed"
                      >
                        <span
                          className="mt-2.5 w-2.5 h-2.5 rounded-full bg-[#1D4ED8] shrink-0"
                          aria-hidden="true"
                        />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Slide Kind: EXEMPLE */}
            {slide.kind === 'exemple' && (
              <div className="space-y-5">
                {slide.exampleText && (
                  <div className="rounded-2xl bg-[#ECFDF5]/80 border border-[#A7F3D0] p-5 sm:p-6 flex items-start gap-3.5">
                    <Lightbulb
                      className="w-6 h-6 text-[#047857] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <p className="text-lg sm:text-2xl font-medium text-[#064E3B] leading-relaxed">
                      {slide.exampleText}
                    </p>
                  </div>
                )}

                {slide.keyIdea && (
                  <p className="text-lg sm:text-xl font-medium text-[#111827] leading-relaxed">
                    {slide.keyIdea}
                  </p>
                )}

                {slide.bullets && slide.bullets.length > 0 && (
                  <ul className="space-y-3">
                    {slide.bullets.map((bullet, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-3 text-base sm:text-xl text-[#1F2937] leading-relaxed"
                      >
                        <span
                          className="mt-2.5 w-2 h-2 rounded-full bg-[#047857] shrink-0"
                          aria-hidden="true"
                        />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Slide Kind: SCHEMA */}
            {slide.kind === 'schema' && (
              <div className="space-y-5">
                {slide.keyIdea && (
                  <p className="text-lg sm:text-xl text-[#374151] leading-relaxed">
                    {slide.keyIdea}
                  </p>
                )}
                {slide.diagram && slide.diagram.nodes.length >= 2 ? (
                  <SlideDiagramBlock diagram={slide.diagram} />
                ) : (
                  slide.bullets &&
                  slide.bullets.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {slide.bullets.map((bullet, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl bg-[#F5F3FF]/65 border border-[#DDD6FE] p-4 text-base sm:text-lg text-[#111827] font-medium"
                        >
                          {bullet}
                        </div>
                      ))}
                    </div>
                  )
                )}
              </div>
            )}

            {/* Slide Kind: RESUME */}
            {slide.kind === 'resume' && (
              <div className="space-y-6">
                {slide.keyIdea && (
                  <p className="text-xl sm:text-2xl font-semibold text-[#92400E] leading-snug">
                    {slide.keyIdea}
                  </p>
                )}

                {slide.bullets && slide.bullets.length > 0 && (
                  <ul className="space-y-3.5">
                    {slide.bullets.map((point, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-3.5 p-4 rounded-xl bg-[#FFFBEB]/80 border border-[#FDE68A] text-lg sm:text-xl text-[#111827] leading-relaxed"
                      >
                        <CheckCircle2
                          className="w-6 h-6 text-[#B45309] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {onOpenTab && !isFullscreen && (
                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenTab('flashcards')}
                      className="min-h-[48px] px-5 py-2.5 text-sm sm:text-base font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-xl transition-colors cursor-pointer"
                    >
                      Réviser les flashcards
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenTab('quiz')}
                      className="min-h-[48px] px-5 py-2.5 text-sm sm:text-base font-medium text-[#111827] bg-white border border-[#D1D5DB] hover:border-[#111827] rounded-xl transition-colors cursor-pointer"
                    >
                      Passer au quiz
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Slide Kind: QUESTIONS */}
            {slide.kind === 'questions' && (
              <div className="space-y-5">
                {slide.questions && slide.questions.length > 0 ? (
                  <div className="space-y-4">
                    {slide.questions.map((item, idx) => {
                      const key = `${slide.id}-q-${idx}`;
                      const isRevealed = !!revealedAnswers[key];
                      const isHintShown = !!shownHints[key];

                      return (
                        <div
                          key={key}
                          className="rounded-2xl border border-[#99F6E4] bg-[#F0FDFA]/55 p-4 sm:p-5 space-y-3"
                        >
                          <div className="flex items-start gap-3">
                            <span className="w-7 h-7 rounded-full bg-[#0F766E] text-white text-sm font-bold inline-flex items-center justify-center shrink-0 tabular-nums">
                              {idx + 1}
                            </span>
                            <p className="text-lg sm:text-xl font-semibold text-[#111827] leading-snug">
                              {item.question}
                            </p>
                          </div>

                          <div className="pl-10 flex flex-wrap items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedAnswers((prev) => ({
                                  ...prev,
                                  [key]: !prev[key],
                                }))
                              }
                              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0F766E] hover:bg-[#115E59] rounded-lg transition-colors cursor-pointer"
                            >
                              {isRevealed ? (
                                <>
                                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                                  Masquer la réponse
                                </>
                              ) : (
                                <>
                                  <Eye className="w-4 h-4" aria-hidden="true" />
                                  Voir la réponse
                                </>
                              )}
                            </button>

                            {item.hint && !isRevealed && (
                              <button
                                type="button"
                                onClick={() =>
                                  setShownHints((prev) => ({
                                    ...prev,
                                    [key]: !prev[key],
                                  }))
                                }
                                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#0F766E] bg-white border border-[#99F6E4] hover:bg-[#CCFBF1]/40 rounded-lg transition-colors cursor-pointer"
                              >
                                <HelpCircle className="w-4 h-4" aria-hidden="true" />
                                {isHintShown ? 'Masquer l’indice' : 'Un indice'}
                              </button>
                            )}
                          </div>

                          {isHintShown && item.hint && !isRevealed && (
                            <p className="pl-10 text-sm sm:text-base text-[#115E59] italic">
                              {item.hint}
                            </p>
                          )}

                          {isRevealed && (
                            <div className="ml-10 p-3.5 rounded-xl bg-white border border-[#99F6E4] text-base sm:text-lg text-[#111827] leading-relaxed">
                              {item.answer}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  slide.bullets && (
                    <ul className="space-y-3">
                      {slide.bullets.map((q, idx) => (
                        <li
                          key={idx}
                          className="text-lg sm:text-xl font-medium text-[#111827]"
                        >
                          {idx + 1}. {q}
                        </li>
                      ))}
                    </ul>
                  )
                )}

                {onOpenTab && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (isFullscreen) {
                          setIsFullscreen(false);
                          if (document.fullscreenElement && document.exitFullscreen) {
                            void document.exitFullscreen().catch(() => {});
                          }
                        }
                        onOpenTab('quiz');
                      }}
                      className="min-h-[48px] inline-flex items-center gap-2 px-5 py-2.5 text-sm sm:text-base font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-xl transition-colors cursor-pointer"
                    >
                      Ouvrir le quiz complet
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Exact course source excerpt anchored at bottom of the slide */}
          {slide.sourceExcerpt && (
            <div className="pt-4 border-t border-[#F1F3F6]">
              <SourceExcerptBlock
                excerpt={slide.sourceExcerpt}
                verified={slide.excerptVerified}
                onJumpToSource={handleJumpFromSource}
                compact
              />
            </div>
          )}
        </div>
      </article>

      {/* Big mobile-friendly navigation bar */}
      <div className="flex items-center justify-between gap-3 shrink-0">
        <button
          type="button"
          onClick={goPrev}
          disabled={safeIndex === 0}
          className="min-h-[52px] flex-1 sm:flex-none sm:min-w-[155px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-semibold text-[#111827] bg-white border border-[#D1D5DB] hover:border-[#111827] rounded-xl transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <ChevronLeft className="w-5 h-5 shrink-0" aria-hidden="true" />
          Précédent
        </button>

        {/* Scrollable slide number dots (desktop/tablet center) */}
        <div
          className="hidden sm:flex items-center gap-1.5 overflow-x-auto max-w-md px-2 py-1"
          aria-label="Aller à une diapositive"
        >
          {slides.map((s, idx) => {
            const active = idx === safeIndex;
            return (
              <button
                key={s.id}
                type="button"
                aria-label={`Diapositive ${idx + 1} : ${s.title}`}
                aria-current={active ? 'step' : undefined}
                onClick={() => goToSlide(idx)}
                className={`h-2.5 rounded-full transition-all shrink-0 cursor-pointer ${
                  active
                    ? 'w-7 bg-[#1D4ED8]'
                    : 'w-2.5 bg-[#CBD5E1] hover:bg-[#94A3B8]'
                }`}
              />
            );
          })}
        </div>

        <button
          type="button"
          onClick={goNext}
          disabled={safeIndex === totalSlides - 1}
          className="min-h-[52px] flex-1 sm:flex-none sm:min-w-[155px] inline-flex items-center justify-center gap-2 px-5 py-3 text-base font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-xl transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Suivant
          <ChevronRight className="w-5 h-5 shrink-0" aria-hidden="true" />
        </button>
      </div>

      {/* Compact mobile jump strip */}
      <div className="flex sm:hidden items-center gap-2 overflow-x-auto pb-1 shrink-0">
        {slides.map((s, idx) => {
          const active = idx === safeIndex;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => goToSlide(idx)}
              aria-current={active ? 'step' : undefined}
              className={`min-w-[38px] min-h-[38px] px-2 rounded-lg text-xs font-semibold tabular-nums shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#1D4ED8] text-white'
                  : 'bg-white border border-[#E5E7EB] text-[#4B5563]'
              }`}
            >
              {idx + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}
