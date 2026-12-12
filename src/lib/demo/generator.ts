import type {
  AthleteProfile,
  CoreSportId,
  DailyMetricRecord,
  ImportQualityReport,
  SessionFeedback,
  WorkoutHrZones,
  WorkoutRecord,
} from '@/types/health';
import { addDaysISO, formatDateISO, round1 } from '@/lib/utils';

// Deterministic Mulberry32 PRNG so Demo Mode is consistent across reloads
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DEFAULT_DEMO_PROFILE: AthleteProfile = {
  id: 'default',
  displayName: 'Demo Athlete',
  age: 28,
  sex: 'male',
  heightCm: 178,
  weightKg: 74,
  trainingLevel: 'intermediate',
  trainingYears: '1y_3y',
  primarySports: ['strength', 'hyrox', 'running', 'basketball'],
  goals: ['hyrox_race', 'general_fitness'],
  primaryGoal: 'hyrox_race',
  secondaryGoal: 'general_fitness',
  weeklyDays: 4,
  sessionDurationMin: 60,
  injuries: [],
  medicalFlags: {},
  equipment: ['杠铃', '哑铃', '滑雪机/划船机', '跑步机/操场', '篮球场'],
  updatedAt: new Date().toISOString(),
};

export interface DemoDataset {
  batchId: string;
  workouts: WorkoutRecord[];
  dailyMetrics: DailyMetricRecord[];
  feedbacks: SessionFeedback[];
  importReport: ImportQualityReport;
}

interface TemplateSession {
  sportId: CoreSportId;
  rawType: string;
  durationMin: number;
  rpe: number;
  zoneRatios: [number, number, number, number, number];
  avgHr: number;
  maxHr: number;
  distanceKm?: number;
  kcalPerMin: number;
}

const WEEKLY_TEMPLATES: Record<number, TemplateSession[]> = {
  // Monday: Strength
  1: [
    {
      sportId: 'strength',
      rawType: 'HKWorkoutActivityTypeTraditionalStrengthTraining',
      durationMin: 62,
      rpe: 6,
      zoneRatios: [0.45, 0.35, 0.15, 0.05, 0],
      avgHr: 124,
      maxHr: 158,
      kcalPerMin: 6.8,
    },
  ],
  // Tuesday: Running or HYROX
  2: [
    {
      sportId: 'running',
      rawType: 'HKWorkoutActivityTypeRunning',
      durationMin: 48,
      rpe: 6,
      zoneRatios: [0.1, 0.38, 0.32, 0.16, 0.04],
      avgHr: 154,
      maxHr: 179,
      distanceKm: 8.6,
      kcalPerMin: 11.4,
    },
    {
      sportId: 'hyrox',
      rawType: 'HKWorkoutActivityTypeMixedCardio',
      durationMin: 65,
      rpe: 8,
      zoneRatios: [0.06, 0.22, 0.34, 0.28, 0.1],
      avgHr: 162,
      maxHr: 186,
      distanceKm: 6.2,
      kcalPerMin: 11.8,
    },
  ],
  // Wednesday: Basketball or Tennis/Badminton
  3: [
    {
      sportId: 'basketball',
      rawType: 'HKWorkoutActivityTypeBasketball',
      durationMin: 78,
      rpe: 7,
      zoneRatios: [0.18, 0.28, 0.28, 0.18, 0.08],
      avgHr: 149,
      maxHr: 184,
      distanceKm: 3.9,
      kcalPerMin: 10.2,
    },
    {
      sportId: 'tennis',
      rawType: 'HKWorkoutActivityTypeTennis',
      durationMin: 68,
      rpe: 6,
      zoneRatios: [0.24, 0.34, 0.24, 0.14, 0.04],
      avgHr: 141,
      maxHr: 174,
      kcalPerMin: 8.8,
    },
    {
      sportId: 'badminton',
      rawType: 'HKWorkoutActivityTypeBadminton',
      durationMin: 64,
      rpe: 7,
      zoneRatios: [0.16, 0.3, 0.3, 0.18, 0.06],
      avgHr: 148,
      maxHr: 180,
      kcalPerMin: 9.4,
    },
  ],
  // Friday: CrossFit or Strength
  5: [
    {
      sportId: 'crossfit',
      rawType: 'HKWorkoutActivityTypeHighIntensityIntervalTraining',
      durationMin: 52,
      rpe: 8,
      zoneRatios: [0.12, 0.24, 0.3, 0.24, 0.1],
      avgHr: 158,
      maxHr: 185,
      kcalPerMin: 11.2,
    },
    {
      sportId: 'strength',
      rawType: 'HKWorkoutActivityTypeFunctionalStrengthTraining',
      durationMin: 58,
      rpe: 7,
      zoneRatios: [0.36, 0.38, 0.18, 0.08, 0],
      avgHr: 130,
      maxHr: 164,
      kcalPerMin: 7.4,
    },
  ],
  // Saturday: Cycling, Football, or Hiking
  6: [
    {
      sportId: 'cycling',
      rawType: 'HKWorkoutActivityTypeCycling',
      durationMin: 75,
      rpe: 5,
      zoneRatios: [0.18, 0.48, 0.24, 0.08, 0.02],
      avgHr: 142,
      maxHr: 171,
      distanceKm: 31.5,
      kcalPerMin: 9.6,
    },
    {
      sportId: 'hiking',
      rawType: 'HKWorkoutActivityTypeHiking',
      durationMin: 115,
      rpe: 5,
      zoneRatios: [0.34, 0.44, 0.18, 0.04, 0],
      avgHr: 132,
      maxHr: 162,
      distanceKm: 9.8,
      kcalPerMin: 7.5,
    },
    {
      sportId: 'football',
      rawType: 'HKWorkoutActivityTypeSoccer',
      durationMin: 74,
      rpe: 7,
      zoneRatios: [0.14, 0.28, 0.3, 0.2, 0.08],
      avgHr: 152,
      maxHr: 185,
      distanceKm: 6.8,
      kcalPerMin: 10.6,
    },
  ],
};

function buildZones(durationMin: number, ratios: [number, number, number, number, number]): WorkoutHrZones {
  const coveredMin = round1(durationMin * 0.94);
  const z1 = round1(coveredMin * ratios[0]);
  const z2 = round1(coveredMin * ratios[1]);
  const z3 = round1(coveredMin * ratios[2]);
  const z4 = round1(coveredMin * ratios[3]);
  const z5 = round1(Math.max(0, coveredMin - z1 - z2 - z3 - z4));
  return {
    z1,
    z2,
    z3,
    z4,
    z5,
    coveredMin,
    bounds: [
      { max: 138, durationMin: z1 },
      { min: 138, max: 151, durationMin: z2 },
      { min: 151, max: 165, durationMin: z3 },
      { min: 165, max: 178, durationMin: z4 },
      { min: 178, max: 192, durationMin: z5 },
    ],
  };
}

export function generateDemoDataset(anchorDateStr?: string): DemoDataset {
  const rand = mulberry32(20261211);
  const today = anchorDateStr ?? formatDateISO(new Date());
  const totalDays = 90;
  const startDate = addDaysISO(today, -(totalDays - 1));
  const batchId = 'demo_v1_90d';

  const workouts: WorkoutRecord[] = [];
  const dailyMetrics: DailyMetricRecord[] = [];
  const feedbacks: SessionFeedback[] = [];

  let prevHardLoad = 0;

  for (let i = 0; i < totalDays; i++) {
    const date = addDaysISO(startDate, i);
    const [y, m, d] = date.split('-').map(Number);
    const dow = new Date(y, m - 1, d).getDay(); // 0=Sun..6=Sat
    const weekIdx = Math.floor(i / 7);
    const isDeloadWeek = weekIdx % 4 === 3;

    // Generate workout for scheduled training days
    const options = WEEKLY_TEMPLATES[dow];
    let todayHrLoad = 0;
    let todayActiveKcal = Math.round(420 + rand() * 140);
    let todayExerciseMin = Math.round(18 + rand() * 16);

    if (options && !(isDeloadWeek && dow === 5) && rand() > 0.08) {
      const tpl = options[(weekIdx + dow) % options.length];
      const durScale = isDeloadWeek ? 0.78 : 0.92 + rand() * 0.18;
      const durationMin = Math.round(tpl.durationMin * durScale);
      const zones = buildZones(durationMin, tpl.zoneRatios);
      const hrLoad = round1(
        zones.z1 * 1 + zones.z2 * 2 + zones.z3 * 3 + zones.z4 * 4 + zones.z5 * 5
      );
      const rpe = Math.max(
        2,
        Math.min(9, Math.round(tpl.rpe + (isDeloadWeek ? -1 : 0) + (rand() - 0.5) * 1.2))
      );
      const srpeLoad = Math.round(durationMin * rpe);
      const kcal = Math.round(durationMin * tpl.kcalPerMin * (0.94 + rand() * 0.12));

      const startHour = dow === 6 ? 9 : 18;
      const startIso = `${date}T${String(startHour).padStart(2, '0')}:30:00+08:00`;
      const endDateObj = new Date(new Date(startIso).getTime() + durationMin * 60000);
      const endIso = endDateObj.toISOString();

      const workout: WorkoutRecord = {
        id: `demo_wk_${date}_${tpl.sportId}`,
        namespace: 'demo',
        batchId,
        date,
        startIso,
        endIso,
        durationMin,
        sportId: tpl.sportId,
        rawActivityType: tpl.rawType,
        sourceName: 'Apple Watch Ultra (Demo)',
        distanceKm: tpl.distanceKm ? round1(tpl.distanceKm * durScale) : undefined,
        activeKcal: kcal,
        avgHr: Math.round(tpl.avgHr + (rand() - 0.5) * 6),
        maxHr: Math.round(tpl.maxHr + (rand() - 0.5) * 5),
        minHr: Math.round(88 + rand() * 16),
        hrZones: zones,
        appleEffortManual: rpe,
        mode: weekIdx === 7 && dow === 2 ? 'assessment' : 'practice',
        hrLoad,
        hrLoadMethod: 'apple_hr_zones',
        hrZoneCoveragePct: 94,
        srpeLoad,
        srpeLoadMethod: 'apple_effort_manual',
        runningDynamics:
          tpl.sportId === 'running'
            ? {
                avgSpeedKmh: round1(10.6 + rand() * 1.1),
                avgPowerW: Math.round(255 + rand() * 25),
                groundContactTimeMs: Math.round(226 + rand() * 14),
                verticalOscillationCm: round1(8.4 + rand() * 0.8),
                strideLengthM: round2Safe(1.16 + rand() * 0.08),
              }
            : undefined,
        cyclingMetrics:
          tpl.sportId === 'cycling'
            ? {
                avgPowerW: Math.round(188 + rand() * 24),
                avgCadenceRpm: Math.round(84 + rand() * 6),
              }
            : undefined,
      };
      workouts.push(workout);
      todayHrLoad = hrLoad;
      todayActiveKcal += kcal;
      todayExerciseMin += durationMin;

      // Add recent 14 days feedback logs for realistic closed-loop display
      if (i >= totalDays - 14) {
        feedbacks.push({
          id: `demo_fb_${date}`,
          namespace: 'demo',
          date,
          createdAt: endIso,
          sportId: tpl.sportId,
          durationMin,
          rpe,
          srpeLoad,
          completionPct: 100,
          mode: workout.mode,
          envDisturbance: false,
          painAreas: [],
          subjectiveEnergy: prevHardLoad > 180 ? 3 : 4,
          subjectiveSleep: 4,
          subjectiveStress: 2,
          subjectiveSoreness: prevHardLoad > 180 ? 3 : 2,
          notes:
            tpl.sportId === 'hyrox'
              ? '推雪橇+1km 间歇节奏稳定，心率第 5 站后略漂移'
              : tpl.sportId === 'basketball'
                ? '全场对抗 4 节，变向制动状态不错'
                : '按目标 RPE 完成，呼吸平稳',
        });
      }
    }

    // Physiological metrics responding realistically to previous day's load
    const fatigueDrag = prevHardLoad > 175 ? -7 : prevHardLoad > 120 ? -3 : 2;
    const hrvSdnnMs = round1(Math.max(36, Math.min(88, 63 + fatigueDrag + (rand() - 0.5) * 14)));
    const rhrBpm = Math.round(Math.max(46, Math.min(64, 53 - fatigueDrag * 0.25 + (rand() - 0.5) * 4)));
    const sleepTotalMin = Math.round(415 + (dow === 0 || dow === 6 ? 35 : 0) + (rand() - 0.5) * 65);
    const sleepDeepMin = Math.round(sleepTotalMin * (0.17 + rand() * 0.05));
    const sleepRemMin = Math.round(sleepTotalMin * (0.21 + rand() * 0.05));
    const sleepCoreMin = Math.max(0, sleepTotalMin - sleepDeepMin - sleepRemMin);
    const sleepAwakeMin = Math.round(14 + rand() * 18);

    dailyMetrics.push({
      id: `demo:${batchId}:${date}`,
      namespace: 'demo',
      batchId,
      date,
      hrvSdnnMs,
      hrvSampleCount: Math.round(4 + rand() * 5),
      rhrBpm,
      vo2Max: i % 5 === 0 ? round1(47.8 + (i / totalDays) * 1.9 + (rand() - 0.5) * 0.4) : undefined,
      sleepTotalMin,
      sleepDeepMin,
      sleepRemMin,
      sleepCoreMin,
      sleepAwakeMin,
      sleepSource: 'Apple Watch Ultra (Demo)',
      steps: Math.round(7800 + (todayExerciseMin > 40 ? 4500 : 1200) + rand() * 2600),
      activeKcal: todayActiveKcal,
      exerciseMin: todayExerciseMin,
      bodyMassKg: i % 4 === 0 ? round1(74.8 - (i / totalDays) * 0.9 + (rand() - 0.5) * 0.3) : undefined,
      respRate: round1(14.2 + (rand() - 0.5) * 1.4),
      spo2Pct: round1(97.8 + (rand() - 0.5) * 1.2),
      subjectiveEnergy: i >= totalDays - 7 ? (fatigueDrag < -4 ? 3 : 4) : undefined,
      subjectiveSleep: i >= totalDays - 7 ? 4 : undefined,
      subjectiveStress: i >= totalDays - 7 ? 2 : undefined,
      subjectiveSoreness: i >= totalDays - 7 ? (fatigueDrag < -4 ? 3 : 2) : undefined,
    });

    prevHardLoad = todayHrLoad;
  }

  const importReport: ImportQualityReport = {
    id: `report_${batchId}`,
    namespace: 'demo',
    batchId,
    importedAt: new Date().toISOString(),
    fileName: 'forma-demo-90d.synthetic',
    parserVersion: 'demo-v1',
    sourceFormat: 'demo',
    dateRange: { start: startDate, end: today },
    totalDays,
    daysWithHrv: totalDays,
    daysWithRhr: totalDays,
    daysWithSleep: totalDays,
    workoutCount: workouts.length,
    workoutsWithZones: workouts.length,
    workoutsWithEffort: workouts.length,
    nestedRecordsSkipped: 0,
    sleepOverlapsMerged: 0,
    sources: { 'Apple Watch Ultra (Demo)': workouts.length },
    completenessPct: 100,
    xmlClosedCleanly: true,
    warnings: ['当前展示的是 90 天脱敏合成演示数据，切换至「我的数据」并拖入你的导出文件即可在本地分析。'],
  };

  return { batchId, workouts, dailyMetrics, feedbacks, importReport };
}

function round2Safe(n: number): number {
  return Math.round(n * 100) / 100;
}
