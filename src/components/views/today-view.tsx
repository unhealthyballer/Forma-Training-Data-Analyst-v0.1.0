'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  HeartPulse,
  Moon,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '@/components/app-context';
import { useLocale } from '@/components/locale-provider';
import { InfoTooltip } from '@/components/ui/info-tooltip';
import {
  SPORT_CATALOG,
  SPORT_MAP,
  type CoreSportId,
  type SessionFeedback,
} from '@/types/health';
import type { ReadinessFactor, ReadinessResult } from '@/lib/analytics/readiness';
import { cn, formatDateISO, formatDurationMin, round1 } from '@/lib/utils';

const RPE_ANCHORS_ZH: Record<number, string> = {
  1: '很轻松',
  2: '轻松',
  3: '偏轻松',
  4: '适中',
  5: '有点累',
  6: '较累',
  7: '很累',
  8: '非常吃力',
  9: '接近极限',
  10: '力竭',
};

const RPE_ANCHORS_EN: Record<number, string> = {
  1: 'Very Easy',
  2: 'Easy',
  3: 'Light',
  4: 'Moderate',
  5: 'Somewhat Hard',
  6: 'Hard',
  7: 'Very Hard',
  8: 'Tough',
  9: 'Near Max',
  10: 'Max Effort',
};

// Keep canonical stored `value` consistent with validator injury matching while rendering localized label
const PAIN_AREAS: Array<{ value: string; labelZh: string; labelEn: string }> = [
  { value: '膝盖', labelZh: '膝盖', labelEn: 'Knee' },
  { value: '脚踝 / 足底', labelZh: '脚踝 / 足底', labelEn: 'Ankle / Foot' },
  { value: '腰背', labelZh: '腰背', labelEn: 'Lower Back' },
  { value: '大腿后侧', labelZh: '大腿后侧', labelEn: 'Hamstring' },
  { value: '肩膀', labelZh: '肩膀', labelEn: 'Shoulder' },
  { value: '手肘 / 手腕', labelZh: '手肘 / 手腕', labelEn: 'Elbow / Wrist' },
];

const BAND_LABEL_EN: Record<ReadinessResult['band'], string> = {
  prime: 'Prime',
  steady: 'Steady',
  caution: 'Caution',
  recover: 'Recover',
  building: 'Building',
};

const FACTOR_LABEL_EN: Record<ReadinessFactor['key'], string> = {
  hrv_sdnn: 'HRV (SDNN)',
  rhr: 'Resting HR',
  sleep: 'Sleep',
  subjective: 'Subjective Check-in',
  load_ratio: '7d / 28d Load Ratio',
};

const DAY_LABEL_EN: Record<number, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
  7: 'Sun',
};

function localizeReadinessSummary(readiness: ReadinessResult, isEn: boolean): string {
  if (!isEn) return readiness.summaryNote;
  if (readiness.status !== 'ready') {
    return 'Import watch records or log check-ins across at least 7 baseline days to unlock full readiness scoring.';
  }
  switch (readiness.band) {
    case 'prime':
      return 'Recovery markers look strong today — great window for quality work or progression.';
    case 'steady':
      return 'Readiness is balanced — proceed with your planned session at target effort.';
    case 'caution':
      return 'Mild fatigue signals detected — keep intensity controlled and prioritize form.';
    case 'recover':
      return 'High fatigue or low recovery detected — favor easy aerobic movement or rest today.';
    default:
      return 'Collecting personal baseline data.';
  }
}

function localizeDisplayText(text: string, isEn: boolean): string {
  if (!isEn) return text;
  return text
    .replace(/^常规\s*/, 'Normal ')
    .replace(/精(\d+)\s*眠(\d+)\s*压(\d+)\s*酸(\d+)/, 'E$1 S$2 St$3 So$4')
    .replace(/小时/g, 'h')
    .replace(/暂无数据/g, 'No data')
    .replace(/样本不足/g, 'Building');
}

function localizeFactorNote(f: ReadinessFactor, isEn: boolean): string {
  if (!isEn) return f.note;
  if (f.status === 'missing') return 'No recent sample';
  if (f.status === 'insufficient_baseline') return 'Needs ≥ 7 baseline days';
  if (f.signedContribution > 3) return 'Above personal baseline';
  if (f.signedContribution < -3) return 'Below personal baseline';
  return 'Within normal baseline band';
}

function ReadinessRing({
  score,
  band,
  bandLabel,
  ariaLabel,
}: {
  score: number | null;
  band: string;
  bandLabel: string;
  ariaLabel: string;
}) {
  const radius = 48;
  const circumference = 2 * Math.PI * radius;
  const pct = score != null ? Math.max(0, Math.min(100, score)) : 0;
  const dashOffset = circumference - (pct / 100) * circumference;

  const strokeColor =
    band === 'prime'
      ? '#10B981'
      : band === 'steady'
        ? '#3B82F6'
        : band === 'caution'
          ? '#F59E0B'
          : band === 'recover'
            ? '#EF4444'
            : '#64748B';

  return (
    <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
      <svg className="w-32 h-32 -rotate-90" viewBox="0 0 112 112" aria-label={ariaLabel}>
        <circle
          cx="56"
          cy="56"
          r={radius}
          fill="none"
          stroke="var(--border-subtle)"
          strokeWidth="8"
        />
        <circle
          cx="56"
          cy="56"
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-all duration-500"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-3xl font-bold tabular-nums text-[var(--text-primary)] leading-none">
          {score != null ? score : '—'}
        </span>
        <span className="text-xs font-medium text-[var(--text-secondary)] mt-1">
          {bandLabel}
        </span>
      </div>
    </div>
  );
}

export function TodayView() {
  const {
    loading,
    namespace,
    workouts,
    dailyMetrics,
    feedbacks,
    activePlan,
    hrPmc,
    srpePmc,
    readiness,
    saveFeedback,
    deleteFeedback,
  } = useApp();
  const { isEn, tr, sportLabel } = useLocale();

  const todayDate = useMemo(() => formatDateISO(new Date()), []);
  const [sportId, setSportId] = useState<CoreSportId>('strength');
  const [durationStr, setDurationStr] = useState('55');
  const [rpe, setRpe] = useState(6);
  const [mode, setMode] = useState<'practice' | 'assessment'>('practice');
  const [envDisturbance, setEnvDisturbance] = useState(false);
  const [painAreas, setPainAreas] = useState<string[]>([]);
  const [energy, setEnergy] = useState(4);
  const [sleepQual, setSleepQual] = useState(4);
  const [stress, setStress] = useState(2);
  const [soreness, setSoreness] = useState(2);
  const [notes, setNotes] = useState('');
  const [savedToast, setSavedToast] = useState(false);

  const parsedDur = Math.max(5, Math.min(360, Number(durationStr) || 55));

  const togglePain = (area: string) => {
    setPainAreas((prev) =>
      prev.includes(area) ? prev.filter((x) => x !== area) : [...prev, area]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fb: SessionFeedback = {
      id: `fb_${Date.now()}`,
      namespace,
      date: todayDate,
      createdAt: new Date().toISOString(),
      sportId,
      durationMin: parsedDur,
      rpe,
      srpeLoad: Math.round(parsedDur * rpe),
      completionPct: 100,
      mode,
      envDisturbance,
      painAreas,
      subjectiveEnergy: energy,
      subjectiveSleep: sleepQual,
      subjectiveStress: stress,
      subjectiveSoreness: soreness,
      notes: notes.trim() || undefined,
    };
    await saveFeedback(fb);
    setNotes('');
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2600);
  };

  const recent7Workouts = useMemo(() => workouts.slice(-7).reverse(), [workouts]);
  const latestDaily = dailyMetrics[dailyMetrics.length - 1];
  const latestHrPmc = hrPmc.latest;
  const latestSrpePmc = srpePmc.latest;
  const bandDisplay = isEn ? BAND_LABEL_EN[readiness.band] : readiness.bandLabelZh;
  const rpeAnchor = isEn ? RPE_ANCHORS_EN[rpe] : RPE_ANCHORS_ZH[rpe];

  const localizePainLabel = (val: string) => {
    const found = PAIN_AREAS.find((p) => p.value === val);
    if (!found) return val;
    return isEn ? found.labelEn : found.labelZh;
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-sm text-[var(--text-muted)]">
        {tr('正在加载本地数据…', 'Loading local data…')}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Compact Demo Banner */}
      {namespace === 'demo' && (
        <div className="forma-card p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-amber-500/30 bg-amber-500/5">
          <div className="flex items-center gap-2 text-sm">
            <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
            <span>
              {tr(
                '当前为 90 天示例数据，拖入你的手表导出文件即可本地分析。',
                'Exploring 90-day sample data. Drop your watch export to analyze your own records locally.'
              )}
            </span>
          </div>
          <Link
            href="/activities/"
            className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent-brand)] hover:underline shrink-0"
          >
            {tr('导入我的数据', 'Import My Data')} <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}

      {/* Empty Personal State */}
      {namespace === 'personal' && workouts.length === 0 && dailyMetrics.length === 0 && (
        <div className="forma-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold">
              {tr('还没有导入个人数据', 'No personal health data yet')}
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-1">
              {tr(
                '上传 Apple Health 导出包、Garmin / COROS 文件或 CSV 即可开始分析。',
                'Upload an Apple Health export.zip, Garmin/COROS .fit/.gpx/.tcx, or CSV to get started.'
              )}
            </p>
          </div>
          <Link
            href="/activities/"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--accent-brand)] text-white text-sm font-semibold shrink-0"
          >
            {tr('去导入数据', 'Import Data')} <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}

      {/* Top 4 KPI Cards — Clean & Scannable */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="forma-card p-4">
          <div className="text-xs text-[var(--text-secondary)] flex items-center justify-between gap-1">
            <span className="inline-flex items-center gap-1 flex-wrap">
              <span className="inline-flex items-center gap-1">
                {tr('体能基础', 'Fitness Base')}
                <InfoTooltip
                  label={tr('体能基础（42 天长期底子）', 'Fitness Base (42-day CTL)')}
                  align="left"
                  content={
                    isEn ? (
                      <>
                        Today = Yesterday + (Daily HR Load − Yesterday) ÷ 42.
                        <br />
                        Session HR Load sums weighted 5-zone minutes: Z1×1 + Z2×2 + Z3×3 + Z4×4 + Z5×5 (rest day = 0).
                      </>
                    ) : (
                      <>
                        今日 = 昨日 + (今日心率训练量 − 昨日) ÷ 42。
                        <br />
                        单次心率训练量按 5 个心率区间时长加权：Z1×1 + Z2×2 + Z3×3 + Z4×4 + Z5×5（休息日记为 0）。
                      </>
                    )
                  }
                />
              </span>
              <span className="text-[var(--text-muted)]">/</span>
              <span className="inline-flex items-center gap-1">
                {tr('近期疲劳', 'Fatigue')}
                <InfoTooltip
                  label={tr('近期疲劳（7 天短期累感）', 'Recent Fatigue (7-day ATL)')}
                  align="left"
                  content={
                    isEn ? (
                      <>
                        Today = Yesterday + (Daily HR Load − Yesterday) ÷ 7, reflecting short-term fatigue.
                        <br />
                        Form (Freshness) = Yesterday Fitness − Yesterday Fatigue.
                      </>
                    ) : (
                      <>
                        今日 = 昨日 + (今日心率训练量 − 昨日) ÷ 7，反映最近一周积攒的疲劳。
                        <br />
                        恢复状态 = 昨日体能基础 − 昨日近期疲劳。
                      </>
                    )
                  }
                />
              </span>
            </span>
            <Activity className="w-4 h-4 text-[var(--accent-fitness)] shrink-0" />
          </div>
          <div className="mt-2 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-bold text-[var(--accent-fitness)]">
              {latestHrPmc ? latestHrPmc.ctl : '—'}
            </span>
            <span className="text-xl font-semibold text-[var(--text-muted)]">/</span>
            <span className="text-2xl font-bold text-[var(--accent-fatigue)]">
              {latestHrPmc ? latestHrPmc.atl : '—'}
            </span>
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
            {tr('恢复状态：', 'Form: ')}
            {latestHrPmc ? `${latestHrPmc.tsb > 0 ? '+' : ''}${latestHrPmc.tsb}` : '—'}
          </div>
        </div>

        <div className="forma-card p-4">
          <div className="text-xs text-[var(--text-secondary)] flex items-center justify-between">
            <span className="inline-flex items-center gap-1">
              {tr('本周体感训练量', 'Weekly Effort Load')}
              <InfoTooltip
                label={tr('本周体感训练量', 'Weekly Effort Load (sRPE)')}
                align="right"
                content={
                  isEn ? (
                    <>
                      Sum of (Duration in minutes × Effort 1–10) across all sessions since Monday.
                      <br />
                      Uses manual check-ins first, falling back to native watch effort scores (kept separate from HR Load).
                    </>
                  ) : (
                    <>
                      本周一至今所有训练的「时长（分钟）× 费力程度（1–10 分）」之和。
                      <br />
                      优先采用手动打卡评分，未打卡时读取手表原生努力分（与心率训练量分开统计）。
                    </>
                  )
                }
              />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-[var(--accent-load)]">
            {srpePmc.weekly.length > 0
              ? `${Math.round(srpePmc.weekly[srpePmc.weekly.length - 1].totalLoad)}`
              : '—'}
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
            {tr('近一周增幅：', '7d / 28d Ratio: ')}
            {latestSrpePmc?.ratio7to28 != null
              ? `${latestSrpePmc.ratio7to28.toFixed(2)}×`
              : latestHrPmc?.ratio7to28 != null
                ? `${latestHrPmc.ratio7to28.toFixed(2)}×`
                : tr('积累中', 'Building')}
          </div>
        </div>

        <div className="forma-card p-4">
          <div className="text-xs text-[var(--text-secondary)] flex items-center justify-between">
            <span>{tr('心率变异性 (HRV)', 'HRV (SDNN)')}</span>
            <HeartPulse className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-2xl font-bold">
              {latestDaily?.hrvSdnnMs != null ? round1(latestDaily.hrvSdnnMs) : '—'}
            </span>
            <span className="text-xs text-[var(--text-muted)]">ms</span>
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
            {tr('静息心率：', 'Resting HR: ')}
            {latestDaily?.rhrBpm != null ? `${latestDaily.rhrBpm} bpm` : '—'}
          </div>
        </div>

        <div className="forma-card p-4">
          <div className="text-xs text-[var(--text-secondary)] flex items-center justify-between">
            <span>{tr('昨晚睡眠', 'Last Sleep')}</span>
            <Moon className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-2xl font-bold">
              {latestDaily?.sleepTotalMin != null ? round1(latestDaily.sleepTotalMin / 60) : '—'}
            </span>
            <span className="text-xs text-[var(--text-muted)]">{tr('小时', 'hrs')}</span>
          </div>
          <div className="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
            {latestDaily?.sleepDeepMin != null && latestDaily?.sleepRemMin != null
              ? isEn
                ? `Deep ${latestDaily.sleepDeepMin}m · REM ${latestDaily.sleepRemMin}m`
                : `深睡 ${latestDaily.sleepDeepMin}m · REM ${latestDaily.sleepRemMin}m`
              : tr('暂无分期', 'No stages')}
          </div>
        </div>
      </div>

      {/* Active Plan Today Shortcut */}
      {activePlan && activePlan.sessions.length > 0 && (() => {
        const jsDow = new Date().getDay();
        const todayIdx = jsDow === 0 ? 7 : jsDow;
        const todaySession =
          activePlan.sessions.find((s) => s.dayIndex === todayIdx) ??
          activePlan.sessions.find((s) => s.dayIndex > todayIdx) ??
          activePlan.sessions[0];
        return (
          <div className="forma-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs text-[var(--text-muted)]">
                {todaySession.dayIndex === todayIdx
                  ? tr('今日计划', "Today's Planned Session")
                  : isEn
                    ? `Next Planned Session (${DAY_LABEL_EN[todaySession.dayIndex] ?? todaySession.dayLabel})`
                    : `下一节计划（${todaySession.dayLabel}）`}
              </div>
              <div className="text-sm font-semibold">
                {isEn
                  ? `${sportLabel(todaySession.sportId)} · ~${todaySession.estimatedMin} min · Effort ${todaySession.effortTarget}`
                  : `${todaySession.title} · 约 ${todaySession.estimatedMin} 分钟 · 费力 ${todaySession.effortTarget}`}
              </div>
            </div>
            <Link
              href="/plan/"
              className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent-fitness)] hover:underline shrink-0"
            >
              {tr('查看完整课表', 'View Full Plan')} <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        );
      })()}

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Readiness Breakdown */}
        <section className="lg:col-span-7 forma-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-base font-semibold tracking-tight">
              {tr('今日身体状态', 'Daily Readiness')}
            </h1>
            <span className="text-xs px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)] tabular-nums">
              {tr('数据完整度', 'Data Coverage')} {readiness.dataCompletenessPct}%
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-xl bg-[var(--bg-elevated)]/70 border border-[var(--border-subtle)]">
            <ReadinessRing
              score={readiness.compositeScore}
              band={readiness.band}
              bandLabel={bandDisplay}
              ariaLabel={tr('今日状态环', 'Daily readiness ring')}
            />
            <div className="flex-1 space-y-1.5 text-center sm:text-left">
              <div className="text-base font-semibold text-[var(--text-primary)]">
                {readiness.status === 'ready'
                  ? isEn
                    ? `Readiness ${readiness.compositeScore} · ${bandDisplay}`
                    : `今日综合状态 ${readiness.compositeScore} 分 · ${bandDisplay}`
                  : tr('个人基线建立中', 'Building Personal Baseline')}
              </div>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                {localizeReadinessSummary(readiness, isEn)}
              </p>
            </div>
          </div>

          {/* Clean Factor Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)] text-left text-xs">
                  <th className="py-2 pr-3 font-medium">{tr('指标', 'Metric')}</th>
                  <th className="py-2 pr-3 font-medium">{tr('当前', 'Current')}</th>
                  <th className="py-2 pr-3 font-medium">{tr('近 28 天平时', '28d Baseline')}</th>
                  <th className="py-2 pr-3 font-medium text-right">{tr('加减分', 'Delta')}</th>
                  <th className="py-2 font-medium hidden sm:table-cell">{tr('说明', 'Note')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {readiness.factors.map((f) => (
                  <tr key={f.key}>
                    <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)] whitespace-nowrap">
                      {isEn ? FACTOR_LABEL_EN[f.key] : f.label}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums whitespace-nowrap">
                      {localizeDisplayText(f.currentDisplay, isEn)}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                      {localizeDisplayText(f.baselineDisplay, isEn)}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums font-semibold whitespace-nowrap">
                      {f.status === 'available' ? (
                        <span
                          className={cn(
                            f.signedContribution > 0
                              ? 'text-emerald-500'
                              : f.signedContribution < 0
                                ? 'text-rose-500'
                                : 'text-[var(--text-secondary)]'
                          )}
                        >
                          {f.signedContribution > 0
                            ? `+${f.signedContribution}`
                            : f.signedContribution}
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)] font-normal">—</span>
                      )}
                    </td>
                    <td className="py-2.5 text-xs text-[var(--text-secondary)] hidden sm:table-cell">
                      {localizeFactorNote(f, isEn)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right: 30s Post-Session Check-in */}
        <section className="lg:col-span-5 forma-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold tracking-tight">
              {tr('练后快速打卡', 'Quick Workout Check-in')}
            </h2>
            <span className="text-xs font-semibold tabular-nums px-2.5 py-1 rounded-md bg-[var(--accent-load)]/12 text-[var(--accent-load)]">
              {tr('体感分', 'sRPE')} {Math.round(parsedDur * rpe)}
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs">
                <span className="text-[var(--text-secondary)] font-medium">
                  {tr('运动项目', 'Sport')}
                </span>
                <select
                  value={sportId}
                  onChange={(e) => setSportId(e.target.value as CoreSportId)}
                  className="forma-input w-full"
                >
                  {SPORT_CATALOG.map((s) => (
                    <option key={s.id} value={s.id}>
                      {isEn ? s.nameEn : s.nameZh}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-[var(--text-secondary)] font-medium">
                  {tr('时长（分钟）', 'Duration (min)')}
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={5}
                  max={360}
                  value={durationStr}
                  onChange={(e) => setDurationStr(e.target.value)}
                  className="forma-input w-full tabular-nums"
                />
              </label>
            </div>

            {/* Effort Slider */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--text-secondary)] font-medium">
                  {tr('训练费力程度 (1–10 分)', 'Perceived Effort (1–10)')}
                </span>
                <span className="font-semibold tabular-nums text-[var(--accent-fitness)]">
                  {isEn ? `${rpe}/10 · ${rpeAnchor}` : `${rpe} 分 · ${rpeAnchor}`}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                step={1}
                value={rpe}
                onChange={(e) => setRpe(Number(e.target.value))}
                className="w-full accent-[var(--accent-fitness)] cursor-pointer"
              />
            </div>

            {/* Mode & Interference */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="inline-flex rounded-lg bg-[var(--bg-elevated)] p-0.5">
                <button
                  type="button"
                  onClick={() => setMode('practice')}
                  className={cn(
                    'px-2.5 py-1 rounded-md cursor-pointer transition-colors',
                    mode === 'practice'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-secondary)]'
                  )}
                >
                  {tr('日常训练', 'Practice')}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('assessment')}
                  className={cn(
                    'px-2.5 py-1 rounded-md cursor-pointer transition-colors',
                    mode === 'assessment'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-medium'
                      : 'text-[var(--text-secondary)]'
                  )}
                >
                  {tr('测试 / 比赛', 'Test / Race')}
                </button>
              </div>

              <label className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={envDisturbance}
                  onChange={(e) => setEnvDisturbance(e.target.checked)}
                  className="rounded accent-amber-500"
                />
                <span>{tr('高温 / 熬夜干扰', 'Heat / Poor Sleep')}</span>
              </label>
            </div>

            {/* 4 Quick Feeling Scores */}
            <div className="grid grid-cols-4 gap-2 text-center">
              {[
                { label: tr('精力', 'Energy'), val: energy, set: setEnergy },
                { label: tr('睡眠', 'Sleep'), val: sleepQual, set: setSleepQual },
                { label: tr('压力', 'Stress'), val: stress, set: setStress },
                { label: tr('酸痛', 'Soreness'), val: soreness, set: setSoreness },
              ].map((item) => (
                <label
                  key={item.label}
                  className="forma-card-elevated p-2 flex flex-col items-center gap-1 text-xs"
                >
                  <span className="text-[var(--text-muted)]">{item.label}</span>
                  <select
                    value={item.val}
                    onChange={(e) => item.set(Number(e.target.value))}
                    className="bg-transparent font-semibold text-sm tabular-nums text-[var(--text-primary)] outline-none cursor-pointer"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n} className="bg-[var(--bg-surface)]">
                        {n}/5
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>

            {/* Pain Area Chips */}
            <div className="space-y-1.5">
              <div className="text-xs text-[var(--text-secondary)] font-medium">
                {tr('不适部位（无则不选）', 'Sore / Pain Areas (optional)')}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PAIN_AREAS.map((area) => {
                  const selected = painAreas.includes(area.value);
                  return (
                    <button
                      key={area.value}
                      type="button"
                      onClick={() => togglePain(area.value)}
                      className={cn(
                        'px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer',
                        selected
                          ? 'bg-rose-500/15 border-rose-500/50 text-rose-500'
                          : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                      )}
                    >
                      {isEn ? area.labelEn : area.labelZh}
                    </button>
                  );
                })}
              </div>
              {painAreas.length > 0 && (
                <div className="flex items-center gap-1.5 text-xs text-rose-500 pt-0.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {tr(
                      '后续排课将自动避开该部位高冲击动作。',
                      'Future plans will automatically avoid high-impact drills for selected areas.'
                    )}
                  </span>
                </div>
              )}
            </div>

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={tr('可选备注（如：最后两组略累）', 'Optional notes (e.g., last 2 sets felt heavy)')}
              className="forma-input w-full text-sm"
            />

            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-[var(--accent-fitness)] hover:opacity-90 text-white text-sm font-semibold transition-opacity cursor-pointer flex items-center justify-center gap-2"
            >
              {savedToast ? (
                <>
                  <CheckCircle2 className="w-4 h-4" /> {tr('已保存今日打卡', 'Check-in Saved')}
                </>
              ) : (
                <span>{tr('保存打卡', 'Save Check-in')}</span>
              )}
            </button>
          </form>
        </section>
      </div>

      {/* Bottom 2-Column: Recent Workouts & Feedbacks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="forma-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{tr('最近 7 次训练', 'Recent 7 Workouts')}</h2>
            <Link href="/activities/" className="text-xs text-[var(--accent-fitness)] hover:underline">
              {tr('查看全部', 'View All')} ({workouts.length})
            </Link>
          </div>
          {recent7Workouts.length === 0 ? (
            <div className="text-sm text-[var(--text-muted)] py-6 text-center">
              {tr('暂无训练记录', 'No workouts yet')}
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {recent7Workouts.map((w) => {
                const sp = SPORT_MAP[w.sportId] ?? SPORT_MAP.other;
                return (
                  <div key={w.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: sp.color }}
                      />
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--text-primary)] truncate">
                          {sportLabel(w.sportId)} · {formatDurationMin(w.durationMin)}
                        </div>
                        <div className="text-xs text-[var(--text-muted)] tabular-nums">
                          {w.date}{' '}
                          {w.avgHr
                            ? isEn
                              ? `· Avg HR ${Math.round(w.avgHr)}`
                              : `· 均心率 ${Math.round(w.avgHr)}`
                            : ''}
                        </div>
                      </div>
                    </div>
                    <div className="text-right tabular-nums shrink-0 text-xs">
                      {w.hrLoad != null && (
                        <div className="font-semibold text-[var(--accent-fitness)]">
                          {tr('心率量', 'HR Load')} {w.hrLoad}
                        </div>
                      )}
                      {w.srpeLoad != null && (
                        <div className="text-[var(--accent-load)]">
                          {tr('体感分', 'sRPE')} {w.srpeLoad}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="forma-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{tr('近期打卡日志', 'Recent Check-ins')}</h2>
            <span className="text-xs text-[var(--text-muted)] tabular-nums">
              {isEn ? `${feedbacks.length} logs` : `${feedbacks.length} 条`}
            </span>
          </div>
          {feedbacks.length === 0 ? (
            <div className="text-sm text-[var(--text-muted)] py-6 text-center">
              {tr('暂无打卡记录', 'No check-ins yet')}
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] max-h-[280px] overflow-y-auto">
              {feedbacks.slice(0, 8).map((fb) => (
                <div key={fb.id} className="py-2.5 flex items-start justify-between gap-3 text-sm">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{sportLabel(fb.sportId)}</span>
                      <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                        {fb.durationMin}m · {tr('费力', 'Effort')} {fb.rpe}/10
                      </span>
                    </div>
                    <div className="text-xs text-[var(--text-muted)] tabular-nums">
                      {fb.date}
                      {fb.painAreas.length > 0
                        ? ` · ${tr('不适：', 'Pain: ')}${fb.painAreas
                            .map(localizePainLabel)
                            .join(isEn ? ', ' : '、')}`
                        : ''}
                      {fb.notes ? ` · ${fb.notes}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteFeedback(fb.id)}
                    aria-label={tr('删除打卡', 'Delete check-in')}
                    className="p-1 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-rose-500 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
