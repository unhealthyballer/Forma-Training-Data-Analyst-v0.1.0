'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Dumbbell,
  FileSpreadsheet,
  FileUp,
  History,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '@/components/app-context';
import { useLocale } from '@/components/locale-provider';
import { SPORT_CATALOG, SPORT_MAP, type CoreSportId } from '@/types/health';
import type { ExercisePhase, SessionRole, TrainingPlanVersion } from '@/types/plan';
import { EXERCISE_LIBRARY } from '@/lib/plan/exercise-library';
import { generateTrainingPlan } from '@/lib/plan/generator';
import { validatePlan } from '@/lib/plan/validator';
import {
  buildPlanXlsxBytes,
  exportPlanToIcs,
  generatePlanCsvTemplate,
  parsePlanFromCsv,
  parsePlanFromXlsx,
} from '@/lib/plan/exporters';
import {
  buildCopyableAgentPrompt,
  buildSanitizedAgentContext,
  callBrowserDirectAiCoach,
  parseAgentPlanJson,
} from '@/lib/plan/ai-coach';
import { loadAiSettings } from '@/lib/storage/ai-secrets';
import { cn } from '@/lib/utils';

type PlanTab = 'schedule' | 'import' | 'library' | 'history';

const PHASE_LABELS: Record<ExercisePhase, { zh: string; en: string }> = {
  warmup: { zh: '热身', en: 'Warm-up' },
  main: { zh: '主训练', en: 'Main Work' },
  cooldown: { zh: '拉伸放松', en: 'Cool-down' },
};

const SOURCE_LABELS: Record<TrainingPlanVersion['source'], { zh: string; en: string }> = {
  deterministic: { zh: '本地生成', en: 'Local Engine' },
  imported: { zh: '外部导入', en: 'Imported' },
  ai_adjusted: { zh: 'AI 调整', en: 'AI Adjusted' },
};

const ROLE_LABELS_EN: Record<SessionRole, string> = {
  foundation: 'Foundation',
  volume: 'Volume',
  quality: 'Quality / Tempo',
  power: 'Power / Speed',
  recovery: 'Recovery',
};

const DAY_LABELS_EN: Record<number, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
  7: 'Sun',
};

export default function PlanPage() {
  const {
    namespace,
    profile,
    readiness,
    hrPmc,
    feedbacks,
    plans,
    activePlan,
    savePlan,
    setActivePlan,
    deletePlan,
  } = useApp();
  const { isEn, tr, sportLabel } = useLocale();

  const [tab, setTab] = useState<PlanTab>('schedule');
  const [selectedSports, setSelectedSports] = useState<CoreSportId[]>(() =>
    profile.primarySports.slice(0, 3).length > 0
      ? profile.primarySports.slice(0, 3)
      : ['strength', 'running']
  );
  const [cycleWeeks, setCycleWeeks] = useState<4 | 8 | 12>(4);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Import Plan states
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [importPreview, setImportPreview] = useState<TrainingPlanVersion | null>(null);
  const [copiedContext, setCopiedContext] = useState(false);

  // AI Direct Modal states
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const aiAbortRef = useRef<AbortController | null>(null);

  // Exercise Library filters
  const [libSport, setLibSport] = useState<CoreSportId>('strength');
  const [libPhase, setLibPhase] = useState<ExercisePhase | 'all'>('all');
  const [libQuery, setLibQuery] = useState('');

  const recentPainAreas = useMemo(
    () => [...new Set(feedbacks.slice(0, 7).flatMap((f) => f.painAreas))],
    [feedbacks]
  );

  // Re-validate preview live against CURRENT profile, pain areas & namespace
  const liveImportIssues = useMemo(
    () => (importPreview ? validatePlan(importPreview, profile, recentPainAreas) : []),
    [importPreview, profile, recentPainAreas]
  );

  const importHasErrors = liveImportIssues.some((i) => i.severity === 'error');

  useEffect(() => {
    setImportPreview(null);
  }, [namespace]);

  const closeAiModal = () => {
    if (aiAbortRef.current) {
      aiAbortRef.current.abort();
      aiAbortRef.current = null;
    }
    setAiLoading(false);
    setAiModalOpen(false);
  };

  useEffect(() => {
    if (!aiModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAiModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [aiModalOpen]);

  useEffect(() => {
    return () => {
      aiAbortRef.current?.abort();
    };
  }, []);

  const showToast = (msg: string) => {
    setErrorMsg(null);
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const toggleSport = (id: CoreSportId) => {
    setSelectedSports((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((s) => s !== id) : prev;
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  const handleGenerate = async () => {
    setErrorMsg(null);
    const plan = generateTrainingPlan({
      profile,
      selectedSports,
      cycleWeeks,
      readiness,
      latestPmc: hrPmc.latest,
      recentFeedbacks: feedbacks,
    });
    await savePlan(plan);
    showToast(
      isEn
        ? `Generated "${plan.title}" and set as active plan`
        : `已生成「${plan.title}」并保存为最新版本`
    );
  };

  const handleExportIcs = () => {
    if (!activePlan) return;
    const ics = exportPlanToIcs(activePlan);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `forma-plan-${new Date().toISOString().slice(0, 10)}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(
      tr(
        '已导出日历文件（.ics），可直接导入 iPhone / Apple Watch 日历',
        'Exported calendar file (.ics) — ready for Apple / Google Calendar'
      )
    );
  };

  const handleExportXlsx = () => {
    if (!activePlan) return;
    const bytes = buildPlanXlsxBytes(activePlan);
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const blob = new Blob([ab], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `forma-plan-${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(tr('已导出 4 表 Excel 课表（.xlsx）', 'Exported 4-sheet Excel workbook (.xlsx)'));
  };

  const handleDownloadCsvTemplate = () => {
    const csv = generatePlanCsvTemplate();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'forma-plan-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (file: File) => {
    setErrorMsg(null);
    try {
      const lower = file.name.toLowerCase();
      let parsed: TrainingPlanVersion;
      if (lower.endsWith('.json')) {
        const txt = await file.text();
        parsed = parseAgentPlanJson(txt, profile, recentPainAreas, 'imported');
      } else if (lower.endsWith('.csv')) {
        const txt = await file.text();
        parsed = parsePlanFromCsv(txt, file.name, profile, recentPainAreas);
      } else if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        const buf = await file.arrayBuffer();
        parsed = parsePlanFromXlsx(buf, file.name, profile, recentPainAreas);
      } else {
        throw new Error(
          tr(
            '仅支持 .json、.csv 或 .xlsx 格式的课表文件。',
            'Only .json, .csv, or .xlsx plan files are supported.'
          )
        );
      }
      setImportPreview(parsed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('导入解析失败', 'Failed to parse plan'));
    }
  };

  const handleParsePastedJson = () => {
    setErrorMsg(null);
    try {
      const parsed = parseAgentPlanJson(pasteText, profile, recentPainAreas, 'imported');
      setImportPreview(parsed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('JSON 解析失败', 'Failed to parse JSON'));
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview) return;
    const freshIssues = validatePlan(importPreview, profile, recentPainAreas);
    if (freshIssues.some((i) => i.severity === 'error')) {
      setErrorMsg(
        tr(
          '当前档案或安全设置下该计划存在医疗/结构错误，已阻止启用。',
          'Activation blocked: plan has medical or structural errors under your current profile.'
        )
      );
      return;
    }
    await savePlan({
      ...importPreview,
      namespace,
      validationIssues: freshIssues,
    });
    setImportPreview(null);
    setPasteText('');
    setTab('schedule');
    showToast(
      isEn
        ? `Imported "${importPreview.title}" and set as active plan`
        : `已导入计划「${importPreview.title}」并设为当前计划`
    );
  };

  const sanitizedContext = useMemo(
    () => buildSanitizedAgentContext(profile, readiness, hrPmc.latest, feedbacks, activePlan),
    [profile, readiness, hrPmc.latest, feedbacks, activePlan]
  );

  const handleCopyAgentContext = async () => {
    const prompt = buildCopyableAgentPrompt(sanitizedContext);
    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedContext(true);
      setTimeout(() => setCopiedContext(false), 2400);
      showToast(
        tr(
          '已复制脱敏近况与课表模板，可直接发给你的任意 Agent / AI',
          'Copied sanitized training context & JSON schema — paste into any AI / Agent'
        )
      );
    } catch {
      setErrorMsg(
        tr('浏览器未授权剪贴板，请手动复制。', 'Clipboard permission denied — please copy manually.')
      );
    }
  };

  const handleDirectAiAdjust = async () => {
    setErrorMsg(null);
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    setAiLoading(true);
    try {
      const settings = loadAiSettings();
      const plan = await callBrowserDirectAiCoach(
        settings,
        sanitizedContext,
        aiInstruction.trim() ||
          tr(
            '请结合我最近的状态，优化下周训练安排。',
            'Optimize next week training sessions based on my recent readiness and load.'
          ),
        profile,
        recentPainAreas,
        controller.signal
      );
      if (controller.signal.aborted) return;
      setImportPreview(plan);
      setAiModalOpen(false);
      setAiInstruction('');
      setTab('import');
      const hasErr = plan.validationIssues.some((i) => i.severity === 'error');
      showToast(
        hasErr
          ? tr(
              'AI 已返回草案，但存在安全校验错误，请在预览区检查后再处理',
              'AI draft returned with safety errors — review in the preview panel below'
            )
          : tr(
              'AI 已返回草案，请在下方核对校验结果后确认启用',
              'AI draft ready — review validation preview below before activating'
            )
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (controller.signal.aborted) return;
      setErrorMsg(err instanceof Error ? err.message : tr('AI 调用失败', 'AI request failed'));
    } finally {
      if (aiAbortRef.current === controller) {
        aiAbortRef.current = null;
      }
      setAiLoading(false);
    }
  };

  const filteredLibrary = useMemo(() => {
    const q = libQuery.trim().toLowerCase();
    return EXERCISE_LIBRARY.filter((e) => {
      if (e.sportId !== libSport) return false;
      if (libPhase !== 'all' && e.phase !== libPhase) return false;
      if (!q) return true;
      return e.nameZh.toLowerCase().includes(q) || e.cue.toLowerCase().includes(q);
    });
  }, [libSport, libPhase, libQuery]);

  const aiSettings = typeof window !== 'undefined' ? loadAiSettings() : null;

  return (
    <div className="space-y-5">
      {/* Header & Top Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-lg font-semibold tracking-tight flex items-center gap-2">
          <ClipboardList className="w-5 h-5 text-[var(--accent-brand)]" />
          {tr('训练计划', 'Training Plan')}
        </h1>

        {activePlan && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportIcs}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              <CalendarPlus className="w-3.5 h-3.5 text-[var(--accent-fitness)]" />{' '}
              {tr('导出日历 (.ics)', 'Export Calendar (.ics)')}
            </button>
            <button
              type="button"
              onClick={handleExportXlsx}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />{' '}
              {tr('导出 Excel', 'Export Excel')}
            </button>
            <button
              type="button"
              onClick={() => setAiModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[var(--accent-load)]/12 text-[var(--accent-load)] text-xs font-semibold hover:bg-[var(--accent-load)]/20 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" /> {tr('AI 微调', 'AI Adjust')}
            </button>
          </div>
        )}
      </div>

      {/* 4 Clean Sub-Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] pb-2">
        {[
          { key: 'schedule' as const, label: tr('本周课表', 'Weekly Schedule'), icon: ClipboardList },
          { key: 'import' as const, label: tr('导入计划', 'Import Plan'), icon: Upload },
          { key: 'library' as const, label: tr('10 项动作库', 'Exercise Library'), icon: Dumbbell },
          {
            key: 'history' as const,
            label: isEn ? `History (${plans.length})` : `历史版本 (${plans.length})`,
            icon: History,
          },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cn(
                'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer',
                tab === t.key
                  ? 'bg-[var(--accent-fitness)]/12 text-[var(--accent-fitness)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
              )}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {toast && (
        <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-500 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-sm text-rose-500 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* ==================== TAB 1: Weekly Schedule ==================== */}
      {tab === 'schedule' && (
        <div className="space-y-5">
          {/* Quick Generator Bar */}
          <section className="forma-card p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="text-sm font-medium text-[var(--text-secondary)]">
                  {tr('选择本周期 1–3 项运动', 'Select 1–3 Sports for This Cycle')}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SPORT_CATALOG.map((s) => {
                    const active = selectedSports.includes(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => toggleSport(s.id)}
                        className={cn(
                          'px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer flex items-center gap-1.5',
                          active
                            ? 'border-[var(--accent-fitness)] bg-[var(--accent-fitness)]/12 text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                        )}
                      >
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                        {isEn ? s.nameEn : s.nameZh}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <div className="inline-flex rounded-lg bg-[var(--bg-elevated)] p-0.5 text-xs">
                  {([4, 8, 12] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setCycleWeeks(w)}
                      className={cn(
                        'px-3 py-2 rounded-md font-medium cursor-pointer transition-colors',
                        cycleWeeks === w
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)]'
                      )}
                    >
                      {isEn ? `${w}W` : `${w} 周`}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => void handleGenerate()}
                  className="px-5 py-2.5 rounded-lg bg-[var(--accent-brand)] hover:opacity-90 text-white text-sm font-semibold cursor-pointer"
                >
                  {activePlan
                    ? tr('重新生成计划', 'Regenerate Plan')
                    : tr('生成我的计划', 'Generate My Plan')}
                </button>
              </div>
            </div>
          </section>

          {activePlan ? (
            <div className="space-y-5">
              {/* Plan Summary + Mesocycle Strip */}
              <section className="forma-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold">{activePlan.title}</h2>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                        {isEn
                          ? SOURCE_LABELS[activePlan.source].en
                          : SOURCE_LABELS[activePlan.source].zh}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
                      {isEn
                        ? `${activePlan.sessions.length} sessions · ~${activePlan.weeklyTargetMin} min / week`
                        : `本周共 ${activePlan.sessions.length} 课 · 合计约 ${activePlan.weeklyTargetMin} 分钟`}
                      {activePlan.readinessContext ? ` · ${activePlan.readinessContext}` : ''}
                    </div>
                  </div>
                </div>

                {activePlan.adjustmentsApplied.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {activePlan.adjustmentsApplied.map((adj, i) => (
                      <span
                        key={i}
                        className="text-xs px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-500"
                      >
                        {adj}
                      </span>
                    ))}
                  </div>
                )}

                {activePlan.validationIssues.length > 0 && (
                  <div className="space-y-1.5">
                    {activePlan.validationIssues.map((iss, i) => (
                      <div
                        key={i}
                        className={cn(
                          'text-xs px-3 py-2 rounded-lg flex items-center gap-2',
                          iss.severity === 'error'
                            ? 'bg-rose-500/10 text-rose-500'
                            : 'bg-amber-500/10 text-amber-500'
                        )}
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{iss.message}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* 4-Week Rolling Phase Preview */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {activePlan.mesocycle.slice(0, 4).map((wk) => (
                    <div key={wk.weekNumber} className="forma-card-elevated p-3 space-y-1">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>
                          {isEn
                            ? `Week ${wk.weekNumber} · ${wk.phaseLabel}`
                            : `第 ${wk.weekNumber} 周 · ${wk.phaseLabel}`}
                        </span>
                        <span className="tabular-nums text-[var(--accent-fitness)]">
                          {wk.volumeChangePct >= 0 ? `+${wk.volumeChangePct}%` : `${wk.volumeChangePct}%`}
                        </span>
                      </div>
                      <div className="text-xs text-[var(--text-muted)]">{wk.focusSummary}</div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Daily Session Cards */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {activePlan.sessions.map((session) => {
                  const sp = SPORT_MAP[session.sportId] ?? SPORT_MAP.other;
                  const phases: ExercisePhase[] = ['warmup', 'main', 'cooldown'];
                  return (
                    <article key={session.dayIndex} className="forma-card p-5 space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: sp.color }}
                            />
                            <h3 className="text-sm font-semibold">
                              {isEn
                                ? `${DAY_LABELS_EN[session.dayIndex] ?? session.dayLabel} · ${sportLabel(session.sportId)}`
                                : session.title}
                            </h3>
                          </div>
                          <div className="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
                            {isEn
                              ? `~${session.estimatedMin} min · Effort ${session.effortTarget}`
                              : `预计 ${session.estimatedMin} 分钟 · 费力程度 ${session.effortTarget}`}
                          </div>
                        </div>
                        <span className="text-xs px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)] shrink-0">
                          {isEn ? ROLE_LABELS_EN[session.role] : session.roleLabel}
                        </span>
                      </div>

                      <div className="space-y-3">
                        {phases.map((ph) => {
                          const list = session.drills.filter((d) => d.phase === ph);
                          if (list.length === 0) return null;
                          return (
                            <div key={ph} className="space-y-1.5">
                              <div className="text-xs font-semibold text-[var(--text-secondary)]">
                                {isEn ? PHASE_LABELS[ph].en : PHASE_LABELS[ph].zh}
                              </div>
                              <div className="space-y-1.5">
                                {list.map((d, idx) => (
                                  <div
                                    key={idx}
                                    className="forma-card-elevated px-3 py-2.5 space-y-1"
                                  >
                                    <div className="flex items-center justify-between gap-2 text-sm">
                                      <span className="font-medium text-[var(--text-primary)]">
                                        {d.nameZh}
                                      </span>
                                      <span className="text-xs tabular-nums text-[var(--accent-fitness)] shrink-0">
                                        {d.repGuide}
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                                      <span>{d.cue}</span>
                                      <span className="tabular-nums shrink-0">
                                        {isEn
                                          ? `Rest ${d.restSecBetweenSets}s · ~${d.estimatedMin}m`
                                          : `组休 ${d.restSecBetweenSets}s · 约 ${d.estimatedMin}m`}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="forma-card p-10 text-center space-y-3">
              <div className="text-base font-semibold">
                {tr('还没有生成本周训练计划', 'No active training plan yet')}
              </div>
              <p className="text-sm text-[var(--text-secondary)]">
                {tr(
                  '在上方选好 1–3 项运动后点击「生成我的计划」，或前往「导入计划」直接导入已有课表。',
                  'Pick 1–3 sports above and click "Generate My Plan", or open "Import Plan" to bring your own schedule.'
                )}
              </p>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 2: Import Plan ==================== */}
      {tab === 'import' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Panel A: File Upload (.json / .csv / .xlsx) */}
            <section className="forma-card p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">{tr('上传课表文件', 'Upload Plan File')}</h2>
                <button
                  type="button"
                  onClick={handleDownloadCsvTemplate}
                  className="inline-flex items-center gap-1 text-xs text-[var(--accent-fitness)] hover:underline cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> {tr('下载 CSV 模板', 'Download CSV Template')}
                </button>
              </div>

              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleImportFile(f);
                }}
                onClick={() => fileInputRef.current?.click()}
                className="border-2 border-dashed border-[var(--border-strong)] hover:border-[var(--accent-brand)] rounded-xl p-8 text-center bg-[var(--bg-subtle)] cursor-pointer space-y-2 transition-colors"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.csv,.xlsx,.xls"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImportFile(f);
                    e.target.value = '';
                  }}
                />
                <FileUp className="w-8 h-8 mx-auto text-[var(--accent-brand)]" />
                <div className="text-sm font-medium">
                  {tr('拖拽课表文件到这里，或点击选择', 'Drop a plan file here, or click to browse')}
                </div>
                <div className="text-xs text-[var(--text-muted)]">
                  {tr(
                    '支持 .json / .csv / .xlsx（导入前自动做时长与安全校验）',
                    'Supports .json / .csv / .xlsx with automatic duration & safety validation'
                  )}
                </div>
              </div>
            </section>

            {/* Panel B: Agent Context Copy & JSON Paste */}
            <section className="forma-card p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">
                  {tr('粘贴 JSON 或联动自己的 Agent', 'Paste JSON or Bring Your Own Agent')}
                </h2>
                <button
                  type="button"
                  onClick={() => void handleCopyAgentContext()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--border-subtle)] text-xs font-medium cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copiedContext
                    ? tr('已复制', 'Copied')
                    : tr('复制近况给我的 Agent', 'Copy Context for My Agent')}
                </button>
              </div>

              <textarea
                rows={6}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={tr(
                  '把 ChatGPT / Claude / Codex / 自建 Agent 生成的课表 JSON 粘贴在这里…',
                  'Paste plan JSON generated by ChatGPT / Claude / Codex / your own Agent…'
                )}
                className="forma-input w-full text-xs font-mono resize-y"
              />

              <button
                type="button"
                onClick={handleParsePastedJson}
                className="w-full py-2.5 rounded-lg bg-[var(--accent-fitness)] hover:opacity-90 text-white text-sm font-semibold cursor-pointer"
              >
                {tr('解析并校验课表', 'Parse & Validate Plan')}
              </button>
            </section>
          </div>

          {/* Live Validation Preview before Confirming Import */}
          {importPreview && (
            <section className="forma-card p-5 space-y-4 border-[var(--accent-brand)]/40">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold">
                    {tr('导入校验预览：', 'Validation Preview: ')}
                    {importPreview.title}
                  </h3>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5 tabular-nums">
                    {isEn
                      ? `${importPreview.sessions.length} sessions · ~${importPreview.weeklyTargetMin} min total`
                      : `共识别 ${importPreview.sessions.length} 天训练 · 预计总时长 ${importPreview.weeklyTargetMin} 分钟`}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setImportPreview(null)}
                    className="px-3.5 py-2 rounded-lg bg-[var(--bg-elevated)] text-xs font-medium cursor-pointer"
                  >
                    {tr('取消', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={importHasErrors}
                    onClick={() => void handleConfirmImport()}
                    className="px-4 py-2 rounded-lg bg-[var(--accent-brand)] text-white text-xs font-semibold cursor-pointer hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {tr('确认导入并设为当前计划', 'Confirm & Activate Plan')}
                  </button>
                </div>
              </div>

              {importHasErrors && (
                <div className="text-xs px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-500 font-medium">
                  {tr(
                    '存在医疗或结构错误，已阻止直接启用，请先修正后再导入。',
                    'Medical or structural errors found — activation is blocked until resolved.'
                  )}
                </div>
              )}

              {liveImportIssues.length > 0 ? (
                <div className="space-y-1.5">
                  {liveImportIssues.map((iss, idx) => (
                    <div
                      key={idx}
                      className={cn(
                        'text-xs px-3 py-2 rounded-lg flex items-center gap-2',
                        iss.severity === 'error'
                          ? 'bg-rose-500/10 text-rose-500'
                          : 'bg-amber-500/10 text-amber-500'
                      )}
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{iss.message}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs px-3 py-2 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    {tr(
                      '时长、伤病与连续高冲击校验全部通过。',
                      'Duration, injury, and consecutive high-impact safety checks all passed.'
                    )}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {importPreview.sessions.map((s) => (
                  <div key={s.dayIndex} className="forma-card-elevated p-3 space-y-1">
                    <div className="text-sm font-semibold">{s.title}</div>
                    <div className="text-xs text-[var(--text-muted)] tabular-nums">
                      {isEn
                        ? `${s.drills.length} drills · ~${s.estimatedMin} min`
                        : `${s.drills.length} 个动作 · 约 ${s.estimatedMin} 分钟`}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ==================== TAB 3: Exercise Library ==================== */}
      {tab === 'library' && (
        <div className="space-y-4">
          <div className="forma-card p-4 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {SPORT_CATALOG.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setLibSport(s.id)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer flex items-center gap-1.5',
                    libSport === s.id
                      ? 'border-[var(--accent-fitness)] bg-[var(--accent-fitness)]/12 text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                  )}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                  {isEn ? s.nameEn : s.nameZh}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={libQuery}
                  onChange={(e) => setLibQuery(e.target.value)}
                  placeholder={tr('搜索动作名称或要点…', 'Search exercise name or cue…')}
                  className="forma-input pl-8 py-1.5 text-xs w-full"
                />
              </div>
              <div className="inline-flex rounded-lg bg-[var(--bg-elevated)] p-0.5 text-xs">
                {(['all', 'warmup', 'main', 'cooldown'] as const).map((ph) => (
                  <button
                    key={ph}
                    type="button"
                    onClick={() => setLibPhase(ph)}
                    className={cn(
                      'px-2.5 py-1 rounded-md cursor-pointer',
                      libPhase === ph
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] font-medium'
                        : 'text-[var(--text-secondary)]'
                    )}
                  >
                    {ph === 'all' ? tr('全部', 'All') : isEn ? PHASE_LABELS[ph].en : PHASE_LABELS[ph].zh}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredLibrary.map((ex) => (
              <div key={ex.id} className="forma-card p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-sm">{ex.nameZh}</div>
                  <span className="text-xs px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-secondary)] shrink-0">
                    {isEn ? PHASE_LABELS[ex.phase].en : PHASE_LABELS[ex.phase].zh}
                  </span>
                </div>
                <div className="text-xs text-[var(--accent-fitness)] tabular-nums font-medium">
                  {isEn
                    ? `${ex.repGuide} · Rest ${ex.restSecBetweenSets}s · Effort ${ex.effortRange}`
                    : `${ex.repGuide} · 组休 ${ex.restSecBetweenSets}s · 费力 ${ex.effortRange}`}
                </div>
                <div className="text-xs text-[var(--text-secondary)]">{ex.cue}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== TAB 4: History ==================== */}
      {tab === 'history' && (
        <section className="forma-card p-5 space-y-3">
          {plans.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--text-muted)]">
              {tr('暂无历史计划版本', 'No saved plan versions yet')}
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {plans.map((p) => {
                const isActive = activePlan?.id === p.id;
                return (
                  <div
                    key={p.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold">{p.title}</span>
                        <span className="text-xs px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                          {isEn ? SOURCE_LABELS[p.source].en : SOURCE_LABELS[p.source].zh}
                        </span>
                        {isActive && (
                          <span className="text-xs px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 font-medium">
                            {tr('当前使用', 'Active')}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-muted)] tabular-nums">
                        {p.createdAt.slice(0, 16).replace('T', ' ')} ·{' '}
                        {isEn
                          ? `${p.sessions.length} sessions · ~${p.weeklyTargetMin} min`
                          : `${p.sessions.length} 课 · 约 ${p.weeklyTargetMin} 分钟`}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => {
                            void setActivePlan(p.id);
                            showToast(
                              isEn
                                ? `Switched to "${p.title}" (check-in history untouched)`
                                : `已切换至「${p.title}」（不影响已打卡记录）`
                            );
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--border-subtle)] text-xs font-medium cursor-pointer"
                        >
                          {tr('恢复此版本', 'Activate')}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            window.confirm(
                              isEn
                                ? `Delete plan "${p.title}"? (Your workout logs will not be deleted.)`
                                : `确认删除计划「${p.title}」吗？（不会删除你的训练打卡记录）`
                            )
                          ) {
                            void deletePlan(p.id);
                          }
                        }}
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        aria-label={tr('删除计划版本', 'Delete plan version')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* AI Direct Adjustment Modal */}
      {aiModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          onClick={closeAiModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={tr('AI 按近况微调课表', 'AI Plan Adjustment')}
            className="w-full max-w-lg forma-card p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold">
              {tr('AI 按近况微调课表', 'Adjust Plan with Your AI Endpoint')}
            </h3>
            <input
              type="text"
              value={aiInstruction}
              onChange={(e) => setAiInstruction(e.target.value)}
              placeholder={tr(
                '例如：周四临时去打 2 小时篮球，帮我把腿部训练错开',
                'e.g. Playing 2h basketball on Thursday, please move heavy leg day'
              )}
              className="forma-input w-full text-sm"
            />
            <div className="space-y-1">
              <div className="text-xs text-[var(--text-secondary)]">
                {tr('即将发送至：', 'Endpoint: ')}
                {aiSettings?.baseUrl ||
                  tr(
                    '未配置（请先去「档案与设置 → AI 接口」填写）',
                    'Not configured (set up in Settings → AI / Agent API)'
                  )}
              </div>
              <pre className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[11px] max-h-40 overflow-auto text-[var(--text-muted)]">
                {JSON.stringify(sanitizedContext, null, 2)}
              </pre>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeAiModal}
                className="px-4 py-2 rounded-lg bg-[var(--bg-elevated)] text-xs font-medium cursor-pointer"
              >
                {tr('取消', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => void handleDirectAiAdjust()}
                className="px-4 py-2 rounded-lg bg-[var(--accent-brand)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {aiLoading
                  ? tr('正在生成并校验…', 'Generating & Validating…')
                  : tr('确认发送并微调', 'Send & Preview Draft')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
