import type {
  CourseDraft,
  PendingGenerationJob,
  PlanConfig,
  StudySheet,
} from '../types';

const SHEETS_KEY = 'revibac_sheets_v1';
const PLAN_KEY = 'revibac_plan_config_v1';
const DRAFT_KEY = 'tekkibac_draft_v1';
const PENDING_JOBS_KEY = 'tekkibac_pending_jobs_v1';
const READY_SHEET_IDS_KEY = 'tekkibac_ready_sheet_ids_v1';

export function loadSheets(): StudySheet[] {
  try {
    const raw = window.localStorage.getItem(SHEETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StudySheet[]) : [];
  } catch {
    return [];
  }
}

export function saveSheets(sheets: StudySheet[]): void {
  try {
    window.localStorage.setItem(SHEETS_KEY, JSON.stringify(sheets));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadPlanConfig(): PlanConfig | null {
  try {
    const raw = window.localStorage.getItem(PLAN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PlanConfig;
    const parsedMinutes = Number(parsed?.dailyMinutes);
    if (
      !parsed ||
      typeof parsed.examDate !== 'string' ||
      !Array.isArray(parsed.subjects) ||
      !Number.isFinite(parsedMinutes) ||
      parsedMinutes <= 0
    ) {
      return null;
    }
    return {
      ...parsed,
      dailyMinutes: parsedMinutes,
      completedSessionIds: Array.isArray(parsed.completedSessionIds)
        ? parsed.completedSessionIds
        : [],
    };
  } catch {
    return null;
  }
}

export function savePlanConfig(config: PlanConfig | null): void {
  try {
    if (!config) {
      window.localStorage.removeItem(PLAN_KEY);
      return;
    }
    window.localStorage.setItem(PLAN_KEY, JSON.stringify(config));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadDraft(): CourseDraft | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CourseDraft>;
    if (
      !parsed ||
      typeof parsed.courseText !== 'string' ||
      typeof parsed.subject !== 'string' ||
      typeof parsed.grade !== 'string'
    ) {
      return null;
    }
    return {
      courseText: parsed.courseText,
      subject: parsed.subject as CourseDraft['subject'],
      grade: parsed.grade as CourseDraft['grade'],
      customTitle: typeof parsed.customTitle === 'string' ? parsed.customTitle : '',
      updatedAt:
        typeof parsed.updatedAt === 'string'
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveDraft(draft: CourseDraft): void {
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function clearDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadPendingJobs(): PendingGenerationJob[] {
  try {
    const raw = window.localStorage.getItem(PENDING_JOBS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PendingGenerationJob =>
        !!item &&
        typeof item === 'object' &&
        typeof item.jobId === 'string' &&
        typeof item.courseText === 'string' &&
        typeof item.status === 'string',
    );
  } catch {
    return [];
  }
}

export function savePendingJobs(jobs: PendingGenerationJob[]): void {
  try {
    window.localStorage.setItem(PENDING_JOBS_KEY, JSON.stringify(jobs));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function loadReadySheetIds(): string[] {
  try {
    const raw = window.localStorage.getItem(READY_SHEET_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string' && id.length > 0);
  } catch {
    return [];
  }
}

export function saveReadySheetIds(ids: string[]): void {
  try {
    window.localStorage.setItem(READY_SHEET_IDS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function getDefaultExamDate(): string {
  const target = new Date();
  target.setDate(target.getDate() + 28);
  return toISODateKey(target);
}

export function toISODateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODateKey(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function daysUntilDate(dateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = parseISODateKey(dateStr);
  target.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
}
