import { useMemo, useState } from 'react';
import { ArrowRight, Calendar, Check, SlidersHorizontal } from 'lucide-react';
import { buildRevisionPlan, formatDayHeadingFR } from '../lib/planner';
import { daysUntilDate, getDefaultExamDate, savePlanConfig } from '../lib/storage';
import {
  SUBJECTS,
  type PlanConfig,
  type PlanSession,
  type StudySheet,
  type StudyTab,
  type Subject,
} from '../types';

interface PlannerViewProps {
  sheets: StudySheet[];
  planConfig: PlanConfig | null;
  onSavePlanConfig: (config: PlanConfig) => void;
  onOpenSheet: (sheetId: string, tab?: StudyTab) => void;
  onCreateForSubject: (subject: Subject) => void;
}

const DAILY_OPTIONS = [30, 45, 60, 90];

const KIND_LABELS: Record<PlanSession['kind'], string> = {
  fiche: 'Fiche',
  flashcards: 'Flashcards',
  quiz: 'Quiz',
  difficile: 'Cartes difficiles',
  bilan: 'Bilan calme',
};

export function PlannerView({
  sheets,
  planConfig,
  onSavePlanConfig,
  onOpenSheet,
  onCreateForSubject,
}: PlannerViewProps) {
  const defaultSubjects = useMemo<Subject[]>(() => {
    const fromSheets = Array.from(new Set(sheets.map((s) => s.subject)));
    return fromSheets.length > 0
      ? fromSheets
      : ['Histoire-Géographie', 'Philosophie', 'Français'];
  }, [sheets]);

  const [examDate, setExamDate] = useState(
    planConfig?.examDate ?? getDefaultExamDate(),
  );
  const [selectedSubjects, setSelectedSubjects] = useState<Subject[]>(
    planConfig?.subjects ?? defaultSubjects,
  );
  const [dailyMinutes, setDailyMinutes] = useState<number>(
    planConfig?.dailyMinutes ?? 45,
  );
  const [editing, setEditing] = useState(!planConfig);
  const [subjectFilter, setSubjectFilter] = useState<Subject | 'all'>('all');
  const [visibleDaysLimit, setVisibleDaysLimit] = useState(14);
  const [formError, setFormError] = useState<string | null>(null);

  const toggleSubject = (sub: Subject) => {
    setSelectedSubjects((prev) =>
      prev.includes(sub) ? prev.filter((item) => item !== sub) : [...prev, sub],
    );
    setFormError(null);
  };

  const handleGeneratePlan = (e: React.FormEvent) => {
    e.preventDefault();
    const remaining = daysUntilDate(examDate);
    if (!examDate || remaining <= 0) {
      setFormError('Choisis une date d’examen future (à partir de demain).');
      return;
    }
    if (selectedSubjects.length === 0) {
      setFormError('Sélectionne au moins une matière à réviser.');
      return;
    }
    const chosenDailyMinutes = Number(dailyMinutes);
    if (!Number.isFinite(chosenDailyMinutes) || chosenDailyMinutes <= 0) {
      setFormError('Choisis une durée quotidienne valide.');
      return;
    }
    const nextConfig: PlanConfig = {
      examDate,
      subjects: [...selectedSubjects],
      dailyMinutes: chosenDailyMinutes,
      completedSessionIds: planConfig?.completedSessionIds ?? [],
      createdAt: new Date().toISOString(),
    };
    savePlanConfig(nextConfig);
    onSavePlanConfig(nextConfig);
    setDailyMinutes(chosenDailyMinutes);
    setEditing(false);
    setSubjectFilter('all');
    setVisibleDaysLimit(14);
    setFormError(null);
  };

  const sessions = useMemo(
    () => (planConfig ? buildRevisionPlan(planConfig, sheets) : []),
    [planConfig, sheets],
  );

  const completedSet = useMemo(
    () => new Set(planConfig?.completedSessionIds ?? []),
    [planConfig],
  );

  const handleToggleSession = (sessionId: string) => {
    if (!planConfig) return;
    const next = completedSet.has(sessionId)
      ? planConfig.completedSessionIds.filter((id) => id !== sessionId)
      : [...planConfig.completedSessionIds, sessionId];
    onSavePlanConfig({
      ...planConfig,
      completedSessionIds: next,
    });
  };

  const handleLaunchSession = (session: PlanSession) => {
    if (session.sheetId) {
      const tab: StudyTab =
        session.kind === 'quiz'
          ? 'quiz'
          : session.kind === 'flashcards' || session.kind === 'difficile'
          ? 'flashcards'
          : 'fiche';
      onOpenSheet(session.sheetId, tab);
    } else {
      onCreateForSubject(session.subject);
    }
  };

  const daysLeft = planConfig ? daysUntilDate(planConfig.examDate) : null;

  // Group sessions by day
  const groupedDays = useMemo(() => {
    const filtered =
      subjectFilter === 'all'
        ? sessions
        : sessions.filter((s) => s.subject === subjectFilter);
    const map = new Map<string, PlanSession[]>();
    for (const s of filtered) {
      const list = map.get(s.date) ?? [];
      list.push(s);
      map.set(s.date, list);
    }
    return Array.from(map.entries());
  }, [sessions, subjectFilter]);

  const completedInPlan = useMemo(
    () => sessions.filter((s) => completedSet.has(s.id)).length,
    [sessions, completedSet],
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 lg:py-14 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#111827] tracking-tight">
            Planning de révisions
          </h1>
          <p className="mt-2 text-sm sm:text-base text-[#4B5563]">
            Indique la date de ton examen et tes matières. Les cartes difficiles sont placées plus souvent automatiquement.
          </p>
        </div>

        {planConfig && !editing && (
          <button
            type="button"
            onClick={() => {
              setExamDate(planConfig.examDate);
              setSelectedSubjects(planConfig.subjects);
              setDailyMinutes(planConfig.dailyMinutes);
              setFormError(null);
              setEditing(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#111827] bg-white border border-[#D1D5DB] hover:border-[#111827] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
            Modifier le planning
          </button>
        )}
      </div>

      {/* Config Form */}
      {editing && (
        <form
          onSubmit={handleGeneratePlan}
          className="bg-white border border-[#E5E7EB] rounded-2xl p-6 sm:p-8 space-y-6 mb-8"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label
                htmlFor="exam-date"
                className="block text-sm font-semibold text-[#111827] mb-2"
              >
                Date de ton examen
              </label>
              <input
                id="exam-date"
                type="date"
                value={examDate}
                onChange={(e) => {
                  setExamDate(e.target.value);
                  setFormError(null);
                }}
                className="w-full px-3.5 py-2.5 text-sm text-[#111827] bg-white border border-[#D1D5DB] rounded-lg focus:border-[#1D4ED8] focus:outline-none tabular-nums"
              />
            </div>

            <div>
              <span className="block text-sm font-semibold text-[#111827] mb-2">
                Temps de révision par jour
              </span>
              <div className="flex items-center gap-1 p-1 bg-[#F1F3F6] rounded-lg">
                {DAILY_OPTIONS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    aria-pressed={Number(dailyMinutes) === mins}
                    onClick={() => setDailyMinutes(mins)}
                    className={`flex-1 py-2 text-sm font-medium rounded-md transition-colors tabular-nums cursor-pointer ${
                      Number(dailyMinutes) === mins
                        ? 'bg-white text-[#111827] shadow-sm'
                        : 'text-[#4B5563] hover:text-[#111827]'
                    }`}
                  >
                    {mins} min
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <span className="block text-sm font-semibold text-[#111827] mb-2.5">
              Tes matières à réviser
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {SUBJECTS.map((sub) => {
                const active = selectedSubjects.includes(sub);
                const sheetCount = sheets.filter((s) => s.subject === sub).length;
                return (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => toggleSubject(sub)}
                    className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#1D4ED8]'
                        : 'bg-white border-[#E5E7EB] text-[#374151] hover:border-[#9CA3AF]'
                    }`}
                  >
                    <div className="text-sm font-medium truncate">{sub}</div>
                    <div className="text-xs opacity-75 mt-0.5 tabular-nums">
                      {sheetCount > 0
                        ? `${sheetCount} fiche${sheetCount > 1 ? 's' : ''}`
                        : 'À ajouter'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {formError && (
            <p className="text-sm text-[#B91C1C] font-medium" role="alert">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              className="px-6 py-3 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer"
            >
              Générer mon planning jour par jour
            </button>
            {planConfig && (
              <button
                type="button"
                onClick={() => {
                  setExamDate(planConfig.examDate);
                  setSelectedSubjects(planConfig.subjects);
                  setDailyMinutes(planConfig.dailyMinutes);
                  setFormError(null);
                  setEditing(false);
                }}
                className="px-4 py-3 text-sm font-medium text-[#4B5563] hover:text-[#111827] cursor-pointer"
              >
                Annuler
              </button>
            )}
          </div>
        </form>
      )}

      {/* Active Schedule */}
      {planConfig && !editing && (
        <div className="space-y-6">
          {/* Countdown & summary strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 bg-white border border-[#E5E7EB] rounded-2xl divide-y sm:divide-y-0 sm:divide-x divide-[#E5E7EB] tabular-nums">
            <div className="p-5">
              <p className="text-xs text-[#6B7280] flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                Compte à rebours
              </p>
              <p className="mt-1 font-display text-3xl font-bold text-[#111827]">
                {daysLeft !== null && daysLeft > 0 ? `J-${daysLeft}` : 'Jour J'}
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#6B7280]">Rythme quotidien</p>
              <p className="mt-1 font-display text-3xl font-bold text-[#111827]">
                {planConfig.dailyMinutes} min
              </p>
            </div>
            <div className="p-5">
              <p className="text-xs text-[#6B7280]">Sessions validées</p>
              <p className="mt-1 font-display text-3xl font-bold text-[#047857]">
                {completedInPlan} / {sessions.length}
              </p>
            </div>
          </div>

          {/* Subject filter tabs */}
          {planConfig.subjects.length > 1 && (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F1F3F6] rounded-lg w-fit">
              <button
                type="button"
                onClick={() => setSubjectFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  subjectFilter === 'all'
                    ? 'bg-white text-[#111827] shadow-sm'
                    : 'text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                Toutes les matières
              </button>
              {planConfig.subjects.map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setSubjectFilter(sub)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    subjectFilter === sub
                      ? 'bg-white text-[#111827] shadow-sm'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  {sub}
                </button>
              ))}
            </div>
          )}

          {/* Day by Day List */}
          {groupedDays.length === 0 ? (
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center text-sm text-[#6B7280]">
              La date d’examen choisie est passée. Modifie ton planning pour repartir sur un nouveau calendrier.
            </div>
          ) : (
            <div className="space-y-4">
              {groupedDays.slice(0, visibleDaysLimit).map(([dateKey, daySessions]) => (
                <section
                  key={dateKey}
                  className="bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden"
                >
                  <h2 className="px-5 py-3 bg-[#F9FAFB] border-b border-[#E5E7EB] text-sm font-semibold text-[#111827]">
                    {formatDayHeadingFR(dateKey)}
                  </h2>
                  <div className="divide-y divide-[#F1F3F6]">
                    {daySessions.map((session) => {
                      const done = completedSet.has(session.id);
                      return (
                        <div
                          key={session.id}
                          className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="flex items-start gap-3.5 min-w-0">
                            <button
                              type="button"
                              aria-label={
                                done
                                  ? `Marquer « ${session.label} » comme non terminée`
                                  : `Marquer « ${session.label} » comme terminée`
                              }
                              onClick={() => handleToggleSession(session.id)}
                              className={`mt-0.5 w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                                done
                                  ? 'bg-[#047857] border-[#047857] text-white'
                                  : 'bg-white border-[#D1D5DB] hover:border-[#1D4ED8]'
                              }`}
                            >
                              {done && <Check className="w-4 h-4" />}
                            </button>

                            <div className="min-w-0">
                              <div className="text-xs text-[#6B7280] flex flex-wrap items-center gap-2 tabular-nums">
                                <span
                                  className={
                                    session.priority === 'high' && !done
                                      ? 'font-semibold text-[#B45309]'
                                      : 'font-medium text-[#1D4ED8]'
                                  }
                                >
                                  {KIND_LABELS[session.kind]}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{session.durationMinutes} min</span>
                                {session.priority === 'high' && !done && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-[#B45309]">Prioritaire</span>
                                  </>
                                )}
                              </div>
                              <p
                                className={`mt-0.5 text-sm sm:text-base font-semibold ${
                                  done
                                    ? 'text-[#9CA3AF] line-through'
                                    : 'text-[#111827]'
                                }`}
                              >
                                {session.label}
                              </p>
                              <p className="mt-0.5 text-xs sm:text-sm text-[#4B5563]">
                                {session.detail}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleLaunchSession(session)}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
                          >
                            {session.sheetId ? 'Lancer la session' : 'Créer la fiche'}
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}

              {groupedDays.length > visibleDaysLimit && (() => {
                const remainingDays = groupedDays.length - visibleDaysLimit;
                const nextBatch = Math.min(14, remainingDays);
                return (
                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      onClick={() => setVisibleDaysLimit((prev) => prev + 14)}
                      className="px-5 py-2.5 text-sm font-medium text-[#111827] bg-white border border-[#D1D5DB] hover:border-[#111827] rounded-lg transition-colors cursor-pointer"
                    >
                      {remainingDays === 1
                        ? 'Afficher le dernier jour (1 restant)'
                        : `Afficher ${nextBatch} jours de plus (${remainingDays} restants)`}
                    </button>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
