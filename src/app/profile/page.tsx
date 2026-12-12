'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  ShieldCheck,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { useApp } from '@/components/app-context';
import { useLocale } from '@/components/locale-provider';
import {
  clearAiSettings,
  loadAiSettings,
  saveAiSettings,
} from '@/lib/storage/ai-secrets';
import {
  SPORT_CATALOG,
  type AiSettings,
  type AthleteProfile,
  type CoreSportId,
  type PersonalBackupPayload,
  type TrainingGoal,
  type TrainingLevel,
  type TrainingYears,
} from '@/types/health';
import { cn, round1 } from '@/lib/utils';

type TabKey = 'body' | 'safety' | 'privacy' | 'ai';

const GOALS: Array<{ id: TrainingGoal; labelZh: string; labelEn: string }> = [
  { id: 'general_fitness', labelZh: '提升综合体能', labelEn: 'General Fitness' },
  { id: 'fat_loss', labelZh: '减脂塑形', labelEn: 'Fat Loss & Conditioning' },
  { id: 'hypertrophy', labelZh: '增肌', labelEn: 'Muscle Gain' },
  { id: 'max_strength', labelZh: '提升力量', labelEn: 'Build Strength' },
  { id: 'endurance_performance', labelZh: '提升有氧耐力', labelEn: 'Aerobic Endurance' },
  { id: 'hyrox_race', labelZh: 'HYROX 备赛', labelEn: 'HYROX Race Prep' },
  { id: 'court_agility', labelZh: '提升球场对抗与敏捷', labelEn: 'Court Agility & Power' },
];

const TRAINING_YEARS_OPTIONS: Array<{
  id: TrainingYears;
  labelZh: string;
  labelEn: string;
  level: TrainingLevel;
}> = [
  { id: 'lt_6m', labelZh: '不到半年', labelEn: 'Under 6 months', level: 'beginner' },
  { id: '6m_1y', labelZh: '半年到 1 年', labelEn: '6 – 12 months', level: 'intermediate' },
  { id: '1y_3y', labelZh: '1 到 3 年', labelEn: '1 – 3 years', level: 'intermediate' },
  { id: '3y_plus', labelZh: '3 年以上', labelEn: '3+ years', level: 'advanced' },
];

const FREQUENCY_OPTIONS: Array<{ days: number; labelZh: string; labelEn: string }> = [
  { days: 2, labelZh: '每周 1–2 次', labelEn: '1–2 days / week' },
  { days: 3, labelZh: '每周 3 次', labelEn: '3 days / week' },
  { days: 4, labelZh: '每周 4 次', labelEn: '4 days / week' },
  { days: 5, labelZh: '每周 5 次', labelEn: '5 days / week' },
  { days: 6, labelZh: '每周 6–7 次', labelEn: '6–7 days / week' },
];

// Keep canonical stored Chinese values consistent with validator injury matching while rendering localized label
const INJURY_OPTIONS: Array<{ value: string; labelZh: string; labelEn: string }> = [
  { value: '膝盖不适', labelZh: '膝盖不适', labelEn: 'Knee Discomfort' },
  { value: '脚踝 / 足底不适', labelZh: '脚踝 / 足底不适', labelEn: 'Ankle / Foot Pain' },
  { value: '腰背不适', labelZh: '腰背不适', labelEn: 'Lower Back Pain' },
  { value: '大腿后侧拉伤史', labelZh: '大腿后侧拉伤史', labelEn: 'Hamstring Strain History' },
  { value: '肩膀不适', labelZh: '肩膀不适', labelEn: 'Shoulder Discomfort' },
  { value: '手肘 / 手腕不适', labelZh: '手肘 / 手腕不适', labelEn: 'Elbow / Wrist Pain' },
];

function inferTrainingYears(p: AthleteProfile): TrainingYears {
  if (p.trainingYears) return p.trainingYears;
  if (p.trainingLevel === 'beginner') return 'lt_6m';
  if (p.trainingLevel === 'advanced') return '3y_plus';
  return '1y_3y';
}

function inferGoals(p: AthleteProfile): TrainingGoal[] {
  if (p.goals && p.goals.length > 0) return p.goals;
  const list: TrainingGoal[] = [p.primaryGoal];
  if (p.secondaryGoal && p.secondaryGoal !== p.primaryGoal) list.push(p.secondaryGoal);
  return list;
}

function clampNum(raw: string, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || raw.trim() === '') return fallback;
  return Math.max(min, Math.min(max, n));
}

export default function ProfilePage() {
  const {
    namespace,
    setNamespace,
    profile,
    saveProfile,
    exportBackup,
    importBackup,
    wipePersonalData,
  } = useApp();
  const { isEn, tr } = useLocale();

  const [tab, setTab] = useState<TabKey>('body');
  const [draft, setDraft] = useState<AthleteProfile>(() => ({
    ...profile,
    trainingYears: inferTrainingYears(profile),
    goals: inferGoals(profile),
  }));

  const [ageStr, setAgeStr] = useState(String(profile.age));
  const [heightStr, setHeightStr] = useState(String(profile.heightCm));
  const [weightStr, setWeightStr] = useState(String(profile.weightKg));
  const [sessionMinStr, setSessionMinStr] = useState(String(profile.sessionDurationMin));

  const [aiDraft, setAiDraft] = useState<AiSettings>(loadAiSettings);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft({
      ...profile,
      trainingYears: inferTrainingYears(profile),
      goals: inferGoals(profile),
    });
    setAgeStr(String(profile.age));
    setHeightStr(String(profile.heightCm));
    setWeightStr(String(profile.weightKg));
    setSessionMinStr(String(profile.sessionDurationMin));
  }, [profile]);

  const showToast = (msg: string) => {
    setErrorMsg(null);
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const parsedHeight = Number(heightStr);
  const parsedWeight = Number(weightStr);
  const bmi =
    Number.isFinite(parsedHeight) &&
    parsedHeight >= 100 &&
    Number.isFinite(parsedWeight) &&
    parsedWeight >= 25
      ? round1(parsedWeight / (parsedHeight / 100) ** 2)
      : null;

  const selectedGoals = draft.goals && draft.goals.length > 0 ? draft.goals : [draft.primaryGoal];

  const toggleGoal = (id: TrainingGoal) => {
    setDraft((prev) => {
      const current = prev.goals && prev.goals.length > 0 ? prev.goals : [prev.primaryGoal];
      const exists = current.includes(id);
      const next = exists ? current.filter((g) => g !== id) : [...current, id];
      const safe = next.length > 0 ? next : [id];
      return {
        ...prev,
        goals: safe,
        primaryGoal: safe[0],
        secondaryGoal: safe[1],
      };
    });
  };

  const toggleSport = (id: CoreSportId) => {
    setDraft((prev) => {
      const exists = prev.primarySports.includes(id);
      const next = exists
        ? prev.primarySports.filter((s) => s !== id)
        : [...prev.primarySports, id];
      return { ...prev, primarySports: next.length > 0 ? next : [id] };
    });
  };

  const toggleInjury = (label: string) => {
    setDraft((prev) => ({
      ...prev,
      injuries: prev.injuries.includes(label)
        ? prev.injuries.filter((i) => i !== label)
        : [...prev.injuries, label],
    }));
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const age = Math.round(clampNum(ageStr, draft.age, 14, 95));
    const heightCm = round1(clampNum(heightStr, draft.heightCm, 120, 230));
    const weightKg = round1(clampNum(weightStr, draft.weightKg, 30, 200));
    const sessionDurationMin = Math.round(clampNum(sessionMinStr, draft.sessionDurationMin, 20, 150));

    const years = draft.trainingYears ?? '1y_3y';
    const matchedLevel =
      TRAINING_YEARS_OPTIONS.find((o) => o.id === years)?.level ?? 'intermediate';
    const goals = selectedGoals;

    const next: AthleteProfile = {
      ...draft,
      age,
      heightCm,
      weightKg,
      sessionDurationMin,
      trainingYears: years,
      trainingLevel: matchedLevel,
      goals,
      primaryGoal: goals[0],
      secondaryGoal: goals[1],
    };

    setAgeStr(String(age));
    setHeightStr(String(heightCm));
    setWeightStr(String(weightKg));
    setSessionMinStr(String(sessionDurationMin));
    await saveProfile(next);
    showToast(tr('个人档案已保存', 'Profile saved'));
  };

  const handleExportBackup = async () => {
    const payload = await exportBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `forma-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(
      tr('已导出个人备份（不含 API 密钥）', 'Personal backup exported (API keys excluded)')
    );
  };

  const handleImportBackup = async (file: File) => {
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt) as PersonalBackupPayload;
      await importBackup(parsed);
      showToast(tr('备份已恢复至「我的数据」', 'Backup restored into "My Data"'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : tr('备份恢复失败', 'Backup restore failed'));
    }
  };

  const handleWipe = async () => {
    if (
      !window.confirm(
        tr(
          '确认清空「我的数据」中的本地训练记录与打卡吗？',
          'Clear all local workouts, check-ins, and plans in "My Data"?'
        )
      )
    ) {
      return;
    }
    await wipePersonalData();
    showToast(tr('已清空个人本地数据', 'Personal local data cleared'));
  };

  const handleSaveAi = (e: React.FormEvent) => {
    e.preventDefault();
    saveAiSettings(aiDraft);
    showToast(
      tr('AI / Agent 接口已保存至本机浏览器', 'AI / Agent settings saved locally in browser')
    );
  };

  return (
    <div className="space-y-5">
      <h1 className="text-lg font-semibold tracking-tight">{tr('档案与设置', 'Profile & Settings')}</h1>

      {/* Clean Tab Strip */}
      <div className="flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] pb-2">
        {[
          { key: 'body' as const, label: tr('身体与目标', 'Body & Goals'), icon: User },
          { key: 'safety' as const, label: tr('伤病与安全', 'Injuries & Safety'), icon: ShieldCheck },
          { key: 'privacy' as const, label: tr('备份与隐私', 'Backup & Privacy'), icon: Download },
          { key: 'ai' as const, label: tr('AI / Agent 接口', 'AI / Agent API'), icon: Cpu },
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

      {/* Tab 1: Body & Goals */}
      {tab === 'body' && (
        <form onSubmit={handleSaveProfile} className="forma-card p-5 space-y-5">
          {/* Row 1: Basic Info */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--text-secondary)] font-medium">{tr('昵称', 'Display Name')}</span>
              <input
                type="text"
                value={draft.displayName}
                onChange={(e) => setDraft({ ...draft, displayName: e.target.value })}
                className="forma-input w-full"
              />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--text-secondary)] font-medium">{tr('年龄', 'Age')}</span>
              <input
                type="number"
                inputMode="numeric"
                min={14}
                max={95}
                value={ageStr}
                onChange={(e) => setAgeStr(e.target.value)}
                className="forma-input w-full tabular-nums"
              />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--text-secondary)] font-medium">{tr('性别', 'Sex')}</span>
              <select
                value={draft.sex}
                onChange={(e) =>
                  setDraft({ ...draft, sex: e.target.value as AthleteProfile['sex'] })
                }
                className="forma-input w-full"
              >
                <option value="male">{tr('男', 'Male')}</option>
                <option value="female">{tr('女', 'Female')}</option>
                <option value="other">{tr('其他', 'Other')}</option>
              </select>
            </label>
          </div>

          {/* Row 2: Height, Weight, Auto BMI */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--text-secondary)] font-medium">{tr('身高 (cm)', 'Height (cm)')}</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.5"
                min={120}
                max={230}
                value={heightStr}
                onChange={(e) => setHeightStr(e.target.value)}
                className="forma-input w-full tabular-nums"
              />
            </label>
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--text-secondary)] font-medium">{tr('体重 (kg)', 'Weight (kg)')}</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min={30}
                max={200}
                value={weightStr}
                onChange={(e) => setWeightStr(e.target.value)}
                placeholder={tr('如 70.5', 'e.g. 70.5')}
                className="forma-input w-full tabular-nums"
              />
            </label>
            <div className="space-y-1.5 text-sm">
              <span className="text-[var(--text-secondary)] font-medium">
                {tr('BMI（自动计算）', 'BMI (Auto)')}
              </span>
              <div className="forma-input w-full tabular-nums bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                {bmi ?? '—'}
              </div>
            </div>
          </div>

          {/* Row 3: Training Years + Weekly Frequency + Session Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--text-secondary)] font-medium">
                {tr('规律训练年限', 'Training Experience')}
              </span>
              <select
                value={draft.trainingYears ?? '1y_3y'}
                onChange={(e) => {
                  const years = e.target.value as TrainingYears;
                  const level =
                    TRAINING_YEARS_OPTIONS.find((o) => o.id === years)?.level ?? 'intermediate';
                  setDraft({ ...draft, trainingYears: years, trainingLevel: level });
                }}
                className="forma-input w-full"
              >
                {TRAINING_YEARS_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {isEn ? opt.labelEn : opt.labelZh}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--text-secondary)] font-medium">
                {tr('每周训练频率', 'Weekly Frequency')}
              </span>
              <select
                value={draft.weeklyDays}
                onChange={(e) => setDraft({ ...draft, weeklyDays: Number(e.target.value) })}
                className="forma-input w-full"
              >
                {FREQUENCY_OPTIONS.map((opt) => (
                  <option key={opt.days} value={opt.days}>
                    {isEn ? opt.labelEn : opt.labelZh}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 text-sm">
              <span className="text-[var(--text-secondary)] font-medium">
                {tr('单次训练时长 (分钟)', 'Session Length (min)')}
              </span>
              <input
                type="number"
                inputMode="numeric"
                min={20}
                max={150}
                step={5}
                value={sessionMinStr}
                onChange={(e) => setSessionMinStr(e.target.value)}
                className="forma-input w-full tabular-nums"
              />
            </label>
          </div>

          {/* Multi-select Goals */}
          <div className="space-y-2">
            <div className="text-sm font-medium text-[var(--text-secondary)]">
              {tr('训练目标（可多选）', 'Training Goals (multi-select)')}
            </div>
            <div className="flex flex-wrap gap-2">
              {GOALS.map((g) => {
                const active = selectedGoals.includes(g.id);
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => toggleGoal(g.id)}
                    className={cn(
                      'px-3.5 py-2 rounded-lg text-sm font-medium border transition-colors cursor-pointer',
                      active
                        ? 'border-[var(--accent-brand)] bg-[var(--accent-brand)]/15 text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {isEn ? g.labelEn : g.labelZh}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Multi-select 10 Sports */}
          <div className="space-y-2">
            <div className="text-sm font-medium text-[var(--text-secondary)]">
              {tr('常练 / 关注的运动（可多选）', 'Primary Sports (multi-select)')}
            </div>
            <div className="flex flex-wrap gap-2">
              {SPORT_CATALOG.map((s) => {
                const active = draft.primarySports.includes(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleSport(s.id)}
                    className={cn(
                      'px-3.5 py-2 rounded-lg text-sm font-medium border transition-colors cursor-pointer flex items-center gap-2',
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

          <button
            type="submit"
            className="px-6 py-2.5 rounded-lg bg-[var(--accent-brand)] text-white text-sm font-semibold cursor-pointer hover:opacity-90"
          >
            {tr('保存档案', 'Save Profile')}
          </button>
        </form>
      )}

      {/* Tab 2: Injury & Medical Safety */}
      {tab === 'safety' && (
        <form onSubmit={handleSaveProfile} className="forma-card p-5 space-y-5">
          <div className="space-y-2">
            <h2 className="text-sm font-semibold">
              {tr('现有伤病或不适部位', 'Current Injuries or Sensitive Areas')}
            </h2>
            <div className="flex flex-wrap gap-2">
              {INJURY_OPTIONS.map((inj) => {
                const active = draft.injuries.includes(inj.value);
                return (
                  <button
                    key={inj.value}
                    type="button"
                    onClick={() => toggleInjury(inj.value)}
                    className={cn(
                      'px-3.5 py-2 rounded-lg text-sm font-medium border cursor-pointer',
                      active
                        ? 'bg-rose-500/15 border-rose-500/50 text-rose-500'
                        : 'bg-[var(--bg-subtle)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                    )}
                  >
                    {isEn ? inj.labelEn : inj.labelZh}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold">
              {tr('健康提醒（自动过滤高风险动作）', 'Health Guardrails (auto-filters high-risk drills)')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              {[
                {
                  key: 'hypertension' as const,
                  title: tr('高血压', 'Hypertension'),
                  desc: tr('避免大重量憋气发力动作', 'Avoid heavy breath-holding / Valsalva lifts'),
                },
                {
                  key: 'betaBlocker' as const,
                  title: tr('服用降心率药物（如倍他乐克等）', 'Heart-Rate Lowering Medication (Beta-Blocker)'),
                  desc: tr('改用体感强度替代心率区间', 'Use perceived effort & talk test instead of HR zones'),
                },
                {
                  key: 'diabetes' as const,
                  title: tr('糖尿病', 'Diabetes'),
                  desc: tr('提示防范低血糖与足部保护', 'Adds hypoglycemia & foot-care reminders'),
                },
                {
                  key: 'osteoarthritis' as const,
                  title: tr('关节炎或旧伤', 'Joint Sensitivity / Osteoarthritis'),
                  desc: tr('优先安排低冲击动作', 'Prioritize low-impact exercise alternatives'),
                },
                {
                  key: 'cardiovascular' as const,
                  title: tr('心血管病史或运动胸痛史', 'Cardiovascular History / Exertional Chest Pain'),
                  desc: tr('仅建议经医生评估后的轻度活动', 'Locks plans to gentle physician-cleared movement only'),
                },
                {
                  key: 'acuteIllness' as const,
                  title: tr('目前发烧、感冒或急性扭伤', 'Fever, Flu, or Acute Injury'),
                  desc: tr('优先休息，暂停高强度训练', 'Pauses intense workouts and locks to light recovery'),
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="forma-card-elevated p-3.5 flex items-start gap-2.5 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(draft.medicalFlags[item.key])}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        medicalFlags: {
                          ...draft.medicalFlags,
                          [item.key]: e.target.checked,
                        },
                      })
                    }
                    className="mt-1 accent-rose-500"
                  />
                  <div>
                    <div className="font-medium text-[var(--text-primary)]">{item.title}</div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">{item.desc}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="px-6 py-2.5 rounded-lg bg-[var(--accent-brand)] text-white text-sm font-semibold cursor-pointer hover:opacity-90"
          >
            {tr('保存安全设置', 'Save Safety Settings')}
          </button>
        </form>
      )}

      {/* Tab 3: Data Privacy & Backup */}
      {tab === 'privacy' && (
        <div className="forma-card p-5 space-y-4">
          <p className="text-sm text-[var(--text-secondary)]">
            {tr(
              '所有健康记录均保存在你的本机浏览器中。导出的备份文件不包含示例数据与 API 密钥。',
              'All health records live strictly in your local browser. Exported backups exclude Demo data and AI API keys.'
            )}
          </p>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setNamespace(namespace === 'demo' ? 'personal' : 'demo')}
              className="px-4 py-2.5 rounded-lg bg-[var(--bg-elevated)] text-sm font-medium cursor-pointer hover:bg-[var(--border-subtle)]"
            >
              {namespace === 'demo'
                ? tr('切换至我的数据', 'Switch to My Data')
                : tr('切换至示例数据', 'Switch to Demo Data')}
            </button>

            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--accent-fitness)] text-white text-sm font-semibold cursor-pointer hover:opacity-90"
            >
              <Download className="w-4 h-4" /> {tr('导出个人备份 (.json)', 'Export Personal Backup (.json)')}
            </button>

            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--bg-elevated)] text-sm font-medium cursor-pointer hover:bg-[var(--border-subtle)]"
            >
              <Upload className="w-4 h-4" /> {tr('导入备份恢复', 'Restore Backup')}
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImportBackup(f);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={handleWipe}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-rose-500/12 text-rose-500 text-sm font-semibold cursor-pointer hover:bg-rose-500/20"
            >
              <Trash2 className="w-4 h-4" /> {tr('清空我的数据', 'Clear My Data')}
            </button>
          </div>
        </div>
      )}

      {/* Tab 4: AI / Custom Agent Endpoint */}
      {tab === 'ai' && (
        <form onSubmit={handleSaveAi} className="forma-card p-5 space-y-4">
          <p className="text-sm text-[var(--text-secondary)]">
            {tr(
              '不填写也可完全使用本地算法生成计划；填写后可在计划页直接调用你的模型或自建 Agent 微调课表（密钥仅存本机浏览器）。',
              'Optional: offline plan generation works without any API key. Configure any OpenAI-compatible endpoint to adjust plans directly from your browser (keys stay local only).'
            )}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <label className="space-y-1.5">
              <span className="text-[var(--text-secondary)] font-medium">{tr('接口类型', 'Provider')}</span>
              <select
                value={aiDraft.provider}
                onChange={(e) =>
                  setAiDraft({ ...aiDraft, provider: e.target.value as AiSettings['provider'] })
                }
                className="forma-input w-full"
              >
                <option value="none">{tr('暂不启用（仅用本地算法）', 'Disabled (Local Engine Only)')}</option>
                <option value="custom">{tr('自定义兼容接口 / 自建 Agent', 'Custom OpenAI-Compatible / Agent')}</option>
                <option value="ollama">{tr('本地 Ollama (localhost:11434/v1)', 'Local Ollama (localhost:11434/v1)')}</option>
                <option value="openai">OpenAI</option>
                <option value="gemini">Google Gemini</option>
                <option value="claude">Anthropic Claude</option>
                <option value="deepseek">DeepSeek</option>
                <option value="qwen">{tr('通义千问 (Qwen)', 'Qwen')}</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-[var(--text-secondary)] font-medium">
                {tr('模型 / Agent 名称', 'Model / Agent Name')}
              </span>
              <input
                type="text"
                value={aiDraft.model}
                onChange={(e) => setAiDraft({ ...aiDraft, model: e.target.value })}
                placeholder={tr('如 gpt-4o / deepseek-chat / my-agent', 'e.g. gpt-4o / deepseek-chat / my-agent')}
                className="forma-input w-full"
              />
            </label>

            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-[var(--text-secondary)] font-medium">
                {tr('接口地址 (Base URL)', 'Base URL')}
              </span>
              <input
                type="url"
                value={aiDraft.baseUrl}
                onChange={(e) => setAiDraft({ ...aiDraft, baseUrl: e.target.value })}
                placeholder={tr(
                  '如 https://api.deepseek.com/v1 或 http://localhost:11434/v1',
                  'e.g. https://api.openai.com/v1 or http://localhost:11434/v1'
                )}
                className="forma-input w-full"
              />
            </label>

            <label className="space-y-1.5 sm:col-span-2">
              <span className="text-[var(--text-secondary)] font-medium">
                {tr('API Key（本地模型可留空）', 'API Key (optional for local Ollama)')}
              </span>
              <input
                type="password"
                value={aiDraft.apiKey}
                onChange={(e) => setAiDraft({ ...aiDraft, apiKey: e.target.value })}
                placeholder={tr('仅存本机浏览器', 'Stored in local browser only')}
                className="forma-input w-full"
              />
            </label>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="px-6 py-2.5 rounded-lg bg-[var(--accent-brand)] text-white text-sm font-semibold cursor-pointer hover:opacity-90"
            >
              {tr('保存接口', 'Save Settings')}
            </button>
            <button
              type="button"
              onClick={() => {
                clearAiSettings();
                setAiDraft(loadAiSettings());
                showToast(tr('已清除本机密钥', 'Local API key cleared'));
              }}
              className="px-4 py-2.5 rounded-lg bg-[var(--bg-elevated)] text-sm font-medium cursor-pointer hover:bg-[var(--border-subtle)]"
            >
              {tr('清除密钥', 'Clear Key')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
