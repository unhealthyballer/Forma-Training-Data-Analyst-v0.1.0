import type { AthleteProfile, CoreSportId } from '@/types/health';
import {
  DAY_LABELS,
  SESSION_ROLE_LABELS,
  type InjuryTag,
  type PlanDrill,
  type PlanSession,
  type PlanValidationIssue,
  type SessionRole,
  type TrainingPlanVersion,
} from '@/types/plan';
import { EXERCISE_LIBRARY } from '@/lib/plan/exercise-library';
import { parseFiniteNumber } from '@/lib/parsers/csv-utils';
import { round1 } from '@/lib/utils';

const TRANSITION_SEC = 45;

/**
 * Accurate drill duration model:
 * sets * (unilateral ? 2 : 1) * workSecPerSet + max(0, sets - 1) * restSecBetweenSets + transitionSec
 */
export function estimateDrillMinutes(drill: {
  sets: number;
  workSecPerSet: number;
  restSecBetweenSets: number;
  unilateral: boolean;
}): number {
  const sets = Math.max(1, drill.sets);
  const workTotal = sets * (drill.unilateral ? 2 : 1) * Math.max(10, drill.workSecPerSet);
  const restTotal = Math.max(0, sets - 1) * Math.max(0, drill.restSecBetweenSets);
  return round1((workTotal + restTotal + TRANSITION_SEC) / 60);
}

export function estimateSessionMinutes(drills: PlanDrill[]): number {
  const sum = drills.reduce((acc, d) => acc + estimateDrillMinutes(d), 0);
  return Math.round(sum);
}

export function mapInjuryLabelsToTags(labels: string[]): InjuryTag[] {
  const tags = new Set<InjuryTag>();
  for (const raw of labels) {
    const s = raw.toLowerCase();
    if (s.includes('膝') || s.includes('knee')) tags.add('knee');
    if (s.includes('踝') || s.includes('足') || s.includes('ankle')) tags.add('ankle');
    if (s.includes('腰') || s.includes('背') || s.includes('back')) tags.add('lower_back');
    if (s.includes('腘') || s.includes('大腿后') || s.includes('髋') || s.includes('hamstring'))
      tags.add('hamstring');
    if (s.includes('肩') || s.includes('shoulder')) tags.add('shoulder');
    if (s.includes('肘') || s.includes('腕') || s.includes('wrist') || s.includes('elbow'))
      tags.add('wrist_elbow');
  }
  return [...tags];
}

const INJURY_TAG_ZH: Record<InjuryTag, string> = {
  knee: '膝盖',
  ankle: '脚踝/足底',
  lower_back: '腰背',
  hamstring: '大腿后侧/髋',
  shoulder: '肩膀',
  wrist_elbow: '手肘/手腕',
};

const VALID_SPORTS = new Set<CoreSportId>([
  'strength',
  'hyrox',
  'crossfit',
  'running',
  'basketball',
  'football',
  'cycling',
  'tennis',
  'badminton',
  'hiking',
]);

function inferFreeTextInjuries(nameZh: string): InjuryTag[] {
  const tags: InjuryTag[] = [];
  if (/深蹲|弓步|箭步|跳|折返|冲刺|跨步|登阶|跑步|滑步/.test(nameZh)) {
    tags.push('knee', 'ankle');
  }
  if (/硬拉|划船|摆荡|抓举|雪橇/.test(nameZh)) {
    tags.push('lower_back');
  }
  if (/卧推|推举|引体|挥拍|抛投|砸球/.test(nameZh)) {
    tags.push('shoulder', 'wrist_elbow');
  }
  return tags;
}

function hasHighEffortText(text: string): boolean {
  // Strip "/ 10" denominator so "3–4 / 10" is not misread as effort 10
  const cleaned = text.replace(/\/\s*10\b/g, ' ');
  const nums = cleaned.match(/\b(10|[5-9])\b/g);
  return Boolean(nums && nums.length > 0);
}

/**
 * Unified validator executed on EVERY plan source:
 * deterministic generator, imported JSON/CSV/XLSX, AI adjustment, and active plan display.
 */
export function validatePlan(
  plan: TrainingPlanVersion,
  profile: AthleteProfile,
  recentPainAreas: string[] = []
): PlanValidationIssue[] {
  const issues: PlanValidationIssue[] = [];
  const activeInjuryTags = new Set(
    mapInjuryLabelsToTags([...profile.injuries, ...recentPainAreas])
  );
  const exerciseById = new Map(EXERCISE_LIBRARY.map((e) => [e.id, e]));

  if (!plan.sessions || plan.sessions.length === 0) {
    issues.push({
      severity: 'error',
      code: 'EMPTY_PLAN',
      message: '计划中没有包含任何训练课次。',
    });
    return issues;
  }

  const sortedSessions = plan.sessions
    .filter((s): s is PlanSession => Boolean(s && typeof s === 'object'))
    .slice()
    .sort((a, b) => a.dayIndex - b.dayIndex);
  if (sortedSessions.length !== plan.sessions.length) {
    issues.push({
      severity: 'error',
      code: 'MALFORMED_SESSION',
      message: '计划中存在无效或损坏的课次数据。',
    });
  }
  const highImpactDaySet = new Set<number>();

  for (const session of sortedSessions) {
    if (!Array.isArray(session.drills) || session.drills.length === 0) {
      issues.push({
        severity: 'error',
        code: 'EMPTY_SESSION',
        dayIndex: session.dayIndex,
        message: `${session.dayLabel ?? `第 ${session.dayIndex} 天`}缺少具体训练动作。`,
      });
      continue;
    }

    const recomputedMin = estimateSessionMinutes(session.drills);
    if (session.targetMin > 0 && Math.abs(recomputedMin - session.targetMin) > 6) {
      issues.push({
        severity: 'warning',
        code: 'DURATION_MISMATCH',
        dayIndex: session.dayIndex,
        message: `${session.dayLabel}实际估算约 ${recomputedMin} 分钟，与目标 ${session.targetMin} 分钟相差超过 6 分钟。`,
      });
    }

    const medicalLock = Boolean(
      profile.medicalFlags.acuteIllness || profile.medicalFlags.cardiovascular
    );
    if (medicalLock && hasHighEffortText(session.effortTarget)) {
      issues.push({
        severity: 'error',
        code: 'MEDICAL_SAFETY_LOCK',
        dayIndex: session.dayIndex,
        message: `${session.dayLabel}强度偏高（${session.effortTarget}）：当前已勾选生病/心血管风险，仅允许医疗确认后的极轻度恢复活动。`,
      });
    }

    if (profile.medicalFlags.betaBlocker && /bpm|心率|HR/i.test(session.effortTarget)) {
      issues.push({
        severity: 'warning',
        code: 'BETA_BLOCKER_HR',
        dayIndex: session.dayIndex,
        message: `${session.dayLabel}仍包含心率目标，服用降心率药物时请改用体感强度与说话测试。`,
      });
    }

    let sessionHasHighImpact = false;
    for (const d of session.drills) {
      if (!d || typeof d !== 'object') {
        issues.push({
          severity: 'error',
          code: 'MALFORMED_DRILL',
          dayIndex: session.dayIndex,
          message: `${session.dayLabel}包含无效动作条目。`,
        });
        continue;
      }
      const ref = d.exerciseId ? exerciseById.get(d.exerciseId) : undefined;
      const drillName = typeof d.nameZh === 'string' ? d.nameZh : '';
      // Trust safe substitution ONLY when exerciseId maps to a known drill AND nameZh matches its official lowImpactAltName
      const isLegitSubstitution = Boolean(
        d.substitutedFrom && ref?.lowImpactAltName && drillName === ref.lowImpactAltName
      );
      // NEVER skip free-text name checks just because a safe exerciseId was provided!
      const isValsalva = isLegitSubstitution
        ? Boolean(d.valsalvaRisk)
        : Boolean(
            d.valsalvaRisk ||
              ref?.valsalvaRisk ||
              /硬拉|深蹲|卧推|推举|雪橇/.test(drillName)
          );
      const isHighImpact = isLegitSubstitution
        ? Boolean(d.highImpactLower)
        : Boolean(
            d.highImpactLower ||
              ref?.highImpactLower ||
              /跳|冲刺|折返|波比|落地|间歇跑|变速跑/.test(drillName)
          );
      const contra: InjuryTag[] = isLegitSubstitution
        ? (d.contraindicatedInjuries ?? [])
        : [
            ...new Set([
              ...(d.contraindicatedInjuries ?? []),
              ...(ref?.contraindicatedInjuries ?? []),
              ...inferFreeTextInjuries(drillName),
            ]),
          ];

      if (d.phase === 'main' && isHighImpact) {
        sessionHasHighImpact = true;
      }

      if (medicalLock && (hasHighEffortText(d.effortGuide) || isValsalva || isHighImpact)) {
        issues.push({
          severity: 'error',
          code: 'MEDICAL_SAFETY_LOCK',
          dayIndex: session.dayIndex,
          message: `${session.dayLabel}的「${d.nameZh}」超出急性生病/心血管风险安全范围。`,
        });
      }

      if (profile.medicalFlags.hypertension && isValsalva) {
        issues.push({
          severity: 'error',
          code: 'HYPERTENSION_VALSALVA',
          dayIndex: session.dayIndex,
          message: `${session.dayLabel}的「${d.nameZh}」存在大重量憋气风险，不适合高血压人群。`,
        });
      }

      if (profile.medicalFlags.osteoarthritis && isHighImpact) {
        issues.push({
          severity: 'warning',
          code: 'OSTEOARTHRITIS_IMPACT',
          dayIndex: session.dayIndex,
          message: `${session.dayLabel}的「${d.nameZh}」冲击偏大，关节炎用户建议替换为低冲击动作。`,
        });
      }

      for (const tag of contra) {
        if (activeInjuryTags.has(tag)) {
          issues.push({
            severity: 'warning',
            code: 'INJURY_CONFLICT',
            dayIndex: session.dayIndex,
            message: `${session.dayLabel}的「${d.nameZh}」可能刺激你的${INJURY_TAG_ZH[tag]}，建议减量或替换为低冲击动作。`,
          });
          break;
        }
      }
    }

    if (sessionHasHighImpact) {
      highImpactDaySet.add(session.dayIndex);
    }
  }

  // Cross-day consecutive high-impact lower-body recovery check (including Sun 7 -> Mon 1 wrap!)
  const highImpactDays = [...highImpactDaySet].sort((a, b) => a - b);
  for (let i = 1; i < highImpactDays.length; i++) {
    if (highImpactDays[i] - highImpactDays[i - 1] === 1) {
      issues.push({
        severity: 'warning',
        code: 'CONSECUTIVE_HIGH_IMPACT',
        dayIndex: highImpactDays[i],
        message: `${DAY_LABELS[highImpactDays[i - 1]]}与${DAY_LABELS[highImpactDays[i]]}连续两天安排了高冲击下肢训练，建议错开一天以利恢复。`,
      });
    }
  }
  if (highImpactDaySet.has(7) && highImpactDaySet.has(1)) {
    issues.push({
      severity: 'warning',
      code: 'CONSECUTIVE_HIGH_IMPACT',
      dayIndex: 1,
      message: '周日与次周周一连续两天安排了高冲击下肢训练，建议错开一天以利恢复。',
    });
  }

  return issues;
}

/**
 * Normalizes any imported or AI-generated partial plan JSON into a strict TrainingPlanVersion
 * and runs validatePlan() so every source goes through the same safety/time contract.
 */
export function normalizeAndValidateImportedPlan(
  raw: Record<string, unknown>,
  profile: AthleteProfile,
  recentPainAreas: string[],
  source: 'imported' | 'ai_adjusted' = 'imported'
): TrainingPlanVersion {
  const rawSessions = Array.isArray(raw.sessions) ? raw.sessions.slice(0, 14) : [];
  const sessions: PlanSession[] = rawSessions.map((item, idx) => {
    const s = (item ?? {}) as Record<string, unknown>;
    const dayIndex = Math.max(1, Math.min(7, Math.round(parseFiniteNumber(s.dayIndex, idx + 1))));
    const sportCandidate = String(s.sportId ?? 'strength') as CoreSportId;
    const sportId: CoreSportId = VALID_SPORTS.has(sportCandidate) ? sportCandidate : 'strength';
    const roleCandidate = String(s.role ?? 'foundation') as SessionRole;
    const role: SessionRole =
      roleCandidate in SESSION_ROLE_LABELS ? roleCandidate : 'foundation';

    const rawDrills = Array.isArray(s.drills) ? s.drills.slice(0, 15) : [];
    const drills: PlanDrill[] = rawDrills.map((dItem) => {
      const d = (dItem ?? {}) as Record<string, unknown>;
      const sets = Math.max(1, Math.min(12, Math.round(parseFiniteNumber(d.sets, 3))));
      const workSecPerSet = Math.max(15, Math.min(3600, Math.round(parseFiniteNumber(d.workSecPerSet, 45))));
      const restSecBetweenSets = Math.max(0, Math.min(300, Math.round(parseFiniteNumber(d.restSecBetweenSets, 60))));
      const unilateral = Boolean(d.unilateral);
      const phaseRaw = String(d.phase ?? 'main');
      const phase =
        phaseRaw === 'warmup' || phaseRaw === 'cooldown' || phaseRaw === 'main'
          ? phaseRaw
          : 'main';
      const estimatedMin = estimateDrillMinutes({
        sets,
        workSecPerSet,
        restSecBetweenSets,
        unilateral,
      });

      return {
        exerciseId: typeof d.exerciseId === 'string' ? d.exerciseId : undefined,
        nameZh: String(d.nameZh ?? d.name ?? '未命名动作'),
        phase,
        sets,
        repGuide: String(d.repGuide ?? `${sets} 组`),
        workSecPerSet,
        restSecBetweenSets,
        unilateral,
        effortGuide: String(d.effortGuide ?? '5–6 / 10'),
        cue: String(d.cue ?? '动作平稳控制，保持呼吸'),
        estimatedMin,
        highImpactLower: typeof d.highImpactLower === 'boolean' ? d.highImpactLower : undefined,
        valsalvaRisk: typeof d.valsalvaRisk === 'boolean' ? d.valsalvaRisk : undefined,
      };
    });

    const estimatedMin = estimateSessionMinutes(drills);
    const targetMin = Number(s.targetMin) > 0 ? Math.round(Number(s.targetMin)) : estimatedMin;

    return {
      dayIndex,
      dayLabel: DAY_LABELS[dayIndex] ?? `第 ${dayIndex} 天`,
      sportId,
      role,
      roleLabel: SESSION_ROLE_LABELS[role],
      title: String(s.title ?? `${DAY_LABELS[dayIndex]}训练`),
      targetMin,
      estimatedMin,
      effortTarget: String(s.effortTarget ?? '5–6 / 10'),
      drills,
      notes: typeof s.notes === 'string' ? s.notes : undefined,
    };
  });

  const selectedSports = [...new Set(sessions.map((s) => s.sportId))];
  const cycleRaw = Number(raw.cycleWeeks);
  const cycleWeeks: 4 | 8 | 12 = cycleRaw === 8 || cycleRaw === 12 ? cycleRaw : 4;

  // Strictly sanitize mesocycle items so [null] or malformed objects can never crash UI/Excel export
  const rawMeso = Array.isArray(raw.mesocycle) ? raw.mesocycle : [];
  const sanitizedMeso = rawMeso
    .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === 'object'))
    .map((w, idx) => ({
      weekNumber: Math.max(1, Math.round(parseFiniteNumber(w.weekNumber, idx + 1))),
      phaseLabel: String(w.phaseLabel ?? '阶段训练'),
      volumeChangePct: Math.round(parseFiniteNumber(w.volumeChangePct, 0)),
      focusSummary: String(w.focusSummary ?? '稳步执行'),
    }));

  const plan: TrainingPlanVersion = {
    id: `plan_${source}_${Date.now()}`,
    namespace: 'personal',
    createdAt: new Date().toISOString(),
    source,
    title: String(raw.title ?? (source === 'ai_adjusted' ? 'AI 调整版周计划' : '导入的训练计划')),
    cycleWeeks,
    selectedSports: selectedSports.length > 0 ? selectedSports : ['strength'],
    goals: profile.goals && profile.goals.length > 0 ? profile.goals : [profile.primaryGoal],
    weeklyTargetMin: sessions.reduce((acc, s) => acc + s.estimatedMin, 0),
    adjustmentsApplied: Array.isArray(raw.adjustmentsApplied)
      ? raw.adjustmentsApplied.map(String)
      : [source === 'ai_adjusted' ? '由 AI / Agent 依据近况调整' : '外部导入并通过统一安全/时长校验'],
    mesocycle: sanitizedMeso.length > 0 ? sanitizedMeso : buildDefaultMesocycle(cycleWeeks),
    sessions,
    validationIssues: [],
    notes: typeof raw.notes === 'string' ? raw.notes : undefined,
  };

  plan.validationIssues = validatePlan(plan, profile, recentPainAreas);
  return plan;
}

export function buildDefaultMesocycle(cycleWeeks: 4 | 8 | 12) {
  const weeks = [];
  for (let w = 1; w <= cycleWeeks; w++) {
    const pos = ((w - 1) % 4) + 1;
    if (pos === 1) {
      weeks.push({
        weekNumber: w,
        phaseLabel: '基础适应',
        volumeChangePct: 0,
        focusSummary: '稳固动作质量，建立稳定节奏',
      });
    } else if (pos === 2) {
      weeks.push({
        weekNumber: w,
        phaseLabel: '逐步加量',
        volumeChangePct: 8,
        focusSummary: '先加训练量（+5–10%），保持动作不走样',
      });
    } else if (pos === 3) {
      weeks.push({
        weekNumber: w,
        phaseLabel: '质量提升',
        volumeChangePct: 12,
        focusSummary: '适度提高主训练强度或专项密度',
      });
    } else {
      weeks.push({
        weekNumber: w,
        phaseLabel: '主动减量',
        volumeChangePct: -25,
        focusSummary: '减量约 25%，清除累积疲劳迎接下一轮进阶',
      });
    }
  }
  return weeks;
}
