'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AthleteProfile,
  DailyMetricRecord,
  DataNamespace,
  ImportQualityReport,
  PersonalBackupPayload,
  SessionFeedback,
  WorkoutRecord,
} from '@/types/health';
import type { TrainingPlanVersion } from '@/types/plan';
import { storageAdapter } from '@/lib/storage/indexeddb';
import type { StoragePersistenceInfo } from '@/lib/storage/adapter';
import { DEFAULT_DEMO_PROFILE, generateDemoDataset } from '@/lib/demo/generator';
import { computePmcSeries, type PmcResult } from '@/lib/analytics/load-model';
import { computeReadiness, type ReadinessResult } from '@/lib/analytics/readiness';
import { validatePlan } from '@/lib/plan/validator';

const NAMESPACE_PREF_KEY = 'forma_active_namespace_v1';

interface AppContextValue {
  loading: boolean;
  namespace: DataNamespace;
  setNamespace: (ns: DataNamespace) => void;
  workouts: WorkoutRecord[];
  dailyMetrics: DailyMetricRecord[];
  feedbacks: SessionFeedback[];
  importReport: ImportQualityReport | null;
  profile: AthleteProfile;
  plans: TrainingPlanVersion[];
  activePlan: TrainingPlanVersion | null;
  persistence: StoragePersistenceInfo;
  hrPmc: PmcResult;
  srpePmc: PmcResult;
  readiness: ReadinessResult;
  refresh: () => Promise<void>;
  commitImport: (
    batchId: string,
    workouts: WorkoutRecord[],
    dailyMetrics: DailyMetricRecord[],
    report: ImportQualityReport
  ) => Promise<void>;
  appendImport: (
    workouts: WorkoutRecord[],
    dailyMetrics: DailyMetricRecord[],
    report: ImportQualityReport
  ) => Promise<void>;
  saveFeedback: (fb: SessionFeedback) => Promise<void>;
  deleteFeedback: (id: string) => Promise<void>;
  saveProfile: (profile: AthleteProfile) => Promise<void>;
  savePlan: (plan: TrainingPlanVersion) => Promise<void>;
  setActivePlan: (planId: string) => Promise<void>;
  deletePlan: (planId: string) => Promise<void>;
  exportBackup: () => Promise<PersonalBackupPayload>;
  importBackup: (payload: PersonalBackupPayload) => Promise<void>;
  wipePersonalData: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [namespace, setNamespaceState] = useState<DataNamespace>('demo');
  const [workouts, setWorkouts] = useState<WorkoutRecord[]>([]);
  const [dailyMetrics, setDailyMetrics] = useState<DailyMetricRecord[]>([]);
  const [feedbacks, setFeedbacks] = useState<SessionFeedback[]>([]);
  const [importReport, setImportReport] = useState<ImportQualityReport | null>(null);
  const [profile, setProfile] = useState<AthleteProfile>(DEFAULT_DEMO_PROFILE);
  const [plans, setPlans] = useState<TrainingPlanVersion[]>([]);
  const [activePlanId, setActivePlanId] = useState<string | null>(null);
  const [persistence, setPersistence] = useState<StoragePersistenceInfo>({ persisted: false });
  const loadSeqRef = useRef(0);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(NAMESPACE_PREF_KEY);
      if (saved === 'personal' || saved === 'demo') {
        setNamespaceState(saved);
      }
    }
  }, []);

  const setNamespace = useCallback((ns: DataNamespace) => {
    setNamespaceState(ns);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(NAMESPACE_PREF_KEY, ns);
    }
  }, []);

  const loadNamespace = useCallback(async (ns: DataNamespace) => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    try {
      let snap = await storageAdapter.getSnapshot(ns);
      if (ns === 'demo' && snap.workouts.length === 0) {
        const demo = generateDemoDataset();
        await storageAdapter.commitStagedImport(
          'demo',
          demo.batchId,
          demo.workouts,
          demo.dailyMetrics,
          demo.importReport
        );
        for (const fb of demo.feedbacks) {
          await storageAdapter.saveFeedback(fb);
        }
        snap = await storageAdapter.getSnapshot('demo');
      }
      const persistInfo = await storageAdapter.getPersistenceInfo();
      // Discard stale async response if user switched namespace while loading
      if (seq !== loadSeqRef.current) return;
      setWorkouts(snap.workouts);
      setDailyMetrics(snap.dailyMetrics);
      setFeedbacks(snap.feedbacks);
      setImportReport(snap.importReport);
      setProfile(snap.profile ?? DEFAULT_DEMO_PROFILE);
      setPlans(snap.plans);
      setActivePlanId(snap.activePlanId);
      setPersistence(persistInfo);
    } finally {
      if (seq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadNamespace(namespace);
  }, [namespace, loadNamespace]);

  const refresh = useCallback(async () => {
    await loadNamespace(namespace);
  }, [loadNamespace, namespace]);

  const commitImport = useCallback(
    async (
      batchId: string,
      newWorkouts: WorkoutRecord[],
      newDaily: DailyMetricRecord[],
      report: ImportQualityReport
    ) => {
      const persistInfo = await storageAdapter.commitStagedImport(
        'personal',
        batchId,
        newWorkouts,
        newDaily,
        report
      );
      setPersistence(persistInfo);
      setNamespace('personal');
      await loadNamespace('personal');
    },
    [loadNamespace, setNamespace]
  );

  const appendImport = useCallback(
    async (
      newWorkouts: WorkoutRecord[],
      newDaily: DailyMetricRecord[],
      report: ImportQualityReport
    ) => {
      const persistInfo = await storageAdapter.appendImport(
        'personal',
        newWorkouts,
        newDaily,
        report
      );
      setPersistence(persistInfo);
      setNamespace('personal');
      await loadNamespace('personal');
    },
    [loadNamespace, setNamespace]
  );

  const saveFeedback = useCallback(
    async (fb: SessionFeedback) => {
      await storageAdapter.saveFeedback(fb);
      await loadNamespace(namespace);
    },
    [loadNamespace, namespace]
  );

  const deleteFeedback = useCallback(
    async (id: string) => {
      await storageAdapter.deleteFeedback(id);
      await loadNamespace(namespace);
    },
    [loadNamespace, namespace]
  );

  const saveProfile = useCallback(
    async (nextProfile: AthleteProfile) => {
      const stamped = { ...nextProfile, updatedAt: new Date().toISOString() };
      await storageAdapter.saveProfile(namespace, stamped);
      setProfile(stamped);
    },
    [namespace]
  );

  const savePlan = useCallback(
    async (plan: TrainingPlanVersion) => {
      await storageAdapter.savePlan({ ...plan, namespace });
      await loadNamespace(namespace);
    },
    [loadNamespace, namespace]
  );

  const setActivePlan = useCallback(
    async (planId: string) => {
      await storageAdapter.setActivePlan(namespace, planId);
      setActivePlanId(planId);
    },
    [namespace]
  );

  const deletePlan = useCallback(
    async (planId: string) => {
      await storageAdapter.deletePlan(namespace, planId);
      await loadNamespace(namespace);
    },
    [loadNamespace, namespace]
  );

  const activePlan = useMemo(() => {
    const raw = plans.find((p) => p.id === activePlanId) ?? plans[0] ?? null;
    if (!raw) return null;
    const recentPain = [...new Set(feedbacks.slice(0, 7).flatMap((f) => f.painAreas))];
    return {
      ...raw,
      validationIssues: validatePlan(raw, profile, recentPain),
    };
  }, [plans, activePlanId, profile, feedbacks]);

  const exportBackup = useCallback(async () => {
    return storageAdapter.exportPersonalBackup();
  }, []);

  const importBackup = useCallback(
    async (payload: PersonalBackupPayload) => {
      const persistInfo = await storageAdapter.importPersonalBackup(payload);
      setPersistence(persistInfo);
      setNamespace('personal');
      await loadNamespace('personal');
    },
    [loadNamespace, setNamespace]
  );

  const wipePersonalData = useCallback(async () => {
    await storageAdapter.wipeNamespace('personal');
    if (namespace === 'personal') {
      await loadNamespace('personal');
    }
  }, [loadNamespace, namespace]);

  const hrPmc = useMemo(
    () => computePmcSeries(workouts, feedbacks, 'hr'),
    [workouts, feedbacks]
  );

  const srpePmc = useMemo(
    () => computePmcSeries(workouts, feedbacks, 'srpe'),
    [workouts, feedbacks]
  );

  const readiness = useMemo(() => {
    const primaryPoints = hrPmc.points.length >= srpePmc.points.length ? hrPmc.points : srpePmc.points;
    return computeReadiness(dailyMetrics, primaryPoints, feedbacks);
  }, [dailyMetrics, hrPmc.points, srpePmc.points, feedbacks]);

  const value = useMemo<AppContextValue>(
    () => ({
      loading,
      namespace,
      setNamespace,
      workouts,
      dailyMetrics,
      feedbacks,
      importReport,
      profile,
      plans,
      activePlan,
      persistence,
      hrPmc,
      srpePmc,
      readiness,
      refresh,
      commitImport,
      appendImport,
      saveFeedback,
      deleteFeedback,
      saveProfile,
      savePlan,
      setActivePlan,
      deletePlan,
      exportBackup,
      importBackup,
      wipePersonalData,
    }),
    [
      loading,
      namespace,
      setNamespace,
      workouts,
      dailyMetrics,
      feedbacks,
      importReport,
      profile,
      plans,
      activePlan,
      persistence,
      hrPmc,
      srpePmc,
      readiness,
      refresh,
      commitImport,
      appendImport,
      saveFeedback,
      deleteFeedback,
      saveProfile,
      savePlan,
      setActivePlan,
      deletePlan,
      exportBackup,
      importBackup,
      wipePersonalData,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
