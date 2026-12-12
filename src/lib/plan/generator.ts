import {
  SPORT_MAP,
  type AthleteProfile,
  type CoreSportId,
  type SessionFeedback,
  type TrainingGoal,
  type TrainingLevel,
} from '@/types/health';
import type { DailyLoadPoint } from '@/lib/analytics/load-model';
import type { ReadinessResult } from '@/lib/analytics/readiness';
import {
  DAY_LABELS,
  SESSION_ROLE_LABELS,
  type ExerciseItem,
  type InjuryTag,
  type PlanDrill,
  type PlanSession,
  type SessionRole,
  type TrainingPlanVersion,
} from '@/types/plan';
import { getExercisesBySport } from '@/lib/plan/exercise-library';
import {
  buildDefaultMesocycle,
  estimateDrillMinutes,
  estimateSessionMinutes,
  mapInjuryLabelsToTags,
  validatePlan,
} from '@/lib/plan/validator';

const LEVEL_RANK: Record<TrainingLevel, number> = {
  beginner: 0,
  intermediate: 1,
  advanced: 2,
};

const GOAL_LABELS: Record<TrainingGoal, string> = {
  general_fitness: '综合体能',
  fat_loss: '减脂塑形',
  hypertrophy: '增肌',
  max_strength: '提升力量',
  endurance_performance: '有氧耐力',
  hyrox_race: 'HYROX 备赛',
  court_agility: '球场敏捷对抗',
};

/**
 * Evenly spaces N training days across Mon (1) .. Sun (7) to avoid back-to-back overload.
 */
function pickTrainingDays(weeklyDays: number): number[] {
  const clamped = Math.max(2, Math.min(6, Math.round(weeklyDays)));
  switch (clamped) {
    case 2:
      return [2, 5]; // Tue, Fri
    case 3:
      return [1, 3, 6]; // Mon, Wed, Sat
    case 4:
      return [1, 3, 5, 6]; // Mon, Wed, Fri, Sat (Sat kept low-impact if Fri is high-impact)
    case 5:
      return [1, 2, 4, 5, 6];
    default:
      return [1, 2, 3, 4, 5, 6];
  }
}

function pickSessionRoles(
  count: number,
  goals: TrainingGoal[],
  isDeload: boolean,
  isMedicalLock: boolean
): SessionRole[] {
  if (isMedicalLock) {
    return Array.from({ length: count }, () => 'recovery');
  }
  if (isDeload) {
    return Array.from({ length: count }, (_, i) => (i % 2 === 0 ? 'foundation' : 'recovery'));
  }

  const wantsPower = goals.some((g) => g === 'max_strength' || g === 'court_agility');
  const wantsEndurance = goals.some(
    (g) => g === 'endurance_performance' || g === 'hyrox_race' || g === 'fat_loss'
  );

  const pattern: SessionRole[] = wantsPower
    ? ['foundation', 'power', 'volume', 'quality', 'recovery', 'foundation']
    : wantsEndurance
      ? ['foundation', 'volume', 'quality', 'recovery', 'volume', 'foundation']
      : ['foundation', 'volume', 'quality', 'power', 'recovery', 'foundation'];

  return pattern.slice(0, count);
}

function buildDrillFromExercise(
  ex: ExerciseItem,
  setsOverride: number | null,
  role: SessionRole,
  useTalkTestOnly: boolean,
  injuryTags: Set<InjuryTag>,
  hypertension: boolean,
  osteoarthritis: boolean,
  substitutions: string[]
): PlanDrill {
  let nameZh = ex.nameZh;
  let substitutedFrom: string | undefined;
  let highImpactLower = ex.highImpactLower;
  let valsalvaRisk = ex.valsalvaRisk;
  let contra = ex.contraindicatedInjuries;

  const hasInjuryConflict = ex.contraindicatedInjuries.some((t) => injuryTags.has(t));
  const needsSwap =
    hasInjuryConflict ||
    (hypertension && ex.valsalvaRisk) ||
    (osteoarthritis && ex.highImpactLower);

  if (needsSwap && ex.lowImpactAltName) {
    substitutedFrom = ex.nameZh;
    nameZh = ex.lowImpactAltName;
    highImpactLower = false;
    valsalvaRisk = false;
    contra = [];
    substitutions.push(`已将「${ex.nameZh}」安全替换为「${nameZh}」`);
  }

  const sets = Math.max(1, setsOverride ?? ex.defaultSets);
  let effortGuide = ex.effortRange;
  if (ex.phase === 'main') {
    if (role === 'recovery') effortGuide = '3–4 / 10（轻松聊天）';
    else if (role === 'foundation') effortGuide = '5–6 / 10（动作标准优先）';
    else if (role === 'volume') effortGuide = '6–7 / 10（留 2–3 次余力）';
    else if (role === 'quality') effortGuide = '7–8 / 10（高质量完成）';
    else if (role === 'power') effortGuide = '6–7 / 10（发力干脆不力竭）';

    if (useTalkTestOnly) {
      effortGuide =
        role === 'recovery'
          ? '轻松：可流畅完整聊天（体感 3–4）'
          : role === 'quality' || role === 'power'
            ? '偏吃力：只能说短句（体感 7）'
            : '中等：能断续交谈（体感 5–6）';
    }
  }

  const repGuide =
    sets !== ex.defaultSets ? ex.repGuide.replace(/^\d+\s*[组轮]/, `${sets} 组`) : ex.repGuide;

  const estimatedMin = estimateDrillMinutes({
    sets,
    workSecPerSet: ex.workSecPerSet,
    restSecBetweenSets: ex.restSecBetweenSets,
    unilateral: ex.unilateral,
  });

  return {
    exerciseId: ex.id,
    nameZh,
    phase: ex.phase,
    sets,
    repGuide,
    workSecPerSet: ex.workSecPerSet,
    restSecBetweenSets: ex.restSecBetweenSets,
    unilateral: ex.unilateral,
    effortGuide,
    cue: ex.cue,
    estimatedMin,
    highImpactLower,
    valsalvaRisk,
    contraindicatedInjuries: contra,
    substitutedFrom,
  };
}

function selectMainExercisesForRole(
  pool: ExerciseItem[],
  role: SessionRole,
  level: TrainingLevel,
  avoidHighImpact: boolean
): ExerciseItem[] {
  const rank = LEVEL_RANK[level];
  let eligible = pool.filter((e) => e.phase === 'main' && LEVEL_RANK[e.minLevel] <= rank);
  if (eligible.length === 0) eligible = pool.filter((e) => e.phase === 'main');

  // If previous day was high-impact lower body, prefer non-high-impact drills first
  if (avoidHighImpact) {
    const lowImpact = eligible.filter((e) => !e.highImpactLower);
    if (lowImpact.length >= 2) {
      eligible = lowImpact;
    }
  }

  // Distinct role-based ordering so Easy / Quality / Power sessions pick genuinely different drills
  const scored = eligible.slice().sort((a, b) => {
    const score = (e: ExerciseItem) => {
      if (role === 'recovery') {
        return (e.highImpactLower ? -4 : 3) + (e.category === 'skill' || e.category === 'strength' ? 2 : 0);
      }
      if (role === 'power') {
        return e.category === 'power' ? 5 : e.category === 'strength' ? 3 : 1;
      }
      if (role === 'quality') {
        return e.category === 'conditioning' ? 5 : e.category === 'power' ? 4 : 2;
      }
      if (role === 'volume') {
        return e.category === 'strength' || e.category === 'conditioning' ? 4 : 2;
      }
      // foundation
      return e.category === 'skill' || e.category === 'strength' ? 4 : 1;
    };
    return score(b) - score(a);
  });

  // Running special rule: never mix long continuous run (workSec >= 900) with threshold/interval runs in same session
  if (scored[0]?.sportId === 'running') {
    const isLongRun = (e: ExerciseItem) => e.workSecPerSet >= 600;
    const picked: ExerciseItem[] = [];
    let hasLongCardio = false;
    for (const ex of scored) {
      if (isLongRun(ex)) {
        if (hasLongCardio) continue;
        hasLongCardio = true;
      }
      picked.push(ex);
    }
    return picked;
  }

  return scored;
}

export interface GeneratePlanOptions {
  profile: AthleteProfile;
  selectedSports: CoreSportId[];
  cycleWeeks: 4 | 8 | 12;
  readiness: ReadinessResult;
  latestPmc: DailyLoadPoint | null;
  recentFeedbacks: SessionFeedback[];
}

export function generateTrainingPlan(options: GeneratePlanOptions): TrainingPlanVersion {
  const { profile, cycleWeeks, readiness, latestPmc, recentFeedbacks } = options;
  const sports: CoreSportId[] =
    options.selectedSports.length > 0
      ? options.selectedSports.slice(0, 3)
      : profile.primarySports.slice(0, 2).length > 0
        ? profile.primarySports.slice(0, 2)
        : ['strength'];

  const goals = profile.goals && profile.goals.length > 0 ? profile.goals : [profile.primaryGoal];
  const recentPainAreas = recentFeedbacks.slice(0, 5).flatMap((f) => f.painAreas);
  const injuryTags = new Set(mapInjuryLabelsToTags([...profile.injuries, ...recentPainAreas]));
  const isMedicalLock = Boolean(
    profile.medicalFlags.acuteIllness || profile.medicalFlags.cardiovascular
  );
  const useTalkTestOnly = Boolean(profile.medicalFlags.betaBlocker);
  const hypertension = Boolean(profile.medicalFlags.hypertension);
  const osteoarthritis = Boolean(profile.medicalFlags.osteoarthritis);

  const needsDeload =
    !isMedicalLock &&
    ((readiness.compositeScore != null && readiness.compositeScore < 55) ||
      (latestPmc?.ratio7to28 != null && latestPmc.ratio7to28 > 1.45));

  const adjustments: string[] = [];
  if (isMedicalLock) {
    adjustments.push('已触发安全保护：当前存在生病或心血管提醒，仅安排轻度恢复活动并建议先咨询医生。');
  } else if (needsDeload) {
    adjustments.push('根据近期恢复状态或练量增幅，本周自动触发主动减量（约 -20%），以巩固状态。');
  }
  if (useTalkTestOnly) {
    adjustments.push('已启用降心率药物适配：全课表改用体感强度与说话测试，不依赖目标心率。');
  }
  if (hypertension) {
    adjustments.push('已启用高血压护栏：自动排除大重量憋气类动作。');
  }

  const days = pickTrainingDays(isMedicalLock ? Math.min(3, profile.weeklyDays) : profile.weeklyDays);
  const roles = pickSessionRoles(days.length, goals, needsDeload, isMedicalLock);

  const baseTargetMin = Math.max(
    25,
    Math.min(120, Math.round(profile.sessionDurationMin * (needsDeload ? 0.82 : 1)))
  );
  const effectiveTargetMin = isMedicalLock ? Math.min(30, baseTargetMin) : baseTargetMin;

  const sessions: PlanSession[] = [];
  const allSubstitutions = new Set<string>();
  let prevDayWasHighImpact = false;
  let prevDayIndex = -10;

  for (let i = 0; i < days.length; i++) {
    const dayIndex = days[i];
    const sportId = sports[i % sports.length];
    const role = roles[i];
    const isConsecutiveDay = dayIndex - prevDayIndex === 1;
    const avoidHighImpact = isConsecutiveDay && prevDayWasHighImpact;

    const pool = getExercisesBySport(sportId);
    const warmups = pool.filter((e) => e.phase === 'warmup');
    const cooldowns = pool.filter((e) => e.phase === 'cooldown');

    // When medical safety lock is active (acute illness / cardiovascular risk),
    // bypass heavy/high-impact exercise pools completely and output ONLY gentle recovery drills.
    if (isMedicalLock) {
      const gentleDrills: PlanDrill[] = [
        {
          nameZh: '极轻松散步与关节轻活动',
          phase: 'warmup',
          sets: 1,
          repGuide: '8 分钟轻松散步',
          workSecPerSet: 480,
          restSecBetweenSets: 0,
          unilateral: false,
          effortGuide: '1–2 / 10（极轻松）',
          cue: '无胸闷头晕或发热感，随时可停下休息',
          estimatedMin: 9,
          highImpactLower: false,
          valsalvaRisk: false,
          contraindicatedInjuries: [],
        },
        {
          nameZh: '低强度全身舒展（无负重）',
          phase: 'main',
          sets: 2,
          repGuide: '2 轮 × 4 分钟轻柔活动',
          workSecPerSet: 240,
          restSecBetweenSets: 60,
          unilateral: false,
          effortGuide: '2–3 / 10（轻松聊天）',
          cue: '禁止憋气与跳跃，任何不适立即停止',
          estimatedMin: 10,
          highImpactLower: false,
          valsalvaRisk: false,
          contraindicatedInjuries: [],
        },
        {
          nameZh: '缓慢腹式呼吸放松',
          phase: 'cooldown',
          sets: 1,
          repGuide: '5 分钟深呼吸',
          workSecPerSet: 300,
          restSecBetweenSets: 0,
          unilateral: false,
          effortGuide: '1 / 10',
          cue: '呼气长于吸气，恢复后经医生评估再逐步加量',
          estimatedMin: 6,
          highImpactLower: false,
          valsalvaRisk: false,
          contraindicatedInjuries: [],
        },
      ];
      const est = estimateSessionMinutes(gentleDrills);
      sessions.push({
        dayIndex,
        dayLabel: DAY_LABELS[dayIndex],
        sportId,
        role: 'recovery',
        roleLabel: SESSION_ROLE_LABELS.recovery,
        title: `${DAY_LABELS[dayIndex]} · 安全轻恢复（医疗确认前保护）`,
        targetMin: est,
        estimatedMin: est,
        effortTarget: '极轻松 1–3 / 10',
        drills: gentleDrills,
      });
      prevDayWasHighImpact = false;
      prevDayIndex = dayIndex;
      continue;
    }

    const mainCandidates = selectMainExercisesForRole(
      pool,
      role,
      profile.trainingLevel,
      avoidHighImpact
    );

    const drills: PlanDrill[] = [];
    const localSubs: string[] = [];

    // 1. Warmup (1–2 drills depending on target duration)
    const wuCount = effectiveTargetMin >= 45 ? Math.min(2, warmups.length) : 1;
    for (let w = 0; w < wuCount; w++) {
      if (warmups[w]) {
        drills.push(
          buildDrillFromExercise(
            warmups[w],
            null,
            role,
            useTalkTestOnly,
            injuryTags,
            hypertension,
            osteoarthritis,
            localSubs
          )
        );
      }
    }

    // 2. Cooldown (1–2 drills)
    const cdDrills: PlanDrill[] = [];
    const cdCount = effectiveTargetMin >= 45 ? Math.min(2, cooldowns.length) : 1;
    for (let c = 0; c < cdCount; c++) {
      if (cooldowns[c]) {
        cdDrills.push(
          buildDrillFromExercise(
            cooldowns[c],
            null,
            role,
            useTalkTestOnly,
            injuryTags,
            hypertension,
            osteoarthritis,
            localSubs
          )
        );
      }
    }

    const sessionTargetMin =
      role === 'recovery' ? Math.min(40, effectiveTargetMin) : effectiveTargetMin;

    const fixedMin =
      drills.reduce((a, d) => a + d.estimatedMin, 0) +
      cdDrills.reduce((a, d) => a + d.estimatedMin, 0);
    const mainBudgetMin = Math.max(12, sessionTargetMin - fixedMin);

    // 3. Time-Budget Solver for Main Drills (targets |estimated - target| <= 5 min)
    const mainDrills: PlanDrill[] = [];
    let usedMainMin = 0;
    const maxMainCount = isMedicalLock ? 2 : sessionTargetMin >= 55 ? 5 : 4;

    for (const ex of mainCandidates) {
      if (mainDrills.length >= maxMainCount) break;
      const drill = buildDrillFromExercise(
        ex,
        null,
        role,
        useTalkTestOnly,
        injuryTags,
        hypertension,
        osteoarthritis,
        localSubs
      );
      if (usedMainMin + drill.estimatedMin <= mainBudgetMin + 3 || mainDrills.length === 0) {
        mainDrills.push(drill);
        usedMainMin += drill.estimatedMin;
      }
    }

    // Fine-tune sets or continuous duration if total deviates by > 4 min from target
    let currentTotal = Math.round(fixedMin + usedMainMin);
    let safetyCounter = 0;
    while (Math.abs(currentTotal - sessionTargetMin) > 4 && mainDrills.length > 0 && safetyCounter < 24) {
      safetyCounter++;
      if (currentTotal < sessionTargetMin - 4) {
        // First check if an unused continuous cardio drill can be added scaled to remaining minutes
        const gapMin = sessionTargetMin - currentTotal;
        const unusedCardio = mainCandidates.find(
          (ex) => ex.workSecPerSet >= 600 && !mainDrills.some((m) => m.exerciseId === ex.id)
        );
        if (gapMin >= 10 && unusedCardio) {
          const scaledDrill = buildDrillFromExercise(
            unusedCardio,
            1,
            role,
            useTalkTestOnly,
            injuryTags,
            hypertension,
            osteoarthritis,
            localSubs
          );
          const fitMin = Math.max(10, Math.min(35, gapMin));
          scaledDrill.workSecPerSet = fitMin * 60;
          scaledDrill.repGuide = `连续 ${fitMin} 分钟`;
          scaledDrill.estimatedMin = estimateDrillMinutes(scaledDrill);
          mainDrills.push(scaledDrill);
        } else {
          const targetDrill =
            mainDrills.find((d) => d.workSecPerSet >= 600 && d.workSecPerSet < 3000) ??
            mainDrills.find((d) => d.sets < 6 && d.workSecPerSet < 600);
          if (!targetDrill) break;
          if (targetDrill.workSecPerSet >= 600) {
            targetDrill.workSecPerSet += 180;
            const mins = Math.round(targetDrill.workSecPerSet / 60);
            targetDrill.repGuide = `连续 ${mins} 分钟`;
          } else {
            targetDrill.sets += 1;
            targetDrill.repGuide = targetDrill.repGuide.replace(/^\d+\s*[组轮]/, `${targetDrill.sets} 组`);
          }
          targetDrill.estimatedMin = estimateDrillMinutes(targetDrill);
        }
      } else {
        // Trim 1 set or reduce continuous cardio by 3 min
        const targetDrill =
          mainDrills.find((d) => d.workSecPerSet >= 900) ??
          [...mainDrills].reverse().find((d) => d.sets > 2);
        if (!targetDrill) {
          if (mainDrills.length > 1) {
            mainDrills.pop();
          } else {
            break;
          }
        } else if (targetDrill.workSecPerSet >= 900) {
          targetDrill.workSecPerSet -= 180;
          const mins = Math.round(targetDrill.workSecPerSet / 60);
          targetDrill.repGuide = `连续 ${mins} 分钟`;
          targetDrill.estimatedMin = estimateDrillMinutes(targetDrill);
        } else {
          targetDrill.sets -= 1;
          targetDrill.repGuide = targetDrill.repGuide.replace(/^\d+\s*[组轮]/, `${targetDrill.sets} 组`);
          targetDrill.estimatedMin = estimateDrillMinutes(targetDrill);
        }
      }
      currentTotal = estimateSessionMinutes([...drills, ...mainDrills, ...cdDrills]);
    }

    const allSessionDrills = [...drills, ...mainDrills, ...cdDrills];
    const estimatedMin = estimateSessionMinutes(allSessionDrills);
    const hasHighImpact = mainDrills.some((d) => d.highImpactLower);

    for (const s of localSubs) allSubstitutions.add(s);

    const spName = SPORT_MAP[sportId]?.nameZh ?? sportId;
    const effortTarget = isMedicalLock
      ? '轻松 2–3 / 10'
      : useTalkTestOnly
        ? role === 'recovery'
          ? '轻松：可流畅聊天'
          : role === 'quality'
            ? '偏吃力：只能说短句'
            : '中等：能断续交谈'
        : role === 'recovery'
          ? '3–4 / 10'
          : role === 'foundation'
            ? '5–6 / 10'
            : role === 'volume'
              ? '6–7 / 10'
              : '7–8 / 10';

    sessions.push({
      dayIndex,
      dayLabel: DAY_LABELS[dayIndex],
      sportId,
      role,
      roleLabel: SESSION_ROLE_LABELS[role],
      title: `${DAY_LABELS[dayIndex]} · ${spName}（${SESSION_ROLE_LABELS[role]}）`,
      targetMin: sessionTargetMin,
      estimatedMin,
      effortTarget,
      drills: allSessionDrills,
    });

    prevDayWasHighImpact = hasHighImpact;
    prevDayIndex = dayIndex;
  }

  for (const s of [...allSubstitutions].slice(0, 4)) {
    adjustments.push(s);
  }

  const goalText = goals.map((g) => GOAL_LABELS[g] ?? g).join(' + ');
  const sportText = sports.map((s) => SPORT_MAP[s]?.nameZh ?? s).join(' / ');

  const plan: TrainingPlanVersion = {
    id: `plan_det_${Date.now()}`,
    namespace: 'personal',
    createdAt: new Date().toISOString(),
    source: 'deterministic',
    title: `${cycleWeeks} 周 · ${sportText}（${goalText}）`,
    cycleWeeks,
    selectedSports: sports,
    goals,
    weeklyTargetMin: sessions.reduce((acc, s) => acc + s.estimatedMin, 0),
    readinessContext:
      readiness.compositeScore != null
        ? `当前状态 ${readiness.compositeScore} 分（${readiness.bandLabelZh}）`
        : '基线建立中（按稳妥起点排课）',
    adjustmentsApplied: adjustments,
    mesocycle: buildDefaultMesocycle(cycleWeeks),
    sessions,
    validationIssues: [],
  };

  plan.validationIssues = validatePlan(plan, profile, recentPainAreas);
  return plan;
}
