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

export interface NamespaceSnapshot {
  namespace: DataNamespace;
  activeBatchId: string | null;
  workouts: WorkoutRecord[];
  dailyMetrics: DailyMetricRecord[];
  feedbacks: SessionFeedback[];
  importReport: ImportQualityReport | null;
  profile: AthleteProfile | null;
  plans: TrainingPlanVersion[];
  activePlanId: string | null;
}

export interface StoragePersistenceInfo {
  persisted: boolean;
  usageBytes?: number;
  quotaBytes?: number;
}

export interface StorageAdapter {
  getSnapshot(namespace: DataNamespace): Promise<NamespaceSnapshot>;
  commitStagedImport(
    namespace: DataNamespace,
    batchId: string,
    workouts: WorkoutRecord[],
    dailyMetrics: DailyMetricRecord[],
    report: ImportQualityReport
  ): Promise<StoragePersistenceInfo>;
  appendImport(
    namespace: DataNamespace,
    workouts: WorkoutRecord[],
    dailyMetrics: DailyMetricRecord[],
    report: ImportQualityReport
  ): Promise<StoragePersistenceInfo>;
  saveFeedback(feedback: SessionFeedback): Promise<void>;
  deleteFeedback(id: string): Promise<void>;
  saveProfile(namespace: DataNamespace, profile: AthleteProfile): Promise<void>;
  savePlan(plan: TrainingPlanVersion): Promise<void>;
  setActivePlan(namespace: DataNamespace, planId: string): Promise<void>;
  deletePlan(namespace: DataNamespace, planId: string): Promise<void>;
  exportPersonalBackup(): Promise<PersonalBackupPayload>;
  importPersonalBackup(payload: PersonalBackupPayload): Promise<StoragePersistenceInfo>;
  wipeNamespace(namespace: DataNamespace): Promise<void>;
  getPersistenceInfo(): Promise<StoragePersistenceInfo>;
}
