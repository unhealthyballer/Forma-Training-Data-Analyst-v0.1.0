import type {
  AiSettings,
  AthleteProfile,
  SessionFeedback,
} from '@/types/health';
import type { DailyLoadPoint } from '@/lib/analytics/load-model';
import type { ReadinessResult } from '@/lib/analytics/readiness';
import type { TrainingPlanVersion } from '@/types/plan';
import { normalizeAndValidateImportedPlan } from '@/lib/plan/validator';

export interface SanitizedAgentContext {
  athlete: {
    age: number;
    sex: string;
    heightCm: number;
    weightKg: number;
    trainingLevel: string;
    weeklyDays: number;
    sessionDurationMin: number;
    goals: string[];
    sports: string[];
    injuries: string[];
    medicalFlags: AthleteProfile['medicalFlags'];
  };
  recentState: {
    readinessScore: number | null;
    readinessBand: string;
    latestFitnessCtl: number | null;
    latestFatigueAtl: number | null;
    latestFormTsb: number | null;
    loadRatio7to28: number | null;
    recentPainAreas: string[];
    recentNotes: string[];
  };
  activePlanSummary?: {
    title: string;
    sessions: Array<{ dayIndex: number; sportId: string; role: string; estimatedMin: number }>;
  };
}

/**
 * Builds a strictly sanitized summary context (zero API keys, zero raw files, zero personal IDs).
 */
export function buildSanitizedAgentContext(
  profile: AthleteProfile,
  readiness: ReadinessResult,
  latestPmc: DailyLoadPoint | null,
  recentFeedbacks: SessionFeedback[],
  activePlan: TrainingPlanVersion | null
): SanitizedAgentContext {
  const recentPainAreas = [...new Set(recentFeedbacks.slice(0, 7).flatMap((f) => f.painAreas))];
  const recentNotes = recentFeedbacks
    .slice(0, 5)
    .map((f) => `${f.date} ${f.sportId} ${f.durationMin}m 费力${f.rpe}/10${f.notes ? ` (${f.notes})` : ''}`);

  return {
    athlete: {
      age: profile.age,
      sex: profile.sex,
      heightCm: profile.heightCm,
      weightKg: profile.weightKg,
      trainingLevel: profile.trainingLevel,
      weeklyDays: profile.weeklyDays,
      sessionDurationMin: profile.sessionDurationMin,
      goals: profile.goals && profile.goals.length > 0 ? profile.goals : [profile.primaryGoal],
      sports: profile.primarySports,
      injuries: profile.injuries,
      medicalFlags: profile.medicalFlags,
    },
    recentState: {
      readinessScore: readiness.compositeScore,
      readinessBand: readiness.bandLabelZh,
      latestFitnessCtl: latestPmc?.ctl ?? null,
      latestFatigueAtl: latestPmc?.atl ?? null,
      latestFormTsb: latestPmc?.tsb ?? null,
      loadRatio7to28: latestPmc?.ratio7to28 ?? null,
      recentPainAreas,
      recentNotes,
    },
    activePlanSummary: activePlan
      ? {
          title: activePlan.title,
          sessions: activePlan.sessions.map((s) => ({
            dayIndex: s.dayIndex,
            sportId: s.sportId,
            role: s.role,
            estimatedMin: s.estimatedMin,
          })),
        }
      : undefined,
  };
}

export function buildCopyableAgentPrompt(
  context: SanitizedAgentContext,
  userRequest?: string
): string {
  const schemaExample = {
    title: '4 周个性化训练计划',
    cycleWeeks: 4,
    adjustmentsApplied: ['已避开近期不适部位高冲击动作'],
    sessions: [
      {
        dayIndex: 1,
        sportId: 'strength',
        role: 'foundation',
        title: '周一 · 健身（动作基础）',
        targetMin: 60,
        effortTarget: '6 / 10',
        drills: [
          {
            nameZh: '动态髋肩关节活动',
            phase: 'warmup',
            sets: 2,
            repGuide: '2 轮 × 90 秒',
            workSecPerSet: 90,
            restSecBetweenSets: 15,
            unilateral: false,
            effortGuide: '2–3 / 10',
            cue: '动作舒展不憋气',
          },
          {
            nameZh: '杯式深蹲',
            phase: 'main',
            sets: 4,
            repGuide: '4 组 × 10 次',
            workSecPerSet: 45,
            restSecBetweenSets: 90,
            unilateral: false,
            effortGuide: '6–7 / 10',
            cue: '膝盖对准脚尖，控制下放',
          },
          {
            nameZh: '下肢静态拉伸',
            phase: 'cooldown',
            sets: 2,
            repGuide: '每部位 30 秒',
            workSecPerSet: 90,
            restSecBetweenSets: 15,
            unilateral: false,
            effortGuide: '1–2 / 10',
            cue: '轻柔牵拉不弹震',
          },
        ],
      },
    ],
  };

  return [
    '你是一名面向大众运动爱好者的运动训练教练，请根据以下脱敏近况，为我输出一份下周训练计划。',
    '硬性要求：',
    '1. 严格遵守我的伤病、疼痛和健康红线，不连续两天安排高冲击下肢训练；',
    '2. 每节课总时长控制在目标时长 ±5 分钟内（含热身、组数×单组秒数、组间休息和拉伸）；',
    '3. 只输出纯 JSON（不要加多余解释），字段严格匹配下方示例结构（sportId 仅限 strength/hyrox/crossfit/running/basketball/football/cycling/tennis/badminton/hiking，role 仅限 foundation/volume/quality/power/recovery）。',
    userRequest ? `\n我的额外需求：${userRequest}` : '',
    '\n【我的脱敏近况】',
    JSON.stringify(context, null, 2),
    '\n【输出 JSON 格式示例】',
    JSON.stringify(schemaExample, null, 2),
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Extracts and validates JSON returned by any external AI or user Agent (handles markdown fences).
 */
export function parseAgentPlanJson(
  text: string,
  profile: AthleteProfile,
  recentPainAreas: string[] = [],
  source: 'imported' | 'ai_adjusted' = 'imported'
): TrainingPlanVersion {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('请先粘贴计划 JSON 内容。');
  }
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('未在文本中找到有效的 JSON 对象（需包含 { ... }）。');
  }
  const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
  return normalizeAndValidateImportedPlan(parsed, profile, recentPainAreas, source);
}

/**
 * Browser-direct OpenAI-Compatible chat completion call (zero server proxy / zero SSRF).
 */
export async function callBrowserDirectAiCoach(
  settings: AiSettings,
  context: SanitizedAgentContext,
  userInstruction: string,
  profile: AthleteProfile,
  recentPainAreas: string[],
  externalSignal?: AbortSignal
): Promise<TrainingPlanVersion> {
  if (settings.provider === 'none') {
    throw new Error('当前 AI 接口处于「暂不启用」状态，请先在「档案与设置 → AI / Agent 接口」选择接口类型并保存。');
  }
  const baseUrl = settings.baseUrl.trim().replace(/\/+$/, '');
  if (!baseUrl) {
    throw new Error('请先在「档案与设置 → AI / Agent 接口」填写接口地址 (Base URL)。');
  }
  const isAllowedUrl =
    /^https:\/\//i.test(baseUrl) ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(baseUrl);
  if (!isAllowedUrl) {
    throw new Error('出于安全限制，接口地址仅支持 https:// 或本机 http://localhost / http://127.0.0.1。');
  }
  if (!settings.model.trim()) {
    throw new Error('请先填写模型或 Agent 名称。');
  }

  const endpoint = baseUrl.endsWith('/chat/completions')
    ? baseUrl
    : `${baseUrl}/chat/completions`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (settings.apiKey.trim()) {
    headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
  }
  if (settings.customHeadersJson.trim()) {
    try {
      const extra = JSON.parse(settings.customHeadersJson) as Record<string, string>;
      Object.assign(headers, extra);
    } catch {
      // ignore invalid custom header JSON
    }
  }

  const prompt = buildCopyableAgentPrompt(context, userInstruction);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 45000);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: settings.model.trim(),
        temperature: 0.4,
        messages: [
          { role: 'system', content: '你是专业且注重安全的运动训练教练，只返回严格合法的 JSON。' },
          { role: 'user', content: prompt },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`接口返回 ${res.status}：${errText.slice(0, 180) || res.statusText}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content ?? '';
    if (!content) {
      throw new Error('模型未返回有效文本内容。');
    }

    return parseAgentPlanJson(content, profile, recentPainAreas, 'ai_adjusted');
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error(externalSignal?.aborted ? '已取消 AI 调整请求。' : 'AI 接口请求超时（45 秒），请检查网络或接口地址。');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}
