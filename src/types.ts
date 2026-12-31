export type Subject =
  | 'Histoire-Géographie'
  | 'Français'
  | 'Philosophie'
  | 'Mathématiques'
  | 'Physique-Chimie'
  | 'SVT'
  | 'SES'
  | 'Langues';

export const SUBJECTS: Subject[] = [
  'Histoire-Géographie',
  'Français',
  'Philosophie',
  'Mathématiques',
  'Physique-Chimie',
  'SVT',
  'SES',
  'Langues',
];

export type GradeLevel = 'Seconde' | 'Première' | 'Terminale';

export const GRADE_LEVELS: GradeLevel[] = ['Seconde', 'Première', 'Terminale'];

export type AppView =
  | 'landing'
  | 'generator'
  | 'library'
  | 'study'
  | 'planner'
  | 'dashboard';

export type StudyTab =
  | 'fiche'
  | 'presentation'
  | 'mindmap'
  | 'flashcards'
  | 'quiz'
  | 'source';

export type CardRating = 'je_sais' | 'a_revoir' | 'je_ne_sais_pas';

export type CardMasteryStatus = 'new' | 'learning' | 'review' | 'mastered';

export type QuizQuestionType =
  | 'qcm'
  | 'vrai_faux'
  | 'ouverte'
  | 'trous'
  | 'explique';

export type QuizDifficulty = 'facile' | 'moyen' | 'difficile';

export interface FicheSection {
  heading: string;
  keyPoints: string[];
}

export interface DefinitionItem {
  term: string;
  definition: string;
  sourceExcerpt: string;
  excerptVerified: boolean;
}

export interface DateFormulaItem {
  label: string;
  value: string;
  kind: 'date' | 'formule' | 'repere';
  sourceExcerpt: string;
  excerptVerified: boolean;
}

export interface Flashcard {
  id: string;
  question: string;
  answer: string;
  notion?: string;
  example?: string;
  trap?: string;
  favorite?: boolean;
  sourceExcerpt: string;
  excerptVerified: boolean;
  // Spaced repetition state
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  lapses: number;
  lastRating?: CardRating;
  lastReviewedAt?: string;
  nextReviewAt: string; // ISO date string
  status: CardMasteryStatus;
}

export interface QuizQuestion {
  id: string;
  type?: QuizQuestionType;
  notion?: string;
  difficulty?: QuizDifficulty;
  question: string;
  options: string[];
  correctIndex: number;
  expectedAnswer?: string;
  acceptedAnswers?: string[];
  keyIdeas?: string[];
  explanation: string;
  sourceExcerpt: string;
  excerptVerified: boolean;
}

export interface QuizAttempt {
  date: string;
  score: number;
  total: number;
  mode?: 'entrainement' | 'examen' | 'notion';
  scoreOutOf20?: number;
  notion?: string;
  durationSeconds?: number;
}

export interface NotionMastery {
  correct: number;
  total: number;
  score: number; // 0 to 100
  updatedAt: string;
}

export interface MindMapSubNode {
  id: string;
  label: string;
  detail?: string;
  example?: string;
  sourceExcerpt?: string;
  excerptVerified?: boolean;
}

export interface MindMapBranch {
  id: string;
  label: string;
  colorIndex: number;
  definition: string;
  example?: string;
  sourceExcerpt: string;
  excerptVerified: boolean;
  children: MindMapSubNode[];
}

export interface MindMapData {
  centralTopic: string;
  branches: MindMapBranch[];
}

export type SlideKind =
  | 'titre'
  | 'plan'
  | 'idee'
  | 'exemple'
  | 'schema'
  | 'resume'
  | 'questions';

export type SlideDiagramType =
  | 'etapes'
  | 'comparaison'
  | 'cycles'
  | 'bloc_central';

export interface SlideDiagramNode {
  label: string;
  detail?: string;
}

export interface SlideDiagram {
  type: SlideDiagramType;
  caption?: string;
  nodes: SlideDiagramNode[];
}

export interface SlidePracticeQuestion {
  question: string;
  hint?: string;
  answer: string;
}

export interface PresentationSlide {
  id: string;
  kind: SlideKind;
  title: string;
  subtitle?: string;
  kicker?: string;
  keyIdea?: string;
  bullets?: string[];
  exampleText?: string;
  diagram?: SlideDiagram;
  questions?: SlidePracticeQuestion[];
  sourceExcerpt?: string;
  excerptVerified?: boolean;
}

export interface PresentationData {
  deckTitle: string;
  subjectLabel?: string;
  slides: PresentationSlide[];
}

export interface StudySheet {
  id: string;
  title: string;
  subject: Subject;
  grade: GradeLevel;
  courseText: string;
  summary: string;
  sections: FicheSection[];
  definitions: DefinitionItem[];
  datesAndFormulas: DateFormulaItem[];
  flashcards: Flashcard[];
  quiz: QuizQuestion[];
  quizHistory: QuizAttempt[];
  mindMap?: MindMapData;
  presentation?: PresentationData;
  notionMastery?: Record<string, NotionMastery>;
  createdAt: string;
  updatedAt: string;
}

export type SessionKind = 'fiche' | 'flashcards' | 'quiz' | 'difficile' | 'bilan';

export interface PlanSession {
  id: string;
  date: string; // YYYY-MM-DD
  subject: Subject;
  kind: SessionKind;
  durationMinutes: number;
  label: string;
  detail: string;
  sheetId?: string;
  priority: 'normal' | 'high';
}

export interface PlanConfig {
  examDate: string; // YYYY-MM-DD
  subjects: Subject[];
  dailyMinutes: number;
  completedSessionIds: string[];
  createdAt: string;
}

export interface GeneratedFlashcardPayload {
  question: string;
  answer: string;
  notion?: string;
  example?: string;
  trap?: string;
  sourceExcerpt: string;
  excerptVerified: boolean;
}

export interface GeneratedQuizQuestionPayload {
  type?: QuizQuestionType;
  notion?: string;
  difficulty?: QuizDifficulty;
  question: string;
  options: string[];
  correctIndex: number;
  expectedAnswer?: string;
  acceptedAnswers?: string[];
  keyIdeas?: string[];
  explanation: string;
  sourceExcerpt: string;
  excerptVerified: boolean;
}

export interface GeneratedStudyPackResponse {
  title: string;
  summary: string;
  sections: FicheSection[];
  definitions: DefinitionItem[];
  datesAndFormulas: DateFormulaItem[];
  mindMap?: MindMapData;
  presentation?: PresentationData;
  flashcards: GeneratedFlashcardPayload[];
  quiz: GeneratedQuizQuestionPayload[];
}

export type GenerationJobStepStatus = 'pending' | 'running' | 'done' | 'error';

export type GenerationJobStatus = 'queued' | 'running' | 'done' | 'error';

export interface GenerationJobSteps {
  preparing: GenerationJobStepStatus;
  fiche: GenerationJobStepStatus;
  presentation?: GenerationJobStepStatus;
  mindmap?: GenerationJobStepStatus;
  flashcards: GenerationJobStepStatus;
  quiz: GenerationJobStepStatus;
}

export interface CourseDraft {
  courseText: string;
  subject: Subject;
  grade: GradeLevel;
  customTitle: string;
  updatedAt: string;
}

export interface PendingGenerationJob {
  jobId: string;
  title: string;
  subject: Subject;
  grade: GradeLevel;
  courseText: string;
  customTitle?: string;
  createdAt: string;
  status: GenerationJobStatus;
  progress: number;
  stepLabel: string;
  steps: GenerationJobSteps;
  error?: string;
  isLimitReached?: boolean;
}
