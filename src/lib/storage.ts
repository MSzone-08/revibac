import type { PlanConfig, StudySheet } from '../types';

const SHEETS_KEY = 'revibac_sheets_v1';
const PLAN_KEY = 'revibac_plan_config_v1';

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
