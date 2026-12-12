import type { DailyMetricRecord, SessionFeedback } from '@/types/health';
import type { DailyLoadPoint } from '@/lib/analytics/load-model';
import { addDaysISO, diffDaysISO, formatDateISO, round1, round2 } from '@/lib/utils';

export type ReadinessFactorStatus = 'available' | 'insufficient_baseline' | 'missing';

export interface ReadinessFactor {
  key: 'hrv_sdnn' | 'rhr' | 'sleep' | 'subjective' | 'load_ratio';
  label: string;
  currentDisplay: string;
  baselineDisplay: string;
  zScore: number | null;
  signedContribution: number; // explicit signed points added to base 70
  status: ReadinessFactorStatus;
  note: string;
}

export interface ReadinessResult {
  date: string;
  status: 'ready' | 'building_baseline';
  compositeScore: number | null; // null when < 2 valid factors (never fabricate!)
  band: 'prime' | 'steady' | 'caution' | 'recover' | 'building';
  bandLabelZh: string;
  dataCompletenessPct: number; // coverage of the 5 factors, honestly labeled "数据完整度"
  factors: ReadinessFactor[];
  summaryNote: string;
}

const MIN_BASELINE_SAMPLES = 7;

function meanAndSd(values: number[]): { mean: number; sd: number } {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  return { mean, sd: Math.sqrt(variance) };
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/**
 * Transparent readiness breakdown based on personal 28-day baselines.
 * - HRV is explicitly labeled SDNN (ms) to match Apple Watch HealthKit.
 * - Requires >= 7 baseline samples per physiological metric before scoring that factor.
 * - If fewer than 2 factors are available, returns compositeScore = null ("基线建立中").
 */
export function computeReadiness(
  dailyMetrics: DailyMetricRecord[],
  pmcPoints: DailyLoadPoint[],
  feedbacks: SessionFeedback[],
  targetDate?: string
): ReadinessResult {
  const byDate = new Map(dailyMetrics.map((d) => [d.date, d]));
  const sortedDates = dailyMetrics.map((d) => d.date).sort();
  const latestFbDate = feedbacks
    .map((f) => f.date)
    .sort()
    .at(-1);
  const latestDataDate = [sortedDates[sortedDates.length - 1], latestFbDate]
    .filter((d): d is string => Boolean(d))
    .sort()
    .at(-1);
  const todayIso = formatDateISO(new Date());
  // Keep Readiness date synchronized with PMC today-advancement for recent data (<= 180 days)
  const autoDate =
    latestDataDate && latestDataDate < todayIso && diffDaysISO(latestDataDate, todayIso) <= 180
      ? todayIso
      : latestDataDate;
  const effectiveDate = targetDate ?? autoDate ?? '';

  if (!effectiveDate) {
    return {
      date: '',
      status: 'building_baseline',
      compositeScore: null,
      band: 'building',
      bandLabelZh: '基线建立中',
      dataCompletenessPct: 0,
      factors: [],
      summaryNote: '导入手表数据或完成今日打卡后，将按你的近 28 天基线评估状态。',
    };
  }

  const windowStart = addDaysISO(effectiveDate, -28);
  const windowEnd = addDaysISO(effectiveDate, -1);
  const baselineRows = dailyMetrics.filter((d) => d.date >= windowStart && d.date <= windowEnd);
  const todayRow = byDate.get(effectiveDate);
  // Allow fallback to most recent day within last 2 days if today's morning watch sync hasn't landed yet
  const latestPhysRow =
    todayRow ?? byDate.get(addDaysISO(effectiveDate, -1)) ?? byDate.get(addDaysISO(effectiveDate, -2));

  const factors: ReadinessFactor[] = [];

  // 1. HRV (SDNN · ms) — higher vs personal baseline is positive
  const hrvBaseline = baselineRows
    .map((d) => d.hrvSdnnMs)
    .filter((v): v is number => v != null && v > 0);
  const hrvNow = latestPhysRow?.hrvSdnnMs;
  if (hrvNow == null) {
    factors.push({
      key: 'hrv_sdnn',
      label: '心率变异性 (HRV)',
      currentDisplay: '—',
      baselineDisplay:
        hrvBaseline.length >= MIN_BASELINE_SAMPLES
          ? `${round1(meanAndSd(hrvBaseline).mean)} ms`
          : `样本 ${hrvBaseline.length}/${MIN_BASELINE_SAMPLES}`,
      zScore: null,
      signedContribution: 0,
      status: 'missing',
      note: '近 2 天无记录',
    });
  } else if (hrvBaseline.length < MIN_BASELINE_SAMPLES) {
    factors.push({
      key: 'hrv_sdnn',
      label: '心率变异性 (HRV)',
      currentDisplay: `${round1(hrvNow)} ms`,
      baselineDisplay: `样本 ${hrvBaseline.length}/${MIN_BASELINE_SAMPLES}`,
      zScore: null,
      signedContribution: 0,
      status: 'insufficient_baseline',
      note: '样本不足 7 天',
    });
  } else {
    const { mean, sd } = meanAndSd(hrvBaseline);
    const effSd = Math.max(sd, 4);
    const z = round2((hrvNow - mean) / effSd);
    const contrib = Math.round(clamp(z * 7, -14, 14));
    factors.push({
      key: 'hrv_sdnn',
      label: '心率变异性 (HRV)',
      currentDisplay: `${round1(hrvNow)} ms`,
      baselineDisplay: `${round1(mean)} ms`,
      zScore: z,
      signedContribution: contrib,
      status: 'available',
      note:
        z >= 0.4
          ? '高于平时，恢复不错'
          : z <= -0.6
            ? '低于平时，注意休息'
            : '处于平时正常范围',
    });
  }

  // 2. Resting Heart Rate (bpm) — lower vs personal baseline is positive
  const rhrBaseline = baselineRows
    .map((d) => d.rhrBpm)
    .filter((v): v is number => v != null && v > 0);
  const rhrNow = latestPhysRow?.rhrBpm;
  if (rhrNow == null) {
    factors.push({
      key: 'rhr',
      label: '静息心率',
      currentDisplay: '—',
      baselineDisplay:
        rhrBaseline.length >= MIN_BASELINE_SAMPLES
          ? `${round1(meanAndSd(rhrBaseline).mean)} bpm`
          : `样本 ${rhrBaseline.length}/${MIN_BASELINE_SAMPLES}`,
      zScore: null,
      signedContribution: 0,
      status: 'missing',
      note: '近 2 天无记录',
    });
  } else if (rhrBaseline.length < MIN_BASELINE_SAMPLES) {
    factors.push({
      key: 'rhr',
      label: '静息心率',
      currentDisplay: `${Math.round(rhrNow)} bpm`,
      baselineDisplay: `样本 ${rhrBaseline.length}/${MIN_BASELINE_SAMPLES}`,
      zScore: null,
      signedContribution: 0,
      status: 'insufficient_baseline',
      note: '样本不足 7 天',
    });
  } else {
    const { mean, sd } = meanAndSd(rhrBaseline);
    const effSd = Math.max(sd, 1.8);
    // Inverted sign: lower RHR than baseline -> positive z
    const z = round2((mean - rhrNow) / effSd);
    const contrib = Math.round(clamp(z * 5, -10, 10));
    factors.push({
      key: 'rhr',
      label: '静息心率',
      currentDisplay: `${Math.round(rhrNow)} bpm`,
      baselineDisplay: `${round1(mean)} bpm`,
      zScore: z,
      signedContribution: contrib,
      status: 'available',
      note:
        rhrNow - mean >= 3
          ? '偏高，可能有疲劳'
          : mean - rhrNow >= 2
            ? '偏低，状态轻松'
            : '与平时基本持平',
    });
  }

  // 3. Sleep Duration (min)
  const sleepBaseline = baselineRows
    .map((d) => d.sleepTotalMin)
    .filter((v): v is number => v != null && v > 0);
  const sleepNow = latestPhysRow?.sleepTotalMin;
  if (sleepNow == null) {
    factors.push({
      key: 'sleep',
      label: '昨晚睡眠',
      currentDisplay: '—',
      baselineDisplay:
        sleepBaseline.length >= MIN_BASELINE_SAMPLES
          ? `${round1(meanAndSd(sleepBaseline).mean / 60)} h`
          : `样本 ${sleepBaseline.length}/${MIN_BASELINE_SAMPLES}`,
      zScore: null,
      signedContribution: 0,
      status: 'missing',
      note: '近 2 天无记录',
    });
  } else if (sleepBaseline.length < MIN_BASELINE_SAMPLES) {
    factors.push({
      key: 'sleep',
      label: '昨晚睡眠',
      currentDisplay: `${round1(sleepNow / 60)} h`,
      baselineDisplay: `样本 ${sleepBaseline.length}/${MIN_BASELINE_SAMPLES}`,
      zScore: null,
      signedContribution: 0,
      status: 'insufficient_baseline',
      note: '样本不足 7 天',
    });
  } else {
    const { mean, sd } = meanAndSd(sleepBaseline);
    const effSd = Math.max(sd, 25);
    const z = round2((sleepNow - mean) / effSd);
    const contrib = Math.round(clamp(z * 5, -12, 8));
    factors.push({
      key: 'sleep',
      label: '昨晚睡眠',
      currentDisplay: `${round1(sleepNow / 60)} h`,
      baselineDisplay: `${round1(mean / 60)} h`,
      zScore: z,
      signedContribution: contrib,
      status: 'available',
      note:
        sleepNow < 360
          ? '不足 6 小时，建议减量'
          : sleepNow >= mean
            ? '睡眠充足'
            : '略少于平时',
    });
  }

  // 4. Subjective Check-in (strictly bounded to [effectiveDate - 2, effectiveDate])
  const fbLower = addDaysISO(effectiveDate, -2);
  const recentFb = feedbacks.find((f) => f.date >= fbLower && f.date <= effectiveDate);
  const energy = recentFb?.subjectiveEnergy ?? latestPhysRow?.subjectiveEnergy;
  const subjSleep = recentFb?.subjectiveSleep ?? latestPhysRow?.subjectiveSleep;
  const stress = recentFb?.subjectiveStress ?? latestPhysRow?.subjectiveStress;
  const soreness = recentFb?.subjectiveSoreness ?? latestPhysRow?.subjectiveSoreness;

  if (energy != null || subjSleep != null || stress != null || soreness != null) {
    const e = energy ?? 3;
    const sl = subjSleep ?? 3;
    const st = stress ?? 3;
    const so = soreness ?? 3;
    // Positive items (energy, sleep) minus negative items (stress, soreness), centered around 0
    const rawDelta = (e - 3) + (sl - 3) - (st - 3) - (so - 3);
    const contrib = Math.round(clamp(rawDelta * 2, -10, 10));
    factors.push({
      key: 'subjective',
      label: '今日体感',
      currentDisplay: `精${e} 眠${sl} 压${st} 酸${so}`,
      baselineDisplay: '常规 3/5',
      zScore: null,
      signedContribution: contrib,
      status: 'available',
      note:
        contrib > 0
          ? '体感不错'
          : contrib < 0
            ? '偏累或酸痛'
            : '体感平稳',
    });
  } else {
    factors.push({
      key: 'subjective',
      label: '今日体感',
      currentDisplay: '未打卡',
      baselineDisplay: '常规 3/5',
      zScore: null,
      signedContribution: 0,
      status: 'missing',
      note: '右侧打卡即可计入',
    });
  }

  // 5. Descriptive 7d/28d Load Ratio context (strictly <= effectiveDate)
  const latestPmc =
    pmcPoints.find((p) => p.date === effectiveDate) ??
    [...pmcPoints].reverse().find((p) => p.date <= effectiveDate);
  if (latestPmc?.ratio7to28 != null) {
    const r = latestPmc.ratio7to28;
    const contrib = r > 1.5 ? -8 : r > 1.3 ? -4 : r < 0.7 ? 2 : 0;
    factors.push({
      key: 'load_ratio',
      label: '近一周练量增幅',
      currentDisplay: `${r.toFixed(2)}×`,
      baselineDisplay: '常规 0.8–1.3×',
      zScore: null,
      signedContribution: contrib,
      status: 'available',
      note:
        r > 1.5
          ? '增幅偏快，注意恢复'
          : r > 1.3
            ? '略高于近月均值'
            : '训练节奏平稳',
    });
  } else {
    factors.push({
      key: 'load_ratio',
      label: '近一周练量增幅',
      currentDisplay: '—',
      baselineDisplay: '需满 28 天记录',
      zScore: null,
      signedContribution: 0,
      status: 'insufficient_baseline',
      note: '记录不足 28 天',
    });
  }

  const availableFactors = factors.filter((f) => f.status === 'available');
  const dataCompletenessPct = Math.round((availableFactors.length / factors.length) * 100);

  if (availableFactors.length < 2) {
    return {
      date: effectiveDate,
      status: 'building_baseline',
      compositeScore: null,
      band: 'building',
      bandLabelZh: '基线建立中',
      dataCompletenessPct,
      factors,
      summaryNote: `当前仅有 ${availableFactors.length}/5 项满足 7 天基线，暂不合成总分。`,
    };
  }

  const baseScore = 72;
  const sumContrib = availableFactors.reduce((acc, f) => acc + f.signedContribution, 0);
  const compositeScore = Math.round(clamp(baseScore + sumContrib, 20, 99));

  let band: ReadinessResult['band'] = 'steady';
  let bandLabelZh = '状态平稳';
  if (compositeScore >= 82) {
    band = 'prime';
    bandLabelZh = '状态良好';
  } else if (compositeScore >= 65) {
    band = 'steady';
    bandLabelZh = '状态平稳';
  } else if (compositeScore >= 50) {
    band = 'caution';
    bandLabelZh = '轻度疲劳';
  } else {
    band = 'recover';
    bandLabelZh = '建议恢复';
  }

  return {
    date: effectiveDate,
    status: 'ready',
    compositeScore,
    band,
    bandLabelZh,
    dataCompletenessPct,
    factors,
    summaryNote: `基准 72 分，${availableFactors.length} 项指标合计 ${sumContrib >= 0 ? '+' : ''}${sumContrib} 分。`,
  };
}
