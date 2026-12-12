export type DataNamespace = 'demo' | 'personal';

export type CoreSportId =
  | 'strength'
  | 'hyrox'
  | 'crossfit'
  | 'running'
  | 'basketball'
  | 'football'
  | 'cycling'
  | 'tennis'
  | 'badminton'
  | 'hiking';

export type SportId = CoreSportId | 'other';

export type SportClusterId =
  | 'hybrid_strength'
  | 'endurance_outdoor'
  | 'court_invasion'
  | 'net_racket';

export interface SportMeta {
  id: CoreSportId;
  nameZh: string;
  nameEn: string;
  cluster: SportClusterId;
  clusterLabelZh: string;
  color: string;
  primaryMonitor: string;
  energyProfile: string;
}

export const SPORT_CLUSTERS: Record<
  SportClusterId,
  { id: SportClusterId; labelZh: string; labelEn: string; description: string }
> = {
  hybrid_strength: {
    id: 'hybrid_strength',
    labelZh: '力量与综合体能',
    labelEn: 'Hybrid & Strength',
    description: '力量塑造、爆发力与复合体能',
  },
  endurance_outdoor: {
    id: 'endurance_outdoor',
    labelZh: '耐力与户外',
    labelEn: 'Endurance & Outdoor',
    description: '有氧耐力、配速与长距离耐受',
  },
  court_invasion: {
    id: 'court_invasion',
    labelZh: '球类对抗',
    labelEn: 'Court & Field',
    description: '急停变向、弹跳与多回合体能',
  },
  net_racket: {
    id: 'net_racket',
    labelZh: '隔网球类',
    labelEn: 'Racket Sports',
    description: '步法启动、核心旋转与连续对抗',
  },
};

export const SPORT_CATALOG: SportMeta[] = [
  {
    id: 'strength',
    nameZh: '健身',
    nameEn: 'Strength',
    cluster: 'hybrid_strength',
    clusterLabelZh: '力量与综合体能',
    color: '#8B5CF6',
    primaryMonitor: '组数与体感强度',
    energyProfile: '力量与肌耐力',
  },
  {
    id: 'hyrox',
    nameZh: 'HYROX',
    nameEn: 'HYROX',
    cluster: 'hybrid_strength',
    clusterLabelZh: '力量与综合体能',
    color: '#F59E0B',
    primaryMonitor: '心率与跑站转换',
    energyProfile: '有氧耐力 + 力量耐力',
  },
  {
    id: 'crossfit',
    nameZh: 'CrossFit',
    nameEn: 'CrossFit',
    cluster: 'hybrid_strength',
    clusterLabelZh: '力量与综合体能',
    color: '#EC4899',
    primaryMonitor: '体感强度与动作质量',
    energyProfile: '综合体能',
  },
  {
    id: 'running',
    nameZh: '跑步',
    nameEn: 'Running',
    cluster: 'endurance_outdoor',
    clusterLabelZh: '耐力与户外',
    color: '#3B82F6',
    primaryMonitor: '配速与心率区间',
    energyProfile: '有氧基础与节奏',
  },
  {
    id: 'cycling',
    nameZh: '骑行',
    nameEn: 'Cycling',
    cluster: 'endurance_outdoor',
    clusterLabelZh: '耐力与户外',
    color: '#06B6D4',
    primaryMonitor: '心率与踏频/功率',
    energyProfile: '长时有氧与爬坡',
  },
  {
    id: 'hiking',
    nameZh: '徒步',
    nameEn: 'Hiking',
    cluster: 'endurance_outdoor',
    clusterLabelZh: '耐力与户外',
    color: '#10B981',
    primaryMonitor: '时长、爬升与下坡护膝',
    energyProfile: '长时耐力与下肢稳定',
  },
  {
    id: 'basketball',
    nameZh: '篮球',
    nameEn: 'Basketball',
    cluster: 'court_invasion',
    clusterLabelZh: '球类对抗',
    color: '#F97316',
    primaryMonitor: '体感强度与急停起跳',
    energyProfile: '高强度间歇与变向',
  },
  {
    id: 'football',
    nameZh: '足球',
    nameEn: 'Football',
    cluster: 'court_invasion',
    clusterLabelZh: '球类对抗',
    color: '#22C55E',
    primaryMonitor: '体感强度与反复冲刺',
    energyProfile: '间歇耐力与冲刺',
  },
  {
    id: 'tennis',
    nameZh: '网球',
    nameEn: 'Tennis',
    cluster: 'net_racket',
    clusterLabelZh: '隔网球类',
    color: '#EAB308',
    primaryMonitor: '体感强度与侧向移动',
    energyProfile: '短回合爆发与核心旋转',
  },
  {
    id: 'badminton',
    nameZh: '羽毛球',
    nameEn: 'Badminton',
    cluster: 'net_racket',
    clusterLabelZh: '隔网球类',
    color: '#14B8A6',
    primaryMonitor: '体感强度与弓步制动',
    energyProfile: '高频变向与快速恢复',
  },
];

export const SPORT_MAP: Record<SportId, { nameZh: string; nameEn: string; color: string }> = {
  ...Object.fromEntries(
    SPORT_CATALOG.map((s) => [s.id, { nameZh: s.nameZh, nameEn: s.nameEn, color: s.color }])
  ),
  other: { nameZh: '其他运动', nameEn: 'Other', color: '#64748B' },
} as Record<SportId, { nameZh: string; nameEn: string; color: string }>;

export type LoadMethod =
  | 'apple_hr_zones'
  | 'hr_avg_est'
  | 'srpe_manual'
  | 'apple_effort_manual'
  | 'apple_effort_est';

export interface HrZoneBounds {
  min?: number;
  max?: number;
  durationMin: number;
}

export interface WorkoutHrZones {
  z1: number;
  z2: number;
  z3: number;
  z4: number;
  z5: number;
  coveredMin: number;
  bounds: HrZoneBounds[];
}

export interface RunningDynamics {
  avgSpeedKmh?: number;
  avgPowerW?: number;
  groundContactTimeMs?: number;
  verticalOscillationCm?: number;
  strideLengthM?: number;
}

export interface CyclingMetrics {
  avgPowerW?: number;
  avgCadenceRpm?: number;
}

export interface WorkoutRecord {
  id: string;
  namespace: DataNamespace;
  batchId: string;
  date: string; // YYYY-MM-DD local date
  startIso: string;
  endIso: string;
  durationMin: number;
  sportId: SportId;
  rawActivityType: string;
  sourceName: string;
  distanceKm?: number;
  activeKcal?: number;
  avgHr?: number;
  maxHr?: number;
  minHr?: number;
  hrZones?: WorkoutHrZones;
  appleEffortManual?: number;
  appleEffortEst?: number;
  userSrpe?: number;
  userDurationMin?: number;
  mode: 'practice' | 'assessment';
  envDisturbance?: boolean;
  painAreas?: string[];
  completionPct?: number;
  notes?: string;
  hrLoad?: number;
  hrLoadMethod?: 'apple_hr_zones' | 'hr_avg_est';
  hrZoneCoveragePct?: number;
  srpeLoad?: number;
  srpeLoadMethod?: 'srpe_manual' | 'apple_effort_manual' | 'apple_effort_est';
  runningDynamics?: RunningDynamics;
  cyclingMetrics?: CyclingMetrics;
}

export interface DailyMetricRecord {
  id: string; // `${namespace}:${batchId}:${date}`
  namespace: DataNamespace;
  batchId: string;
  date: string; // YYYY-MM-DD
  hrvSdnnMs?: number;
  hrvSampleCount?: number;
  rhrBpm?: number;
  vo2Max?: number;
  sleepTotalMin?: number;
  sleepDeepMin?: number;
  sleepRemMin?: number;
  sleepCoreMin?: number;
  sleepAwakeMin?: number;
  sleepSource?: string;
  steps?: number;
  activeKcal?: number;
  exerciseMin?: number;
  bodyMassKg?: number;
  respRate?: number;
  spo2Pct?: number;
  subjectiveEnergy?: number; // 1-5
  subjectiveSleep?: number; // 1-5
  subjectiveStress?: number; // 1-5
  subjectiveSoreness?: number; // 1-5
}

export interface SessionFeedback {
  id: string;
  namespace: DataNamespace;
  date: string;
  createdAt: string;
  sportId: CoreSportId;
  durationMin: number;
  rpe: number; // 0-10 CR-10
  srpeLoad: number; // durationMin * rpe
  completionPct: number;
  mode: 'practice' | 'assessment';
  envDisturbance: boolean;
  painAreas: string[];
  subjectiveEnergy?: number;
  subjectiveSleep?: number;
  subjectiveStress?: number;
  subjectiveSoreness?: number;
  notes?: string;
}

export interface ImportQualityReport {
  id: string;
  namespace: DataNamespace;
  batchId: string;
  importedAt: string;
  fileName: string;
  parserVersion: string;
  sourceFormat: 'apple_health_zip' | 'apple_health_xml' | 'fit' | 'gpx' | 'tcx' | 'csv' | 'json' | 'demo';
  dateRange: { start: string; end: string };
  totalDays: number;
  daysWithHrv: number;
  daysWithRhr: number;
  daysWithSleep: number;
  workoutCount: number;
  workoutsWithZones: number;
  workoutsWithEffort: number;
  nestedRecordsSkipped: number;
  sleepOverlapsMerged: number;
  sources: Record<string, number>;
  completenessPct: number;
  xmlClosedCleanly: boolean;
  warnings: string[];
}

export type TrainingLevel = 'beginner' | 'intermediate' | 'advanced';
export type TrainingYears = 'lt_6m' | '6m_1y' | '1y_3y' | '3y_plus';
export type TrainingGoal =
  | 'general_fitness'
  | 'fat_loss'
  | 'hypertrophy'
  | 'max_strength'
  | 'endurance_performance'
  | 'hyrox_race'
  | 'court_agility';

export interface MedicalFlags {
  hypertension?: boolean;
  betaBlocker?: boolean;
  diabetes?: boolean;
  cardiovascular?: boolean;
  osteoarthritis?: boolean;
  acuteIllness?: boolean;
}

export interface AthleteProfile {
  id: string; // 'default'
  displayName: string;
  age: number;
  sex: 'male' | 'female' | 'other';
  heightCm: number;
  weightKg: number;
  trainingLevel: TrainingLevel;
  trainingYears?: TrainingYears;
  primarySports: CoreSportId[];
  goals?: TrainingGoal[];
  primaryGoal: TrainingGoal;
  secondaryGoal?: TrainingGoal;
  weeklyDays: number;
  sessionDurationMin: number;
  restingHrOverride?: number;
  maxHrOverride?: number;
  injuries: string[];
  medicalFlags: MedicalFlags;
  equipment: string[];
  updatedAt: string;
}

export interface AiSettings {
  provider: 'none' | 'openai' | 'gemini' | 'claude' | 'deepseek' | 'qwen' | 'ollama' | 'custom';
  baseUrl: string;
  apiKey: string;
  model: string;
  customHeadersJson: string;
}

import type { TrainingPlanVersion } from '@/types/plan';

export interface PersonalBackupPayload {
  schemaVersion: 1;
  app: 'forma-training';
  exportedAt: string;
  notice: 'API keys and AI secrets are strictly excluded from health backups.';
  profile: AthleteProfile | null;
  workouts: WorkoutRecord[];
  dailyMetrics: DailyMetricRecord[];
  feedbacks: SessionFeedback[];
  importReport: ImportQualityReport | null;
  trainingPlans?: TrainingPlanVersion[];
  activePlanId?: string | null;
}
