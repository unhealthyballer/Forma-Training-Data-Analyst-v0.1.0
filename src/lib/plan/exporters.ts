import * as XLSX from 'xlsx';
import { SPORT_MAP, type AthleteProfile } from '@/types/health';
import { DAY_LABELS, type TrainingPlanVersion } from '@/types/plan';
import { normalizeAndValidateImportedPlan } from '@/lib/plan/validator';
import { parseCsvRows, parseFiniteNumber } from '@/lib/parsers/csv-utils';
import { addDaysISO, formatDateISO } from '@/lib/utils';

function getNextMondayISO(fromDate = new Date()): string {
  const dow = fromDate.getDay(); // 0=Sun..6=Sat
  const daysToMon = dow === 0 ? 1 : dow === 1 ? 0 : 8 - dow;
  const target = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate() + daysToMon);
  return formatDateISO(target);
}

function escapeIcsText(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function toIcsLocalDateTime(dateIso: string, hour: number, minute: number): string {
  const clean = dateIso.replace(/-/g, '');
  return `${clean}T${String(hour).padStart(2, '0')}${String(minute).padStart(2, '0')}00`;
}

/**
 * Exports a TrainingPlanVersion to RFC 5545 .ics calendar format.
 * Uses deterministic stable UIDs so re-importing updates events instead of duplicating them.
 */
export function exportPlanToIcs(plan: TrainingPlanVersion, startMondayISO?: string): string {
  const monday = startMondayISO ?? getNextMondayISO();
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//forma-training//Plan Calendar//ZH',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Forma 训练计划',
    'X-WR-TIMEZONE:Asia/Shanghai',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Shanghai',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0800',
    'TZOFFSETTO:+0800',
    'TZNAME:CST',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];

  plan.sessions.forEach((s, idx) => {
    const dateIso = addDaysISO(monday, s.dayIndex - 1);
    const startHour = s.dayIndex >= 6 ? 9 : 19;
    const [sy, sm, sd] = dateIso.split('-').map(Number);
    const startDt = new Date(sy, sm - 1, sd, startHour, 0, 0);
    const endDt = new Date(startDt.getTime() + Math.max(15, s.estimatedMin) * 60000);
    const endDateIso = formatDateISO(endDt);

    const descLines = [
      `目标时长：约 ${s.estimatedMin} 分钟 | 费力程度：${s.effortTarget}`,
      '',
      ...s.drills.map((d) => {
        const phaseZh = d.phase === 'warmup' ? '热身' : d.phase === 'cooldown' ? '拉伸' : '主训';
        return `[${phaseZh}] ${d.nameZh} · ${d.repGuide}（组休 ${d.restSecBetweenSets}s）— ${d.cue}`;
      }),
    ].join('\n');

    lines.push(
      'BEGIN:VEVENT',
      `UID:forma-${plan.id}-${monday}-day-${s.dayIndex}-i${idx}@forma-training`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Asia/Shanghai:${toIcsLocalDateTime(dateIso, startDt.getHours(), startDt.getMinutes())}`,
      `DTEND;TZID=Asia/Shanghai:${toIcsLocalDateTime(endDateIso, endDt.getHours(), endDt.getMinutes())}`,
      `SUMMARY:${escapeIcsText(s.title)}`,
      `DESCRIPTION:${escapeIcsText(descLines)}`,
      'END:VEVENT'
    );
  });

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

/**
 * Builds a clean 4-sheet Excel workbook (.xlsx) as Uint8Array.
 */
export function buildPlanXlsxBytes(plan: TrainingPlanVersion): Uint8Array {
  const wb = XLSX.utils.book_new();

  // Sheet 1: 总体周期
  const overviewRows = [
    ['计划名称', plan.title],
    ['周期长度', `${plan.cycleWeeks} 周`],
    ['本周总预计时长', `${plan.weeklyTargetMin} 分钟`],
    ['生成来源', plan.source === 'imported' ? '外部导入' : plan.source === 'ai_adjusted' ? 'AI 调整' : '本地算法生成'],
    ['当前状态参考', plan.readinessContext ?? '—'],
    [],
    ['周次', '阶段', '训练量变化', '本周重点'],
    ...plan.mesocycle.map((w) => [
      `第 ${w.weekNumber} 周`,
      w.phaseLabel,
      `${w.volumeChangePct >= 0 ? '+' : ''}${w.volumeChangePct}%`,
      w.focusSummary,
    ]),
  ];
  const ws1 = XLSX.utils.aoa_to_sheet(overviewRows);
  ws1['!cols'] = [{ wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 46 }];
  XLSX.utils.book_append_sheet(wb, ws1, '总体周期');

  // Sheet 2: 本周详细课表
  const scheduleHeader = [
    '星期',
    '运动项目',
    '课次定位',
    '预计时长(分)',
    '环节',
    '动作名称',
    '组数',
    '次数/时长',
    '单组秒数',
    '组间休息(秒)',
    '单双侧',
    '费力程度',
    '动作要点',
  ];
  const scheduleRows = [scheduleHeader];
  for (const s of plan.sessions) {
    const spName = SPORT_MAP[s.sportId]?.nameZh ?? s.sportId;
    for (const d of s.drills) {
      scheduleRows.push([
        s.dayLabel,
        spName,
        s.roleLabel,
        String(s.estimatedMin),
        d.phase === 'warmup' ? '热身' : d.phase === 'cooldown' ? '拉伸' : '主训练',
        d.nameZh,
        String(d.sets),
        d.repGuide,
        String(d.workSecPerSet),
        String(d.restSecBetweenSets),
        d.unilateral ? '单侧(×2)' : '双侧',
        d.effortGuide,
        d.cue,
      ]);
    }
  }
  const ws2 = XLSX.utils.aoa_to_sheet(scheduleRows);
  ws2['!cols'] = [
    { wch: 8 },
    { wch: 10 },
    { wch: 12 },
    { wch: 12 },
    { wch: 8 },
    { wch: 24 },
    { wch: 6 },
    { wch: 18 },
    { wch: 10 },
    { wch: 12 },
    { wch: 10 },
    { wch: 16 },
    { wch: 34 },
  ];
  XLSX.utils.book_append_sheet(wb, ws2, '本周详细课表');

  // Sheet 3: 训练量与恢复参考
  const loadRows = [
    ['课次', '目标时长(分)', '估算时长(分)', '费力程度目标', '备注'],
    ...plan.sessions.map((s) => [
      s.title,
      s.targetMin,
      s.estimatedMin,
      s.effortTarget,
      s.notes ?? '按动作质量优先原则完成',
    ]),
    [],
    ['进阶与减量原则', '每周动作顺畅且无不适时，优先增加 5–10% 训练量；每 4 周安排 1 周减量（约 -25%）。'],
  ];
  const ws3 = XLSX.utils.aoa_to_sheet(loadRows);
  ws3['!cols'] = [{ wch: 28 }, { wch: 14 }, { wch: 14 }, { wch: 18 }, { wch: 44 }];
  XLSX.utils.book_append_sheet(wb, ws3, '训练量与恢复参考');

  // Sheet 4: 安全提示与参考
  const safetyRows = [
    ['类别', '说明'],
    ...plan.adjustmentsApplied.map((a) => ['自动适配', a]),
    ...plan.validationIssues.map((i) => [i.severity === 'error' ? '安全拦截' : '注意事项', i.message]),
    ['通用安全原则', '发烧、急性扭伤或胸闷头晕时请立即停止训练；如存在慢病或旧伤请先咨询医生。'],
    ['参考标准', '世界卫生组织（WHO）身体活动指南、ACSM 抗阻与有氧训练建议、国家体育总局全民健身指南。'],
  ];
  const ws4 = XLSX.utils.aoa_to_sheet(safetyRows);
  ws4['!cols'] = [{ wch: 16 }, { wch: 68 }];
  XLSX.utils.book_append_sheet(wb, ws4, '安全提示与参考');

  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(out);
}

/**
 * Generates a clean CSV template that users can edit in Excel/Numbers and re-import.
 */
export function generatePlanCsvTemplate(): string {
  return [
    'day,sport,role,phase,exercise,sets,rep_guide,work_sec,rest_sec,unilateral,effort,cue',
    '周一,strength,foundation,warmup,动态髋肩关节活动,2,2 轮 × 90 秒,90,15,0,2–3 / 10,活动舒展不憋气',
    '周一,strength,foundation,main,杯式深蹲,4,4 组 × 10 次,45,90,0,6 / 10,膝盖对准脚尖，下放稳',
    '周一,strength,foundation,main,哑铃平板卧推,4,4 组 × 10 次,45,90,0,6 / 10,肩胛收紧不耸肩',
    '周一,strength,foundation,main,单臂哑铃划船,3,3 组 × 每侧 10 次,35,60,1,6 / 10,拉向髋部不借力',
    '周一,strength,foundation,cooldown,静态拉伸放松,2,每部位 30 秒,90,15,0,1–2 / 10,轻柔牵拉不弹震',
    '周三,running,volume,warmup,高抬腿走与摆腿,2,2 轮动态热身,90,15,0,2–3 / 10,轻快落地',
    '周三,running,volume,main,轻松有氧连续跑,1,连续 30 分钟,1800,0,0,4–5 / 10,能完整说出短句',
    '周三,running,volume,cooldown,小腿与大腿拉伸,1,5 分钟整理,300,0,0,1–2 / 10,缓慢呼吸降心率',
  ].join('\n');
}

function parseDayToIndex(raw: string): number {
  const s = raw.trim();
  const num = Number(s);
  if (num >= 1 && num <= 7) return Math.round(num);
  for (const [k, v] of Object.entries(DAY_LABELS)) {
    if (s.includes(v) || s.toLowerCase().includes(['', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'][Number(k)])) {
      return Number(k);
    }
  }
  return 1;
}

function mapSportText(raw: string): string {
  const s = raw.trim().toLowerCase();
  if (s.includes('hyrox')) return 'hyrox';
  if (s.includes('crossfit')) return 'crossfit';
  if (s.includes('跑') || s.includes('run')) return 'running';
  if (s.includes('篮') || s.includes('basket')) return 'basketball';
  if (s.includes('足') || s.includes('foot') || s.includes('soccer')) return 'football';
  if (s.includes('骑') || s.includes('cycl')) return 'cycling';
  if (s.includes('网') || s.includes('tennis')) return 'tennis';
  if (s.includes('羽') || s.includes('badminton')) return 'badminton';
  if (s.includes('徒') || s.includes('hik')) return 'hiking';
  return 'strength';
}

function mapPhaseText(raw: string): 'warmup' | 'main' | 'cooldown' {
  const s = raw.trim().toLowerCase();
  if (s.includes('热') || s.includes('warm')) return 'warmup';
  if (s.includes('拉') || s.includes('整') || s.includes('cool')) return 'cooldown';
  return 'main';
}

function rowsToRawPlan(rows: Array<Record<string, string>>, title: string) {
  const byDay = new Map<
    number,
    {
      dayIndex: number;
      sportId: string;
      role: string;
      drills: Array<Record<string, unknown>>;
    }
  >();

  for (const row of rows) {
    const dayStr = row.day || row['星期'] || '';
    const exercise = row.exercise || row['动作名称'] || '';
    if (!dayStr || !exercise) continue;

    const dayIndex = parseDayToIndex(dayStr);
    const sportId = mapSportText(row.sport || row['运动项目'] || 'strength');
    const roleRaw = (row.role || row['课次定位'] || 'foundation').toLowerCase();
    const role = roleRaw.includes('恢复') || roleRaw === 'recovery'
      ? 'recovery'
      : roleRaw.includes('爆发') || roleRaw === 'power'
        ? 'power'
        : roleRaw.includes('强度') || roleRaw === 'quality'
          ? 'quality'
          : roleRaw.includes('容量') || roleRaw === 'volume'
            ? 'volume'
            : 'foundation';

    const existing = byDay.get(dayIndex) ?? {
      dayIndex,
      sportId,
      role,
      drills: [],
    };

    const pickField = (keys: string[]): string | undefined => {
      for (const k of keys) {
        const val = row[k];
        if (val !== undefined && val !== null && String(val).trim() !== '') {
          return String(val).trim();
        }
      }
      return undefined;
    };

    const uniRaw = (pickField(['unilateral', '单双侧']) ?? '').toLowerCase();
    const unilateral = uniRaw === '1' || uniRaw === 'true' || uniRaw.includes('单侧');
    const setsRaw = pickField(['sets', '组数']);
    const workSecRaw = pickField(['work_sec', '单组秒数']);
    const restSecRaw = pickField(['rest_sec', '组间休息(秒)']);
    const setsVal = Math.max(1, Math.round(parseFiniteNumber(setsRaw, 3)));

    existing.drills.push({
      nameZh: exercise,
      phase: mapPhaseText(pickField(['phase', '环节']) ?? 'main'),
      sets: setsVal,
      repGuide: pickField(['rep_guide', '次数/时长']) ?? `${setsVal} 组`,
      workSecPerSet: Math.max(15, Math.round(parseFiniteNumber(workSecRaw, 45))),
      restSecBetweenSets: Math.max(0, Math.round(parseFiniteNumber(restSecRaw, 60))),
      unilateral,
      effortGuide: pickField(['effort', '费力程度']) ?? '5–6 / 10',
      cue: pickField(['cue', '动作要点']) ?? '控制节奏，保持呼吸',
    });

    byDay.set(dayIndex, existing);
  }

  const sessions = [...byDay.values()]
    .sort((a, b) => a.dayIndex - b.dayIndex)
    .map((s) => ({
      ...s,
      title: `${DAY_LABELS[s.dayIndex]} · ${SPORT_MAP[s.sportId as keyof typeof SPORT_MAP]?.nameZh ?? s.sportId}`,
    }));

  return { title, cycleWeeks: 4, sessions };
}

export function parsePlanFromCsv(
  text: string,
  fileName: string,
  profile: AthleteProfile,
  recentPainAreas: string[] = []
): TrainingPlanVersion {
  const parsedRows = parseCsvRows(text);
  if (parsedRows.length < 2) {
    throw new Error('CSV 课表至少需要表头和一行动作。');
  }
  const headers = parsedRows[0].map((h) => h.trim());
  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < parsedRows.length; i++) {
    const cols = parsedRows[i];
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = (cols[idx] ?? '').trim();
    });
    rows.push(obj);
  }
  const rawPlan = rowsToRawPlan(rows, `导入课表：${fileName.replace(/\.csv$/i, '')}`);
  return normalizeAndValidateImportedPlan(rawPlan, profile, recentPainAreas, 'imported');
}

export function parsePlanFromXlsx(
  buffer: ArrayBuffer,
  fileName: string,
  profile: AthleteProfile,
  recentPainAreas: string[] = []
): TrainingPlanVersion {
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName =
    wb.SheetNames.find((n) => n.includes('课表') || n.toLowerCase().includes('plan')) ??
    wb.SheetNames[0];
  if (!sheetName) {
    throw new Error('Excel 文件中未找到可读工作表。');
  }
  const sheet = wb.Sheets[sheetName];
  const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  const strRows = jsonRows.map((r) => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(r)) {
      out[k.trim()] = String(v ?? '').trim();
    }
    return out;
  });
  const rawPlan = rowsToRawPlan(strRows, `导入 Excel：${fileName.replace(/\.xlsx?$/i, '')}`);
  return normalizeAndValidateImportedPlan(rawPlan, profile, recentPainAreas, 'imported');
}
