import type { CoreSportId, DataNamespace, TrainingGoal, TrainingLevel } from '@/types/health';

export type ExercisePhase = 'warmup' | 'main' | 'cooldown';

export type SessionRole = 'foundation' | 'volume' | 'quality' | 'power' | 'recovery';

export const SESSION_ROLE_LABELS: Record<SessionRole, string> = {
  foundation: '动作基础',
  volume: '容量积累',
  quality: '强度提升',
  power: '速度与爆发',
  recovery: '轻松恢复',
};

export type InjuryTag =
  | 'knee'
  | 'ankle'
  | 'lower_back'
  | 'hamstring'
  | 'shoulder'
  | 'wrist_elbow';

export interface ExerciseItem {
  id: string;
  sportId: CoreSportId;
  nameZh: string;
  phase: ExercisePhase;
  category: 'mobility' | 'strength' | 'power' | 'conditioning' | 'skill' | 'recovery';
  minLevel: TrainingLevel;
  equipment: string[];
  highImpactLower: boolean;
  valsalvaRisk: boolean;
  contraindicatedInjuries: InjuryTag[];
  lowImpactAltName?: string;
  unilateral: boolean;
  defaultSets: number;
  workSecPerSet: number;
  restSecBetweenSets: number;
  repGuide: string;
  effortRange: string;
  cue: string;
}

export interface PlanDrill {
  exerciseId?: string;
  nameZh: string;
  phase: ExercisePhase;
  sets: number;
  repGuide: string;
  workSecPerSet: number;
  restSecBetweenSets: number;
  unilateral: boolean;
  effortGuide: string;
  cue: string;
  estimatedMin: number;
  highImpactLower?: boolean;
  valsalvaRisk?: boolean;
  contraindicatedInjuries?: InjuryTag[];
  substitutedFrom?: string;
}

export interface PlanSession {
  dayIndex: number; // 1 (Mon) .. 7 (Sun)
  dayLabel: string;
  sportId: CoreSportId;
  role: SessionRole;
  roleLabel: string;
  title: string;
  targetMin: number;
  estimatedMin: number;
  effortTarget: string;
  drills: PlanDrill[];
  notes?: string;
}

export interface MesocycleWeek {
  weekNumber: number;
  phaseLabel: string;
  volumeChangePct: number;
  focusSummary: string;
}

export interface PlanValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  dayIndex?: number;
}

export interface TrainingPlanVersion {
  id: string;
  namespace: DataNamespace;
  createdAt: string;
  source: 'deterministic' | 'imported' | 'ai_adjusted';
  title: string;
  cycleWeeks: 4 | 8 | 12;
  selectedSports: CoreSportId[];
  goals: TrainingGoal[];
  weeklyTargetMin: number;
  readinessContext?: string;
  adjustmentsApplied: string[];
  mesocycle: MesocycleWeek[];
  sessions: PlanSession[];
  validationIssues: PlanValidationIssue[];
  notes?: string;
}

export const DAY_LABELS: Record<number, string> = {
  1: '周一',
  2: '周二',
  3: '周三',
  4: '周四',
  5: '周五',
  6: '周六',
  7: '周日',
};
