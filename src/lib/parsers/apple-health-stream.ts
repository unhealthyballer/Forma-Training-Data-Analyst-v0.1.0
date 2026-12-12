import type {
  DailyMetricRecord,
  HrZoneBounds,
  ImportQualityReport,
  SportId,
  WorkoutHrZones,
  WorkoutRecord,
} from '@/types/health';
import { addDaysISO, diffDaysISO, round1 } from '@/lib/utils';

export const APPLE_HEALTH_PARSER_VERSION = 'forma-ah-stream-v1.0';

const ATTR_RE = /([\w:]+)="([^"]*)"/g;

function parseAttrs(line: string): Record<string, string> {
  const out: Record<string, string> = {};
  ATTR_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ATTR_RE.exec(line)) !== null) {
    out[m[1]] = m[2];
  }
  return out;
}

function mapAppleActivityToSport(raw: string): SportId {
  switch (raw) {
    case 'HKWorkoutActivityTypeTraditionalStrengthTraining':
    case 'HKWorkoutActivityTypeFunctionalStrengthTraining':
    case 'HKWorkoutActivityTypeCoreTraining':
      return 'strength';
    case 'HKWorkoutActivityTypeRunning':
      return 'running';
    case 'HKWorkoutActivityTypeBasketball':
      return 'basketball';
    case 'HKWorkoutActivityTypeSoccer':
      return 'football';
    case 'HKWorkoutActivityTypeCycling':
      return 'cycling';
    case 'HKWorkoutActivityTypeTennis':
    case 'HKWorkoutActivityTypeTableTennis':
      return 'tennis';
    case 'HKWorkoutActivityTypeBadminton':
      return 'badminton';
    case 'HKWorkoutActivityTypeHiking':
      return 'hiking';
    case 'HKWorkoutActivityTypeHighIntensityIntervalTraining':
    case 'HKWorkoutActivityTypeCrossTraining':
      return 'crossfit';
    case 'HKWorkoutActivityTypeMixedCardio':
      return 'hyrox';
    default:
      return 'other';
  }
}

function parseAppleDateToMs(raw: string): number {
  // Format: "2025-03-05 18:35:48 +0800"
  if (!raw || raw.length < 19) return NaN;
  const iso =
    raw.slice(0, 10) +
    'T' +
    raw.slice(11, 19) +
    (raw.length >= 25 ? raw.slice(20, 23) + ':' + raw.slice(23, 25) : 'Z');
  return Date.parse(iso);
}

function appleDateToIso(raw: string): string {
  if (!raw || raw.length < 19) return raw;
  return (
    raw.slice(0, 10) +
    'T' +
    raw.slice(11, 19) +
    (raw.length >= 25 ? raw.slice(20, 23) + ':' + raw.slice(23, 25) : 'Z')
  );
}

interface Interval {
  start: number;
  end: number;
}

function mergeIntervals(intervals: Interval[]): { merged: Interval[]; overlapCount: number } {
  if (intervals.length <= 1) return { merged: intervals.slice(), overlapCount: 0 };
  const sorted = intervals
    .filter((iv) => Number.isFinite(iv.start) && Number.isFinite(iv.end) && iv.end > iv.start)
    .sort((a, b) => a.start - b.start);
  if (sorted.length === 0) return { merged: [], overlapCount: 0 };

  const merged: Interval[] = [{ ...sorted[0] }];
  let overlapCount = 0;
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    const last = merged[merged.length - 1];
    if (cur.start < last.end) {
      overlapCount++;
      if (cur.end > last.end) last.end = cur.end;
    } else {
      merged.push({ ...cur });
    }
  }
  return { merged, overlapCount };
}

function totalMinutes(intervals: Interval[]): number {
  let ms = 0;
  for (const iv of intervals) {
    ms += Math.max(0, iv.end - iv.start);
  }
  return ms / 60000;
}

interface SleepNightBucket {
  deep: Interval[];
  rem: Interval[];
  core: Interval[];
  unspecified: Interval[];
  awake: Interval[];
  inBed: Interval[];
  watchSource?: string;
  fallbackSource?: string;
}

interface DailyAccumulator {
  hrvValues: number[];
  rhrValues: number[];
  vo2Values: number[];
  bodyMassValues: number[];
  respRateValues: number[];
  spo2Values: number[];
  activeKcal?: number;
  exerciseMin?: number;
}

interface ActiveWorkoutBuilder {
  id: string;
  date: string;
  startIso: string;
  endIso: string;
  startRaw: string;
  endRaw: string;
  durationMin: number;
  sportId: SportId;
  rawActivityType: string;
  sourceName: string;
  distanceKm?: number;
  activeKcal?: number;
  avgHr?: number;
  maxHr?: number;
  minHr?: number;
  inHrZoneGroup: boolean;
  zoneBounds: HrZoneBounds[];
  appleEffortManual?: number;
  appleEffortEst?: number;
  runningSpeed?: number;
  runningPower?: number;
  groundContactTimeMs?: number;
  verticalOscillationCm?: number;
  strideLengthM?: number;
  cyclingPower?: number;
  cyclingCadence?: number;
}

export interface AppleHealthParseOutput {
  workouts: WorkoutRecord[];
  dailyMetrics: DailyMetricRecord[];
  report: ImportQualityReport;
}

export class AppleHealthStreamParser {
  private remainder = '';
  private linesScanned = 0;
  private inWorkout = false;
  private inCorrelation = false;
  private currentWorkout: ActiveWorkoutBuilder | null = null;
  private xmlClosedCleanly = false;
  private nestedRecordsSkipped = 0;

  private readonly workouts: WorkoutRecord[] = [];
  private readonly dailyMap = new Map<string, DailyAccumulator>();
  private readonly sleepNights = new Map<string, SleepNightBucket>();
  private readonly topLevelManualEffort = new Map<string, number>();
  private readonly topLevelEstEffort = new Map<string, number>();
  private readonly sources = new Map<string, number>();

  private workoutIdx = 0;

  getStats() {
    return {
      linesScanned: this.linesScanned,
      workoutsFound: this.workouts.length,
    };
  }

  pushChunk(chunk: string): void {
    const combined = this.remainder + chunk;
    let start = 0;
    let nlIdx = combined.indexOf('\n', start);
    while (nlIdx !== -1) {
      const line = combined.slice(start, nlIdx);
      this.processLine(line);
      start = nlIdx + 1;
      nlIdx = combined.indexOf('\n', start);
    }
    this.remainder = combined.slice(start);
  }

  private getOrCreateDaily(date: string): DailyAccumulator {
    let acc = this.dailyMap.get(date);
    if (!acc) {
      acc = {
        hrvValues: [],
        rhrValues: [],
        vo2Values: [],
        bodyMassValues: [],
        respRateValues: [],
        spo2Values: [],
      };
      this.dailyMap.set(date, acc);
    }
    return acc;
  }

  private getOrCreateSleepNight(nightDate: string): SleepNightBucket {
    let b = this.sleepNights.get(nightDate);
    if (!b) {
      b = {
        deep: [],
        rem: [],
        core: [],
        unspecified: [],
        awake: [],
        inBed: [],
      };
      this.sleepNights.set(nightDate, b);
    }
    return b;
  }

  private processLine(rawLine: string): void {
    this.linesScanned++;
    const s = rawLine.trim();
    if (!s || s[0] !== '<') return;

    if (s.includes('</HealthData>')) {
      this.xmlClosedCleanly = true;
      return;
    }

    // Correlation nesting guard (DTD line 32: records inside Correlation also appear top-level)
    if (s.startsWith('<Correlation ')) {
      if (!s.endsWith('/>')) this.inCorrelation = true;
      return;
    }
    if (s.startsWith('</Correlation>')) {
      this.inCorrelation = false;
      return;
    }

    // Workout start
    if (s.startsWith('<Workout ')) {
      const a = parseAttrs(s);
      const rawType = a.workoutActivityType ?? 'HKWorkoutActivityTypeOther';
      const durVal = Number(a.duration ?? '0');
      const durUnit = a.durationUnit ?? 'min';
      const durationMin =
        durUnit === 'sec' || durUnit === 's'
          ? durVal / 60
          : durUnit === 'hr'
            ? durVal * 60
            : durVal;
      const startRaw = a.startDate ?? '';
      const endRaw = a.endDate ?? startRaw;
      const date = startRaw.slice(0, 10);
      const sourceName = a.sourceName ?? 'Apple Health';
      this.sources.set(sourceName, (this.sources.get(sourceName) ?? 0) + 1);

      this.workoutIdx++;
      this.currentWorkout = {
        id: `ah_wk_${date}_${this.workoutIdx}`,
        date,
        startIso: appleDateToIso(startRaw),
        endIso: appleDateToIso(endRaw),
        startRaw,
        endRaw,
        durationMin: round1(durationMin),
        sportId: mapAppleActivityToSport(rawType),
        rawActivityType: rawType,
        sourceName,
        inHrZoneGroup: false,
        zoneBounds: [],
      };

      if (s.endsWith('/>')) {
        this.finalizeCurrentWorkout();
      } else {
        this.inWorkout = true;
      }
      return;
    }

    // Inside Workout
    if (this.inWorkout && this.currentWorkout) {
      if (s.startsWith('</Workout>')) {
        this.finalizeCurrentWorkout();
        this.inWorkout = false;
        return;
      }

      if (s.startsWith('<WorkoutStatistics ')) {
        const a = parseAttrs(s);
        const t = a.type ?? '';
        if (t === 'HKQuantityTypeIdentifierActiveEnergyBurned' && a.sum) {
          this.currentWorkout.activeKcal = round1(Number(a.sum));
        } else if (t === 'HKQuantityTypeIdentifierHeartRate') {
          if (a.average) this.currentWorkout.avgHr = round1(Number(a.average));
          if (a.maximum) this.currentWorkout.maxHr = round1(Number(a.maximum));
          if (a.minimum) this.currentWorkout.minHr = round1(Number(a.minimum));
        } else if (
          (t === 'HKQuantityTypeIdentifierDistanceWalkingRunning' ||
            t === 'HKQuantityTypeIdentifierDistanceCycling') &&
          a.sum
        ) {
          const val = Number(a.sum);
          const km = a.unit === 'm' ? val / 1000 : a.unit === 'mi' ? val * 1.60934 : val;
          this.currentWorkout.distanceKm = round1(km);
        } else if (t === 'HKQuantityTypeIdentifierRunningSpeed' && a.average) {
          this.currentWorkout.runningSpeed = round1(Number(a.average));
        } else if (t === 'HKQuantityTypeIdentifierRunningPower' && a.average) {
          this.currentWorkout.runningPower = Math.round(Number(a.average));
        } else if (t === 'HKQuantityTypeIdentifierRunningGroundContactTime' && a.average) {
          this.currentWorkout.groundContactTimeMs = Math.round(Number(a.average));
        } else if (t === 'HKQuantityTypeIdentifierRunningVerticalOscillation' && a.average) {
          this.currentWorkout.verticalOscillationCm = round1(Number(a.average));
        } else if (t === 'HKQuantityTypeIdentifierRunningStrideLength' && a.average) {
          this.currentWorkout.strideLengthM = Math.round(Number(a.average) * 100) / 100;
        } else if (t === 'HKQuantityTypeIdentifierCyclingPower' && a.average) {
          this.currentWorkout.cyclingPower = Math.round(Number(a.average));
        } else if (t === 'HKQuantityTypeIdentifierCyclingCadence' && a.average) {
          this.currentWorkout.cyclingCadence = Math.round(Number(a.average));
        }
        return;
      }

      if (s.startsWith('<WorkoutZoneGroup ')) {
        if (s.includes('HKQuantityTypeIdentifierHeartRate')) {
          this.currentWorkout.inHrZoneGroup = true;
        }
        return;
      }
      if (s.startsWith('</WorkoutZoneGroup>')) {
        this.currentWorkout.inHrZoneGroup = false;
        return;
      }
      if (s.startsWith('<WorkoutZone ') && this.currentWorkout.inHrZoneGroup) {
        const a = parseAttrs(s);
        const durRaw = Number(a.duration ?? '0');
        const durMin =
          a.durationUnit === 'sec' || a.durationUnit === 's' ? durRaw / 60 : durRaw;
        this.currentWorkout.zoneBounds.push({
          min: a.minimum != null && a.minimum !== '' ? Number(a.minimum) : undefined,
          max: a.maximum != null && a.maximum !== '' ? Number(a.maximum) : undefined,
          durationMin: round1(durMin),
        });
        return;
      }

      // DTD line 43: nested <Record> inside <Workout> ALSO appears top-level.
      // Attach effort to workout, skip top-level aggregation, and increment nestedRecordsSkipped.
      if (s.startsWith('<Record ')) {
        this.nestedRecordsSkipped++;
        if (s.includes('WorkoutEffortScore')) {
          const a = parseAttrs(s);
          const val = Number(a.value);
          if (Number.isFinite(val)) {
            if (a.type === 'HKQuantityTypeIdentifierWorkoutEffortScore') {
              this.currentWorkout.appleEffortManual = val;
            } else if (a.type === 'HKQuantityTypeIdentifierEstimatedWorkoutEffortScore') {
              this.currentWorkout.appleEffortEst = val;
            }
          }
        }
        return;
      }

      return;
    }

    // Skip nested correlation records
    if (this.inCorrelation) {
      if (s.startsWith('<Record ')) this.nestedRecordsSkipped++;
      return;
    }

    // Top-level ActivitySummary (fast daily active energy & exercise min)
    if (s.startsWith('<ActivitySummary ')) {
      const a = parseAttrs(s);
      const date = a.dateComponents;
      if (date && date.length === 10) {
        const acc = this.getOrCreateDaily(date);
        const kcal = Number(a.activeEnergyBurned);
        const exMin = Number(a.appleExerciseTime);
        if (Number.isFinite(kcal) && kcal > 0) acc.activeKcal = Math.round(kcal);
        if (Number.isFinite(exMin) && exMin >= 0) acc.exerciseMin = Math.round(exMin);
      }
      return;
    }

    // Fast filter for top-level <Record>
    if (!s.startsWith('<Record ')) return;

    const isTarget =
      s.includes('HeartRateVariabilitySDNN') ||
      s.includes('RestingHeartRate') ||
      s.includes('VO2Max') ||
      s.includes('SleepAnalysis') ||
      s.includes('BodyMass"') ||
      s.includes('RespiratoryRate') ||
      s.includes('OxygenSaturation') ||
      s.includes('WorkoutEffortScore');

    if (!isTarget) return;

    const a = parseAttrs(s);
    const type = a.type;
    const startRaw = a.startDate ?? '';
    const date = startRaw.slice(0, 10);
    if (!type || date.length !== 10) return;

    if (type === 'HKCategoryTypeIdentifierSleepAnalysis') {
      const startMs = parseAppleDateToMs(startRaw);
      const endMs = parseAppleDateToMs(a.endDate ?? '');
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return;
      const hour = Number(startRaw.slice(11, 13));
      const nightDate = hour >= 12 ? addDaysISO(date, 1) : date;
      const bucket = this.getOrCreateSleepNight(nightDate);
      const val = a.value ?? '';
      const src = a.sourceName ?? '';
      const iv: Interval = { start: startMs, end: endMs };

      if (val === 'HKCategoryValueSleepAnalysisAsleepDeep') {
        bucket.deep.push(iv);
        if (!bucket.watchSource) bucket.watchSource = src;
      } else if (val === 'HKCategoryValueSleepAnalysisAsleepREM') {
        bucket.rem.push(iv);
        if (!bucket.watchSource) bucket.watchSource = src;
      } else if (val === 'HKCategoryValueSleepAnalysisAsleepCore') {
        bucket.core.push(iv);
        if (!bucket.watchSource) bucket.watchSource = src;
      } else if (val === 'HKCategoryValueSleepAnalysisAsleepUnspecified') {
        bucket.unspecified.push(iv);
        if (!bucket.watchSource) bucket.watchSource = src;
      } else if (val === 'HKCategoryValueSleepAnalysisAwake') {
        bucket.awake.push(iv);
      } else if (val === 'HKCategoryValueSleepAnalysisInBed') {
        bucket.inBed.push(iv);
        if (!bucket.fallbackSource) bucket.fallbackSource = src;
      }
      return;
    }

    const numVal = Number(a.value);
    if (!Number.isFinite(numVal)) return;

    if (type === 'HKQuantityTypeIdentifierWorkoutEffortScore') {
      const key = `${startRaw}|${a.endDate ?? ''}`;
      this.topLevelManualEffort.set(key, numVal);
      return;
    }
    if (type === 'HKQuantityTypeIdentifierEstimatedWorkoutEffortScore') {
      const key = `${startRaw}|${a.endDate ?? ''}`;
      this.topLevelEstEffort.set(key, numVal);
      return;
    }

    const acc = this.getOrCreateDaily(date);
    if (type === 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN') {
      acc.hrvValues.push(numVal);
    } else if (type === 'HKQuantityTypeIdentifierRestingHeartRate') {
      acc.rhrValues.push(numVal);
    } else if (type === 'HKQuantityTypeIdentifierVO2Max') {
      acc.vo2Values.push(numVal);
    } else if (type === 'HKQuantityTypeIdentifierBodyMass') {
      const kg = a.unit === 'lb' ? numVal * 0.453592 : numVal;
      acc.bodyMassValues.push(kg);
    } else if (type === 'HKQuantityTypeIdentifierRespiratoryRate') {
      acc.respRateValues.push(numVal);
    } else if (type === 'HKQuantityTypeIdentifierOxygenSaturation') {
      const pct = numVal <= 1 ? numVal * 100 : numVal;
      acc.spo2Values.push(pct);
    }
  }

  private finalizeCurrentWorkout(): void {
    const w = this.currentWorkout;
    this.currentWorkout = null;
    if (!w) return;

    let hrZones: WorkoutHrZones | undefined;
    let hrLoad: number | undefined;
    let hrLoadMethod: 'apple_hr_zones' | 'hr_avg_est' | undefined;
    let hrZoneCoveragePct: number | undefined;

    if (w.zoneBounds.length > 0) {
      const z1 = w.zoneBounds[0]?.durationMin ?? 0;
      const z2 = w.zoneBounds[1]?.durationMin ?? 0;
      const z3 = w.zoneBounds[2]?.durationMin ?? 0;
      const z4 = w.zoneBounds[3]?.durationMin ?? 0;
      const z5 = w.zoneBounds.slice(4).reduce((sum, z) => sum + z.durationMin, 0);
      const coveredMin = round1(z1 + z2 + z3 + z4 + z5);
      hrZones = {
        z1: round1(z1),
        z2: round1(z2),
        z3: round1(z3),
        z4: round1(z4),
        z5: round1(z5),
        coveredMin,
        bounds: w.zoneBounds,
      };
      hrLoad = round1(z1 * 1 + z2 * 2 + z3 * 3 + z4 * 4 + z5 * 5);
      hrLoadMethod = 'apple_hr_zones';
      hrZoneCoveragePct =
        w.durationMin > 0 ? Math.min(100, Math.round((coveredMin / w.durationMin) * 100)) : 0;
    } else if (w.avgHr && w.durationMin > 0) {
      // Rough fallback strictly flagged as hr_avg_est
      const intensityFactor = Math.max(1, Math.min(4.5, (w.avgHr - 90) / 22));
      hrLoad = round1(w.durationMin * intensityFactor);
      hrLoadMethod = 'hr_avg_est';
    }

    const record: WorkoutRecord = {
      id: w.id,
      namespace: 'personal',
      batchId: 'pending',
      date: w.date,
      startIso: w.startIso,
      endIso: w.endIso,
      durationMin: w.durationMin,
      sportId: w.sportId,
      rawActivityType: w.rawActivityType,
      sourceName: w.sourceName,
      distanceKm: w.distanceKm,
      activeKcal: w.activeKcal,
      avgHr: w.avgHr,
      maxHr: w.maxHr,
      minHr: w.minHr,
      hrZones,
      appleEffortManual: w.appleEffortManual,
      appleEffortEst: w.appleEffortEst,
      mode: 'practice',
      hrLoad,
      hrLoadMethod,
      hrZoneCoveragePct,
      runningDynamics:
        w.runningSpeed || w.runningPower || w.groundContactTimeMs
          ? {
              avgSpeedKmh: w.runningSpeed,
              avgPowerW: w.runningPower,
              groundContactTimeMs: w.groundContactTimeMs,
              verticalOscillationCm: w.verticalOscillationCm,
              strideLengthM: w.strideLengthM,
            }
          : undefined,
      cyclingMetrics:
        w.cyclingPower || w.cyclingCadence
          ? {
              avgPowerW: w.cyclingPower,
              avgCadenceRpm: w.cyclingCadence,
            }
          : undefined,
    };

    // Temporarily attach raw timestamps on symbol-like lookup via startRaw/endRaw
    (record as WorkoutRecord & { _rawKey?: string })._rawKey = `${w.startRaw}|${w.endRaw}`;
    this.workouts.push(record);
  }

  finish(
    fileName: string,
    sourceFormat: 'apple_health_zip' | 'apple_health_xml'
  ): AppleHealthParseOutput {
    if (this.remainder.trim()) {
      this.processLine(this.remainder);
      this.remainder = '';
    }

    // Reconcile top-level effort scores with workouts (deduplicating against nested effort scores)
    let workoutsWithZones = 0;
    let workoutsWithEffort = 0;

    for (const wk of this.workouts) {
      const tagged = wk as WorkoutRecord & { _rawKey?: string };
      const rawKey = tagged._rawKey ?? '';
      delete tagged._rawKey;

      if (wk.appleEffortManual == null && this.topLevelManualEffort.has(rawKey)) {
        wk.appleEffortManual = this.topLevelManualEffort.get(rawKey);
      }
      if (wk.appleEffortEst == null && this.topLevelEstEffort.has(rawKey)) {
        wk.appleEffortEst = this.topLevelEstEffort.get(rawKey);
      }

      if (wk.appleEffortManual != null) {
        wk.srpeLoad = Math.round(wk.durationMin * wk.appleEffortManual);
        wk.srpeLoadMethod = 'apple_effort_manual';
      } else if (wk.appleEffortEst != null) {
        wk.srpeLoad = Math.round(wk.durationMin * wk.appleEffortEst);
        wk.srpeLoadMethod = 'apple_effort_est';
      }

      if (wk.hrZones) workoutsWithZones++;
      if (wk.appleEffortManual != null || wk.appleEffortEst != null) workoutsWithEffort++;
    }

    // Aggregate sleep nights with strict Watch-over-InBed interval merge deduplication
    let sleepOverlapsMerged = 0;
    const allDates = new Set<string>([...this.dailyMap.keys(), ...this.sleepNights.keys()]);
    const sortedDates = [...allDates].sort();

    const dailyMetrics: DailyMetricRecord[] = [];
    let daysWithHrv = 0;
    let daysWithRhr = 0;
    let daysWithSleep = 0;

    for (const date of sortedDates) {
      const acc = this.dailyMap.get(date);
      const sleep = this.sleepNights.get(date);

      const rec: DailyMetricRecord = {
        id: `personal:pending:${date}`,
        namespace: 'personal',
        batchId: 'pending',
        date,
      };

      if (acc) {
        if (acc.hrvValues.length > 0) {
          rec.hrvSdnnMs = round1(median(acc.hrvValues));
          rec.hrvSampleCount = acc.hrvValues.length;
          daysWithHrv++;
        }
        if (acc.rhrValues.length > 0) {
          rec.rhrBpm = Math.round(median(acc.rhrValues));
          daysWithRhr++;
        }
        if (acc.vo2Values.length > 0) {
          rec.vo2Max = round1(mean(acc.vo2Values));
        }
        if (acc.bodyMassValues.length > 0) {
          rec.bodyMassKg = round1(mean(acc.bodyMassValues));
        }
        if (acc.respRateValues.length > 0) {
          rec.respRate = round1(median(acc.respRateValues));
        }
        if (acc.spo2Values.length > 0) {
          rec.spo2Pct = round1(median(acc.spo2Values));
        }
        if (acc.activeKcal != null) rec.activeKcal = acc.activeKcal;
        if (acc.exerciseMin != null) rec.exerciseMin = acc.exerciseMin;
      }

      if (sleep) {
        const allAsleep = [
          ...sleep.deep,
          ...sleep.rem,
          ...sleep.core,
          ...sleep.unspecified,
        ];
        if (allAsleep.length > 0) {
          const mergedAll = mergeIntervals(allAsleep);
          const mergedDeep = mergeIntervals(sleep.deep);
          const mergedRem = mergeIntervals(sleep.rem);
          const mergedCore = mergeIntervals(sleep.core);
          const mergedAwake = mergeIntervals(sleep.awake);
          sleepOverlapsMerged += mergedAll.overlapCount;

          // Count phone InBed intervals that overlapped Watch Asleep (ignored for total duration)
          if (sleep.inBed.length > 0) {
            const check = mergeIntervals([...mergedAll.merged, ...sleep.inBed]);
            sleepOverlapsMerged += check.overlapCount;
          }

          rec.sleepTotalMin = Math.round(totalMinutes(mergedAll.merged));
          if (sleep.deep.length > 0) rec.sleepDeepMin = Math.round(totalMinutes(mergedDeep.merged));
          if (sleep.rem.length > 0) rec.sleepRemMin = Math.round(totalMinutes(mergedRem.merged));
          if (sleep.core.length > 0) rec.sleepCoreMin = Math.round(totalMinutes(mergedCore.merged));
          if (sleep.awake.length > 0)
            rec.sleepAwakeMin = Math.round(totalMinutes(mergedAwake.merged));
          rec.sleepSource = sleep.watchSource ?? 'Apple Watch';
          if (rec.sleepTotalMin > 0) daysWithSleep++;
        } else if (sleep.inBed.length > 0) {
          const mergedInBed = mergeIntervals(sleep.inBed);
          sleepOverlapsMerged += mergedInBed.overlapCount;
          rec.sleepTotalMin = Math.round(totalMinutes(mergedInBed.merged));
          rec.sleepSource = `${sleep.fallbackSource ?? 'iPhone'} (InBed 估算)`;
          if (rec.sleepTotalMin > 0) daysWithSleep++;
        }
      }

      dailyMetrics.push(rec);
    }

    const startDate = sortedDates[0] ?? this.workouts[0]?.date ?? '';
    const endDate =
      sortedDates[sortedDates.length - 1] ??
      this.workouts[this.workouts.length - 1]?.date ??
      '';
    const totalDays = startDate && endDate ? Math.max(1, diffDaysISO(startDate, endDate) + 1) : 0;

    // Completeness based on recent 90 days (or total span if < 90 days)
    const recentWindowDays = Math.min(90, Math.max(1, totalDays));
    const recentCutoff = endDate ? addDaysISO(endDate, -(recentWindowDays - 1)) : '';
    const recentDaily = dailyMetrics.filter((d) => d.date >= recentCutoff);
    const recentHrv = recentDaily.filter((d) => d.hrvSdnnMs != null).length;
    const recentRhr = recentDaily.filter((d) => d.rhrBpm != null).length;
    const recentSleep = recentDaily.filter((d) => d.sleepTotalMin != null).length;
    const completenessPct = Math.min(
      100,
      Math.round(((recentHrv + recentRhr + recentSleep) / (recentWindowDays * 3)) * 100)
    );

    const warnings: string[] = [];
    if (!this.xmlClosedCleanly) {
      warnings.push('未检测到 </HealthData> 闭合标签，文件可能已截断或损坏。');
    }
    if (this.workouts.length > 0 && workoutsWithZones < this.workouts.length) {
      warnings.push(
        `共 ${this.workouts.length} 次训练中，${workoutsWithZones} 次含原生 5 区间心率数据，其余无区间训练已按平均心率估算或留空。`
      );
    }
    if (this.workouts.length > 0 && workoutsWithEffort < this.workouts.length) {
      warnings.push(
        `Apple 原生努力分（EffortScore）仅覆盖 ${workoutsWithEffort}/${this.workouts.length} 次训练；主观 sRPE 负荷曲线仅统计有评分的训练。`
      );
    }

    const sourcesObj: Record<string, number> = {};
    for (const [k, v] of [...this.sources.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)) {
      sourcesObj[k] = v;
    }

    const report: ImportQualityReport = {
      id: `report_${Date.now()}`,
      namespace: 'personal',
      batchId: 'pending',
      importedAt: new Date().toISOString(),
      fileName,
      parserVersion: APPLE_HEALTH_PARSER_VERSION,
      sourceFormat,
      dateRange: { start: startDate, end: endDate },
      totalDays,
      daysWithHrv,
      daysWithRhr,
      daysWithSleep,
      workoutCount: this.workouts.length,
      workoutsWithZones,
      workoutsWithEffort,
      nestedRecordsSkipped: this.nestedRecordsSkipped,
      sleepOverlapsMerged,
      sources: sourcesObj,
      completenessPct,
      xmlClosedCleanly: this.xmlClosedCleanly,
      warnings,
    };

    return { workouts: this.workouts, dailyMetrics, report };
  }
}

function mean(arr: number[]): number {
  let s = 0;
  for (const v of arr) s += v;
  return s / arr.length;
}

function median(arr: number[]): number {
  const sorted = arr.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}
