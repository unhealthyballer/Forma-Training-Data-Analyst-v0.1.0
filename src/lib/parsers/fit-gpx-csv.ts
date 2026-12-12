import FitParser from 'fit-file-parser';
import type {
  DailyMetricRecord,
  ImportQualityReport,
  SportId,
  WorkoutRecord,
} from '@/types/health';
import { formatDateISO, round1 } from '@/lib/utils';
import { isValidIsoDate, parseCsvRows } from '@/lib/parsers/csv-utils';

function mapGenericSport(raw: string): SportId {
  const s = raw.toLowerCase();
  if (s.includes('hyrox')) return 'hyrox';
  if (s.includes('crossfit') || s.includes('hiit') || s.includes('wod')) return 'crossfit';
  if (s.includes('strength') || s.includes('weight') || s.includes('gym') || s.includes('健身') || s.includes('力量'))
    return 'strength';
  if (s.includes('run') || s.includes('跑')) return 'running';
  if (s.includes('basket') || s.includes('篮球')) return 'basketball';
  if (s.includes('soccer') || s.includes('foot') || s.includes('足球')) return 'football';
  if (s.includes('cycl') || s.includes('bik') || s.includes('骑')) return 'cycling';
  if (s.includes('tennis') || s.includes('网球')) return 'tennis';
  if (s.includes('badminton') || s.includes('羽')) return 'badminton';
  if (s.includes('hik') || s.includes('trail') || s.includes('徒步')) return 'hiking';
  return 'other';
}

export interface GenericImportOutput {
  workouts: WorkoutRecord[];
  dailyMetrics: DailyMetricRecord[];
  report: ImportQualityReport;
}

export async function parseFitFile(
  buffer: ArrayBuffer,
  fileName: string
): Promise<GenericImportOutput> {
  const parser = new FitParser({
    force: true,
    speedUnit: 'km/h',
    lengthUnit: 'km',
    elapsedRecordField: true,
    mode: 'list',
  });

  const parsed = await new Promise<Record<string, unknown>>((resolve, reject) => {
    parser.parse(buffer, (err, data) => {
      if (err) reject(new Error(String(err)));
      else resolve((data as unknown as Record<string, unknown>) ?? {});
    });
  });

  const sessions = (parsed.sessions as Array<Record<string, unknown>> | undefined) ?? [];
  const workouts: WorkoutRecord[] = sessions.map((s, idx) => {
    const startDate = s.start_time instanceof Date ? s.start_time : new Date();
    const durSec = Number(s.total_timer_time ?? s.total_elapsed_time ?? 0);
    const durMin = round1(durSec / 60);
    const date = formatDateISO(startDate);
    const endDate = new Date(startDate.getTime() + durSec * 1000);
    const rawSport = String(s.sport ?? 'other');
    const avgHr = s.avg_heart_rate ? Number(s.avg_heart_rate) : undefined;
    const maxHr = s.max_heart_rate ? Number(s.max_heart_rate) : undefined;
    const hrLoad =
      avgHr && durMin > 0 ? round1(durMin * Math.max(1, Math.min(4.5, (avgHr - 90) / 22))) : undefined;

    return {
      id: `fit_wk_${date}_${idx}`,
      namespace: 'personal',
      batchId: 'pending',
      date,
      startIso: startDate.toISOString(),
      endIso: endDate.toISOString(),
      durationMin: durMin,
      sportId: mapGenericSport(rawSport),
      rawActivityType: `FIT:${rawSport}`,
      sourceName: 'Garmin / COROS (.fit)',
      distanceKm: s.total_distance ? round1(Number(s.total_distance)) : undefined,
      activeKcal: s.total_calories ? Math.round(Number(s.total_calories)) : undefined,
      avgHr,
      maxHr,
      mode: 'practice',
      hrLoad,
      hrLoadMethod: hrLoad != null ? 'hr_avg_est' : undefined,
    };
  });

  return buildGenericReport(workouts, [], fileName, 'fit');
}

export function parseGpxOrTcxText(
  text: string,
  fileName: string
): GenericImportOutput {
  const isTcx = fileName.toLowerCase().endsWith('.tcx') || text.includes('<TrainingCenterDatabase');
  const hasValidRoot = isTcx
    ? text.includes('<TrainingCenterDatabase') &&
      text.includes('</TrainingCenterDatabase>') &&
      (text.includes('<Trackpoint') || text.includes('<Lap'))
    : text.includes('<gpx') &&
      text.includes('</gpx>') &&
      (text.includes('<trkpt') || text.includes('<rtept'));

  if (!hasValidRoot) {
    throw new Error(`无效或截断的 ${isTcx ? 'TCX' : 'GPX'} 文件：未检测到完整的运动轨迹节点与闭合标签。`);
  }

  const times = [...text.matchAll(/<time>([^<]+)<\/time>|<Time>([^<]+)<\/Time>/g)]
    .map((m) => Date.parse(m[1] ?? m[2]))
    .filter((t) => Number.isFinite(t));

  if (times.length === 0) {
    throw new Error(`${isTcx ? 'TCX' : 'GPX'} 文件缺少有效时间戳，无法解析训练记录。`);
  }

  const hrs = [...text.matchAll(/<(?:gpxtpx:hr|hr|Value)>(\d{2,3})<\/(?:gpxtpx:hr|hr|Value)>/g)]
    .map((m) => Number(m[1]))
    .filter((h) => h >= 40 && h <= 220);

  const sportMatch =
    text.match(/Sport="([^"]+)"/i) ?? text.match(/<type>([^<]+)<\/type>/i);
  const rawSport = sportMatch?.[1] ?? 'running';

  const startMs = Math.min(...times);
  const endMs = times.length > 1 ? Math.max(...times) : startMs + 60000;
  const durationMin = Math.max(1, round1((endMs - startMs) / 60000));
  const date = formatDateISO(new Date(startMs));
  const avgHr = hrs.length > 0 ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : undefined;
  const maxHr = hrs.length > 0 ? Math.max(...hrs) : undefined;
  const hrLoad =
    avgHr && durationMin > 0
      ? round1(durationMin * Math.max(1, Math.min(4.5, (avgHr - 90) / 22)))
      : undefined;

  const workout: WorkoutRecord = {
    id: `${isTcx ? 'tcx' : 'gpx'}_wk_${date}_${startMs}`,
    namespace: 'personal',
    batchId: 'pending',
    date,
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
    durationMin,
    sportId: mapGenericSport(rawSport),
    rawActivityType: `${isTcx ? 'TCX' : 'GPX'}:${rawSport}`,
    sourceName: isTcx ? 'TCX Export' : 'GPX Route',
    avgHr,
    maxHr,
    mode: 'practice',
    hrLoad,
    hrLoadMethod: hrLoad != null ? 'hr_avg_est' : undefined,
  };

  return buildGenericReport([workout], [], fileName, isTcx ? 'tcx' : 'gpx');
}

export function generateFormaCsvTemplate(): string {
  return [
    'date,sport,duration_min,rpe,avg_hr,max_hr,distance_km,active_kcal,hrv_sdnn_ms,rhr_bpm,sleep_min,notes',
    '2026-12-01,strength,60,7,128,162,,420,64,53,440,下肢力量主项',
    '2026-12-02,running,45,6,154,178,8.2,520,61,54,425,有氧节奏跑',
    '2026-12-04,hyrox,65,8,164,186,6.0,740,56,56,410,HYROX 模拟 4 站',
    '2026-12-06,basketball,80,7,148,182,3.8,780,62,53,465,全场对抗',
  ].join('\n');
}

export function parseFormaCsvText(text: string, fileName: string): GenericImportOutput {
  const rows = parseCsvRows(text);
  if (rows.length < 2) {
    throw new Error('CSV 文件至少需要表头和一行数据。');
  }
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const idxOf = (names: string[]) => headers.findIndex((h) => names.includes(h));

  const iDate = idxOf(['date', '日期']);
  const iSport = idxOf(['sport', '运动', 'activity']);
  const iDur = idxOf(['duration_min', 'duration', '时长']);
  const iRpe = idxOf(['rpe', 'srpe', 'effort']);
  const iAvgHr = idxOf(['avg_hr', 'avghr', '平均心率']);
  const iMaxHr = idxOf(['max_hr', 'maxhr', '最大心率']);
  const iDist = idxOf(['distance_km', 'distance', '距离']);
  const iKcal = idxOf(['active_kcal', 'kcal', 'calories', '消耗']);
  const iHrv = idxOf(['hrv_sdnn_ms', 'hrv', 'sdnn']);
  const iRhr = idxOf(['rhr_bpm', 'rhr', '静息心率']);
  const iSleep = idxOf(['sleep_min', 'sleep', '睡眠分钟']);
  const iNotes = idxOf(['notes', '备注']);

  if (iDate === -1) {
    throw new Error('CSV 缺少必填列 `date`（格式 YYYY-MM-DD）。');
  }

  const workouts: WorkoutRecord[] = [];
  const dailyMap = new Map<string, DailyMetricRecord>();

  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const date = (cols[iDate] ?? '').slice(0, 10);
    if (!isValidIsoDate(date)) continue;

    const numInRange = (idx: number, min: number, max: number) => {
      if (idx === -1 || !cols[idx]) return undefined;
      const v = Number(cols[idx]);
      if (!Number.isFinite(v) || v < min || v > max) return undefined;
      return v;
    };

    const dur = numInRange(iDur, 1, 1440);
    if (dur != null) {
      const rpe = numInRange(iRpe, 0, 10);
      const avgHr = numInRange(iAvgHr, 30, 240);
      const maxHr = numInRange(iMaxHr, 30, 250);
      const hrLoad =
        avgHr != null ? round1(dur * Math.max(1, Math.min(4.5, (avgHr - 90) / 22))) : undefined;

      const startMs = Date.parse(`${date}T18:00:00Z`);
      const endIso = Number.isFinite(startMs)
        ? new Date(startMs + dur * 60000).toISOString()
        : `${date}T19:00:00Z`;

      workouts.push({
        id: `csv_wk_${date}_${r}`,
        namespace: 'personal',
        batchId: 'pending',
        date,
        startIso: `${date}T18:00:00Z`,
        endIso,
        durationMin: round1(dur),
        sportId: mapGenericSport(iSport >= 0 ? (cols[iSport] ?? '') : 'other'),
        rawActivityType: iSport >= 0 ? (cols[iSport] ?? 'CSV') : 'CSV',
        sourceName: 'Forma CSV',
        distanceKm: numInRange(iDist, 0, 500),
        activeKcal: numInRange(iKcal, 0, 15000),
        avgHr,
        maxHr,
        userSrpe: rpe,
        srpeLoad: rpe != null ? Math.round(dur * rpe) : undefined,
        srpeLoadMethod: rpe != null ? 'srpe_manual' : undefined,
        hrLoad,
        hrLoadMethod: hrLoad != null ? 'hr_avg_est' : undefined,
        mode: 'practice',
        notes: iNotes >= 0 ? cols[iNotes] : undefined,
      });
    }

    const hrv = numInRange(iHrv, 5, 300);
    const rhr = numInRange(iRhr, 28, 140);
    const sleep = numInRange(iSleep, 10, 1200);
    if (hrv != null || rhr != null || sleep != null) {
      const prev = dailyMap.get(date) ?? {
        id: `personal:pending:${date}`,
        namespace: 'personal' as const,
        batchId: 'pending',
        date,
      };
      const merged: DailyMetricRecord = { ...prev };
      if (hrv != null) merged.hrvSdnnMs = hrv;
      if (rhr != null) merged.rhrBpm = rhr;
      if (sleep != null) {
        merged.sleepTotalMin = sleep;
        merged.sleepSource = 'Forma CSV';
      }
      dailyMap.set(date, merged);
    }
  }

  if (workouts.length === 0 && dailyMap.size === 0) {
    throw new Error('CSV 中未解析出任何有效日期或合法范围内的训练/生理数据。');
  }

  return buildGenericReport(
    workouts,
    [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
    fileName,
    'csv'
  );
}

function buildGenericReport(
  workouts: WorkoutRecord[],
  dailyMetrics: DailyMetricRecord[],
  fileName: string,
  sourceFormat: ImportQualityReport['sourceFormat']
): GenericImportOutput {
  const dates = [
    ...workouts.map((w) => w.date),
    ...dailyMetrics.map((d) => d.date),
  ].sort();
  const start = dates[0] ?? '';
  const end = dates[dates.length - 1] ?? '';

  const report: ImportQualityReport = {
    id: `report_${Date.now()}`,
    namespace: 'personal',
    batchId: 'pending',
    importedAt: new Date().toISOString(),
    fileName,
    parserVersion: 'forma-generic-v1.0',
    sourceFormat,
    dateRange: { start, end },
    totalDays: dailyMetrics.length || new Set(workouts.map((w) => w.date)).size,
    daysWithHrv: dailyMetrics.filter((d) => d.hrvSdnnMs != null).length,
    daysWithRhr: dailyMetrics.filter((d) => d.rhrBpm != null).length,
    daysWithSleep: dailyMetrics.filter((d) => d.sleepTotalMin != null).length,
    workoutCount: workouts.length,
    workoutsWithZones: workouts.filter((w) => w.hrZones != null).length,
    workoutsWithEffort: workouts.filter(
      (w) => w.userSrpe != null || w.appleEffortManual != null || w.appleEffortEst != null
    ).length,
    nestedRecordsSkipped: 0,
    sleepOverlapsMerged: 0,
    sources: { [sourceFormat.toUpperCase()]: workouts.length },
    completenessPct: dailyMetrics.length > 0 ? 75 : 35,
    xmlClosedCleanly: true,
    warnings:
      sourceFormat !== 'csv'
        ? ['单次运动文件仅包含本次训练记录；如需完整 HRV / 睡眠与长期负荷趋势，建议导入 Apple Health 导出包或 Forma 标准 CSV。']
        : [],
  };

  return { workouts, dailyMetrics, report };
}
