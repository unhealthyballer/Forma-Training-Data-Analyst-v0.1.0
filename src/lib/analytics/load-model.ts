import type { SessionFeedback, WorkoutRecord } from '@/types/health';
import { addDaysISO, diffDaysISO, formatDateISO, round1, round2 } from '@/lib/utils';

export type LoadSeriesMode = 'hr' | 'srpe';

export interface DailyLoadPoint {
  date: string;
  load: number;
  hasData: boolean;
  ctl: number; // 42-day EWMA (Fitness)
  atl: number; // 7-day EWMA (Fatigue)
  tsb: number; // TrainingPeaks convention: yesterday CTL - yesterday ATL (Form)
  ratio7to28: number | null; // Descriptive 7d/28d load change ratio (NOT an injury guarantee)
  monotony7d: number | null; // Foster Monotony = mean7d / sd7d (null if sd=0 or <3 active days)
  strain7d: number | null; // Foster Strain = sum7d * monotony7d
  workoutCount: number;
}

export interface WeeklyLoadRollup {
  weekStart: string; // Monday YYYY-MM-DD
  totalLoad: number;
  durationMin: number;
  workoutCount: number;
  ratio7to28: number | null;
  monotony: number | null;
  strain: number | null;
}

export interface PmcResult {
  mode: LoadSeriesMode;
  unitLabel: string;
  methodDescription: string;
  points: DailyLoadPoint[];
  weekly: WeeklyLoadRollup[];
  latest: DailyLoadPoint | null;
  coveredWorkoutCount: number;
  totalWorkoutCount: number;
}

/**
 * Strictly computes Apple 5-Zone HR Load (z1*1 + z2*2 + z3*3 + z4*4 + z5*5).
 * Explicitly NOT mislabeled as strict %HRmax Edwards TRIMP because Apple zones use HRR/custom bounds.
 */
export function computeAppleZoneHrLoad(workout: WorkoutRecord): {
  load: number | null;
  method?: 'apple_hr_zones' | 'hr_avg_est';
  coveragePct?: number;
} {
  if (workout.hrZones) {
    const { z1, z2, z3, z4, z5, coveredMin } = workout.hrZones;
    const load = round1(z1 * 1 + z2 * 2 + z3 * 3 + z4 * 4 + z5 * 5);
    const coveragePct =
      workout.durationMin > 0 ? Math.min(100, Math.round((coveredMin / workout.durationMin) * 100)) : 0;
    return { load, method: 'apple_hr_zones', coveragePct };
  }
  if (workout.hrLoad != null && workout.hrLoadMethod) {
    return {
      load: workout.hrLoad,
      method: workout.hrLoadMethod,
      coveragePct: workout.hrZoneCoveragePct,
    };
  }
  if (workout.avgHr && workout.durationMin > 0) {
    const factor = Math.max(1, Math.min(4.5, (workout.avgHr - 90) / 22));
    return { load: round1(workout.durationMin * factor), method: 'hr_avg_est' };
  }
  return { load: null };
}

/**
 * Strictly computes subjective sRPE Load (duration * CR-10 RPE in AU).
 * Priority: user manual sRPE > Apple manual EffortScore > Apple estimated EffortScore.
 */
export function computeSrpeLoad(workout: WorkoutRecord): {
  load: number | null;
  method?: 'srpe_manual' | 'apple_effort_manual' | 'apple_effort_est';
} {
  const dur = workout.userDurationMin ?? workout.durationMin;
  if (dur <= 0) return { load: null };
  if (workout.userSrpe != null) {
    return { load: Math.round(dur * workout.userSrpe), method: 'srpe_manual' };
  }
  if (workout.appleEffortManual != null) {
    return { load: Math.round(dur * workout.appleEffortManual), method: 'apple_effort_manual' };
  }
  if (workout.appleEffortEst != null) {
    return { load: Math.round(dur * workout.appleEffortEst), method: 'apple_effort_est' };
  }
  if (workout.srpeLoad != null && workout.srpeLoadMethod) {
    return { load: workout.srpeLoad, method: workout.srpeLoadMethod };
  }
  return { load: null };
}

function getMondayOfWeek(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  return addDaysISO(dateStr, diff);
}

/**
 * Computes PMC (CTL/ATL/TSB), weekly rollups, descriptive 7d/28d load change ratio,
 * and Foster 7-day Monotony & Strain for ONE explicit load mode ('hr' OR 'srpe').
 * Incompatible load units are NEVER silently blended.
 */
export function computePmcSeries(
  workouts: WorkoutRecord[],
  feedbacks: SessionFeedback[],
  mode: LoadSeriesMode,
  rangeStart?: string,
  rangeEnd?: string
): PmcResult {
  const dailyLoadMap = new Map<string, { load: number; count: number; durationMin: number; hasData: boolean }>();
  let coveredWorkoutCount = 0;

  for (const w of workouts) {
    const val = mode === 'hr' ? computeAppleZoneHrLoad(w).load : computeSrpeLoad(w).load;
    if (val != null && val > 0) {
      coveredWorkoutCount++;
      const prev = dailyLoadMap.get(w.date) ?? { load: 0, count: 0, durationMin: 0, hasData: false };
      prev.load += val;
      prev.count += 1;
      prev.durationMin += w.durationMin;
      prev.hasData = true;
      dailyLoadMap.set(w.date, prev);
    }
  }

  // In sRPE mode, include manual user feedback logs (excluding synthetic demo_fb_ duplicates of demo workouts)
  if (mode === 'srpe') {
    for (const fb of feedbacks) {
      if (fb.srpeLoad > 0 && !fb.id.startsWith('demo_fb_')) {
        const prev = dailyLoadMap.get(fb.date) ?? { load: 0, count: 0, durationMin: 0, hasData: false };
        prev.load += fb.srpeLoad;
        prev.count += 1;
        prev.durationMin += fb.durationMin;
        prev.hasData = true;
        coveredWorkoutCount++;
        dailyLoadMap.set(fb.date, prev);
      }
    }
  }

  const allDates = [...dailyLoadMap.keys()].sort();
  const effectiveStart = rangeStart ?? allDates[0];
  const lastDataDate = allDates[allDates.length - 1];
  const todayIso = formatDateISO(new Date());
  // Advance PMC end date to today when data is recent (<= 180 days old) so rest days decay fatigue accurately
  const autoEnd =
    lastDataDate && lastDataDate < todayIso && diffDaysISO(lastDataDate, todayIso) <= 180
      ? todayIso
      : lastDataDate;
  const effectiveEnd = rangeEnd ?? autoEnd;

  const meta =
    mode === 'hr'
      ? {
          unitLabel: '分',
          methodDescription: '心率训练量（按手表 5 个心率区间时长加权计算，与体感分独立统计）',
        }
      : {
          unitLabel: '分',
          methodDescription: '体感强度分（训练时长 × 费力程度，优先使用你的打卡评分）',
        };

  if (!effectiveStart || !effectiveEnd || effectiveStart > effectiveEnd) {
    return {
      mode,
      ...meta,
      points: [],
      weekly: [],
      latest: null,
      coveredWorkoutCount,
      totalWorkoutCount: workouts.length,
    };
  }

  const totalDays = diffDaysISO(effectiveStart, effectiveEnd) + 1;
  const points: DailyLoadPoint[] = [];
  const loadRing: number[] = [];

  let prevCtl = 0;
  let prevAtl = 0;

  for (let i = 0; i < totalDays; i++) {
    const date = addDaysISO(effectiveStart, i);
    const entry = dailyLoadMap.get(date);
    const load = entry ? round1(entry.load) : 0;
    loadRing.push(load);

    // TrainingPeaks lag convention: today's TSB uses yesterday's CTL - yesterday's ATL
    const tsb = round1(prevCtl - prevAtl);
    const ctl = prevCtl + (load - prevCtl) / 42;
    const atl = prevAtl + (load - prevAtl) / 7;

    // Descriptive 7d / 28d rolling average load ratio (requires >= 28 days of history & non-zero 28d avg)
    let ratio7to28: number | null = null;
    if (loadRing.length >= 28) {
      const slice7 = loadRing.slice(-7);
      const slice28 = loadRing.slice(-28);
      const avg7 = slice7.reduce((a, b) => a + b, 0) / 7;
      const avg28 = slice28.reduce((a, b) => a + b, 0) / 28;
      if (avg28 > 0.5) {
        ratio7to28 = round2(avg7 / avg28);
      }
    }

    // Foster 7-day Monotony (mean / SD) & Strain (sum7 * monotony), guarded against SD === 0
    let monotony7d: number | null = null;
    let strain7d: number | null = null;
    if (loadRing.length >= 7) {
      const slice7 = loadRing.slice(-7);
      const activeCount = slice7.filter((x) => x > 0).length;
      if (activeCount >= 3) {
        const sum7 = slice7.reduce((a, b) => a + b, 0);
        const mean7 = sum7 / 7;
        const variance = slice7.reduce((acc, x) => acc + (x - mean7) ** 2, 0) / 7;
        const sd7 = Math.sqrt(variance);
        if (sd7 > 0.01) {
          monotony7d = round2(mean7 / sd7);
          strain7d = Math.round(sum7 * monotony7d);
        }
      }
    }

    points.push({
      date,
      load,
      hasData: entry?.hasData ?? false,
      ctl: round1(ctl),
      atl: round1(atl),
      tsb,
      ratio7to28,
      monotony7d,
      strain7d,
      workoutCount: entry?.count ?? 0,
    });

    prevCtl = ctl;
    prevAtl = atl;
  }

  // Group into ISO Monday-start weekly rollups
  const weekMap = new Map<string, WeeklyLoadRollup>();
  for (const pt of points) {
    const wk = getMondayOfWeek(pt.date);
    const entry = dailyLoadMap.get(pt.date);
    const existing = weekMap.get(wk) ?? {
      weekStart: wk,
      totalLoad: 0,
      durationMin: 0,
      workoutCount: 0,
      ratio7to28: null,
      monotony: null,
      strain: null,
    };
    existing.totalLoad = round1(existing.totalLoad + pt.load);
    existing.durationMin = round1(existing.durationMin + (entry?.durationMin ?? 0));
    existing.workoutCount += pt.workoutCount;
    existing.ratio7to28 = pt.ratio7to28;
    existing.monotony = pt.monotony7d;
    existing.strain = pt.strain7d;
    weekMap.set(wk, existing);
  }

  const weekly = [...weekMap.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));

  return {
    mode,
    ...meta,
    points,
    weekly,
    latest: points[points.length - 1] ?? null,
    coveredWorkoutCount,
    totalWorkoutCount: workouts.length,
  };
}
