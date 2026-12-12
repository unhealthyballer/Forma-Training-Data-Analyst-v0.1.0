import Dexie, { type Table } from 'dexie';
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
import type {
  NamespaceSnapshot,
  StorageAdapter,
  StoragePersistenceInfo,
} from '@/lib/storage/adapter';

interface MetaRecord {
  key: string;
  value: string;
}

class FormaDexieDB extends Dexie {
  workouts!: Table<WorkoutRecord, string>;
  dailyMetrics!: Table<DailyMetricRecord, string>;
  feedbacks!: Table<SessionFeedback, string>;
  importReports!: Table<ImportQualityReport, string>;
  profiles!: Table<AthleteProfile, string>;
  meta!: Table<MetaRecord, string>;
  trainingPlans!: Table<TrainingPlanVersion, string>;

  constructor() {
    super('forma_training_db_v1');
    this.version(1).stores({
      workouts: 'id, [namespace+batchId], [namespace+date], batchId, namespace',
      dailyMetrics: 'id, [namespace+batchId], [namespace+date], batchId, namespace',
      feedbacks: 'id, [namespace+date], namespace, date',
      importReports: 'id, [namespace+batchId], namespace, importedAt',
      profiles: 'id',
      meta: 'key',
    });
    this.version(2).stores({
      workouts: 'id, [namespace+batchId], [namespace+date], batchId, namespace',
      dailyMetrics: 'id, [namespace+batchId], [namespace+date], batchId, namespace',
      feedbacks: 'id, [namespace+date], namespace, date',
      importReports: 'id, [namespace+batchId], namespace, importedAt',
      profiles: 'id',
      meta: 'key',
      trainingPlans: 'id, [namespace+createdAt], namespace',
    });
  }
}

let dbInstance: FormaDexieDB | null = null;

function getDb(): FormaDexieDB {
  if (!dbInstance) {
    dbInstance = new FormaDexieDB();
  }
  return dbInstance;
}

function activeBatchMetaKey(namespace: DataNamespace): string {
  return `activeBatchId:${namespace}`;
}

function activePlanMetaKey(namespace: DataNamespace): string {
  return `activePlanId:${namespace}`;
}

function profileKey(namespace: DataNamespace): string {
  return `profile:${namespace}`;
}

/**
 * Strips any prior `${ns}:${batchId}:` prefix so repeated imports never grow PKs unboundedly,
 * then prefixes with `${namespace}:${batchId}:` so staging NEVER overwrites the previous active batch!
 */
function scopeWorkoutId(namespace: DataNamespace, batchId: string, rawId: string): string {
  const cleaned = rawId.replace(/^(?:demo|personal):[^:]+:/, '');
  return `${namespace}:${batchId}:${cleaned}`;
}

function mergeDefinedFields<T extends object>(prev: T, incoming: Partial<T>): T {
  const out = { ...prev } as Record<string, unknown>;
  for (const [k, v] of Object.entries(incoming as Record<string, unknown>)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

function validateBackupPayload(payload: unknown): PersonalBackupPayload {
  if (!payload || typeof payload !== 'object') {
    throw new Error('备份文件不是有效的 JSON 对象。');
  }
  const p = payload as Partial<PersonalBackupPayload>;
  if (p.app !== 'forma-training' || p.schemaVersion !== 1) {
    throw new Error('不支持的备份文件格式或版本。');
  }
  if (!Array.isArray(p.workouts) || !Array.isArray(p.dailyMetrics) || !Array.isArray(p.feedbacks)) {
    throw new Error('备份文件缺少必需的 workouts / dailyMetrics / feedbacks 数组。');
  }
  for (const w of p.workouts) {
    if (!w || typeof w !== 'object' || typeof w.date !== 'string' || typeof w.startIso !== 'string') {
      throw new Error('备份文件中存在损坏的训练记录，已中止恢复。');
    }
  }
  for (const d of p.dailyMetrics) {
    if (!d || typeof d !== 'object' || typeof d.date !== 'string') {
      throw new Error('备份文件中存在损坏的生理汇总记录，已中止恢复。');
    }
  }
  for (const f of p.feedbacks) {
    if (!f || typeof f !== 'object' || typeof f.id !== 'string' || typeof f.date !== 'string') {
      throw new Error('备份文件中存在损坏的训练打卡记录，已中止恢复。');
    }
  }
  if (p.profile !== undefined && p.profile !== null && typeof p.profile !== 'object') {
    throw new Error('备份文件中的 profile 字段格式无效。');
  }
  if (p.trainingPlans !== undefined && !Array.isArray(p.trainingPlans)) {
    throw new Error('备份文件中的 trainingPlans 字段格式无效。');
  }
  if (Array.isArray(p.trainingPlans)) {
    for (const plan of p.trainingPlans) {
      if (
        !plan ||
        typeof plan !== 'object' ||
        typeof plan.id !== 'string' ||
        !Array.isArray(plan.sessions)
      ) {
        throw new Error('备份文件中存在损坏的训练计划记录，已中止恢复。');
      }
      for (const s of plan.sessions) {
        if (
          !s ||
          typeof s !== 'object' ||
          typeof s.dayIndex !== 'number' ||
          !Number.isFinite(s.dayIndex) ||
          !Array.isArray(s.drills)
        ) {
          throw new Error('备份文件中存在损坏的课次结构，已中止恢复。');
        }
        for (const d of s.drills) {
          if (!d || typeof d !== 'object' || typeof d.nameZh !== 'string') {
            throw new Error('备份文件中存在损坏的动作条目，已中止恢复。');
          }
        }
      }
      if (Array.isArray(plan.mesocycle)) {
        for (const wk of plan.mesocycle) {
          if (!wk || typeof wk !== 'object' || typeof wk.weekNumber !== 'number') {
            throw new Error('备份文件中存在损坏的周期周次数据，已中止恢复。');
          }
        }
      }
    }
  }
  return p as PersonalBackupPayload;
}

export class IndexedDbStorageAdapter implements StorageAdapter {
  constructor(private readonly dbOverride?: FormaDexieDB) {}

  private getDbInstance(): FormaDexieDB {
    return this.dbOverride ?? getDb();
  }

  async getPersistenceInfo(): Promise<StoragePersistenceInfo> {
    if (typeof navigator === 'undefined' || !navigator.storage) {
      return { persisted: false };
    }
    let persisted = false;
    try {
      persisted = (await navigator.storage.persisted?.()) ?? false;
    } catch {
      persisted = false;
    }
    let usageBytes: number | undefined;
    let quotaBytes: number | undefined;
    try {
      const est = await navigator.storage.estimate?.();
      usageBytes = est?.usage;
      quotaBytes = est?.quota;
    } catch {
      // ignore
    }
    return { persisted, usageBytes, quotaBytes };
  }

  private async requestPersistence(): Promise<StoragePersistenceInfo> {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      try {
        await navigator.storage.persist();
      } catch {
        // best effort
      }
    }
    return this.getPersistenceInfo();
  }

  async getSnapshot(namespace: DataNamespace): Promise<NamespaceSnapshot> {
    const db = this.getDbInstance();
    const [metaRow, activePlanMeta] = await Promise.all([
      db.meta.get(activeBatchMetaKey(namespace)),
      db.meta.get(activePlanMetaKey(namespace)),
    ]);
    const activeBatchId = metaRow?.value ?? null;

    const [workouts, dailyMetrics, feedbacks, importReport, nsProfile, legacyProfile, plans] =
      await Promise.all([
        activeBatchId
          ? db.workouts.where('[namespace+batchId]').equals([namespace, activeBatchId]).toArray()
          : Promise.resolve([]),
        activeBatchId
          ? db.dailyMetrics.where('[namespace+batchId]').equals([namespace, activeBatchId]).toArray()
          : Promise.resolve([]),
        db.feedbacks.where('namespace').equals(namespace).toArray(),
        activeBatchId
          ? db.importReports
              .where('[namespace+batchId]')
              .equals([namespace, activeBatchId])
              .first()
              .then((r) => r ?? null)
          : Promise.resolve(null),
        db.profiles.get(profileKey(namespace)).then((p) => p ?? null),
        namespace === 'personal'
          ? db.profiles.get('default').then((p) => p ?? null)
          : Promise.resolve(null),
        db.trainingPlans.where('namespace').equals(namespace).toArray(),
      ]);

    workouts.sort((a, b) => a.startIso.localeCompare(b.startIso));
    dailyMetrics.sort((a, b) => a.date.localeCompare(b.date));
    feedbacks.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    plans.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const validActivePlanId =
      activePlanMeta?.value && plans.some((p) => p.id === activePlanMeta.value)
        ? activePlanMeta.value
        : plans[0]?.id ?? null;

    return {
      namespace,
      activeBatchId,
      workouts,
      dailyMetrics,
      feedbacks,
      importReport,
      profile: nsProfile ?? legacyProfile ?? null,
      plans,
      activePlanId: validActivePlanId,
    };
  }

  async commitStagedImport(
    namespace: DataNamespace,
    batchId: string,
    workouts: WorkoutRecord[],
    dailyMetrics: DailyMetricRecord[],
    report: ImportQualityReport
  ): Promise<StoragePersistenceInfo> {
    if (workouts.length === 0 && dailyMetrics.length === 0) {
      throw new Error('文件中未解析出任何有效训练或生理记录，已中止导入并保留原有数据。');
    }

    const db = this.getDbInstance();
    const persistence = await this.requestPersistence();
    const prevMeta = await db.meta.get(activeBatchMetaKey(namespace));
    const previousBatchId = prevMeta?.value ?? null;

    if (
      (report.sourceFormat === 'apple_health_zip' || report.sourceFormat === 'apple_health_xml') &&
      !report.xmlClosedCleanly
    ) {
      throw new Error('XML 文件未完整闭合（缺少 </HealthData>），已中止导入并保留原有数据。');
    }

    const CHUNK_SIZE = 500;
    try {
      // Stage 1: write workouts under batch-scoped PKs so previous active batch is NEVER overwritten
      for (let i = 0; i < workouts.length; i += CHUNK_SIZE) {
        const slice = workouts.slice(i, i + CHUNK_SIZE).map((w) => ({
          ...w,
          id: scopeWorkoutId(namespace, batchId, w.id),
          namespace,
          batchId,
        }));
        await db.workouts.bulkPut(slice);
      }

      // Stage 2: write daily metrics under batch-scoped PKs
      for (let i = 0; i < dailyMetrics.length; i += CHUNK_SIZE) {
        const slice = dailyMetrics.slice(i, i + CHUNK_SIZE).map((d) => ({
          ...d,
          id: `${namespace}:${batchId}:${d.date}`,
          namespace,
          batchId,
        }));
        await db.dailyMetrics.bulkPut(slice);
      }

      // Stage 3: atomic pointer swap + save quality report
      await db.transaction('rw', [db.meta, db.importReports], async () => {
        await db.importReports.put({
          ...report,
          id: `report_${namespace}_${batchId}`,
          namespace,
          batchId,
        });
        await db.meta.put({ key: activeBatchMetaKey(namespace), value: batchId });
      });
    } catch (err) {
      // Rollback ONLY the staged batch; previous active batch remains 100% untouched
      await Promise.all([
        db.workouts.where('[namespace+batchId]').equals([namespace, batchId]).delete(),
        db.dailyMetrics.where('[namespace+batchId]').equals([namespace, batchId]).delete(),
        db.importReports.where('[namespace+batchId]').equals([namespace, batchId]).delete(),
      ]).catch(() => undefined);
      throw err;
    }

    // Stage 4: NON-FATAL cleanup of stale previous batch (separate try/catch so cleanup errors NEVER roll back new batch!)
    if (previousBatchId && previousBatchId !== batchId) {
      try {
        await Promise.all([
          db.workouts.where('[namespace+batchId]').equals([namespace, previousBatchId]).delete(),
          db.dailyMetrics.where('[namespace+batchId]').equals([namespace, previousBatchId]).delete(),
          db.importReports.where('[namespace+batchId]').equals([namespace, previousBatchId]).delete(),
        ]);
      } catch {
        // Stale orphan rows do not affect activeBatchId queries; ignore cleanup failure safely
      }
    }

    return persistence;
  }

  /**
   * Appends/merges incremental imports (.fit / .gpx / .tcx / .csv) into existing history
   * without wiping previously imported Apple Health records.
   */
  async appendImport(
    namespace: DataNamespace,
    newWorkouts: WorkoutRecord[],
    newDailyMetrics: DailyMetricRecord[],
    report: ImportQualityReport
  ): Promise<StoragePersistenceInfo> {
    if (newWorkouts.length === 0 && newDailyMetrics.length === 0) {
      throw new Error('文件中未解析出任何有效训练或生理记录。');
    }
    const snap = await this.getSnapshot(namespace);
    const batchId = `append_${Date.now()}`;

    // Merge workouts deduplicating by (startIso + sportId + rounded duration)
    // and ensure every merged workout carries a unique raw ID so PKs NEVER collide on bulkPut
    const workoutBySig = new Map<string, WorkoutRecord>();
    for (const w of snap.workouts) {
      workoutBySig.set(`${w.startIso}|${w.sportId}|${Math.round(w.durationMin)}`, w);
    }
    for (const w of newWorkouts) {
      workoutBySig.set(`${w.startIso}|${w.sportId}|${Math.round(w.durationMin)}`, w);
    }
    const usedRawIds = new Set<string>();
    const mergedWorkouts = [...workoutBySig.values()]
      .sort((a, b) => a.startIso.localeCompare(b.startIso))
      .map((w, idx) => {
        const baseRaw = w.id.replace(/^(?:demo|personal):[^:]+:/, '') || `wk_${w.date}_${idx}`;
        let uniqueRaw = baseRaw;
        if (usedRawIds.has(uniqueRaw)) {
          uniqueRaw = `${baseRaw}_u${idx}`;
          let bump = 1;
          while (usedRawIds.has(uniqueRaw)) {
            uniqueRaw = `${baseRaw}_u${idx}_${bump++}`;
          }
        }
        usedRawIds.add(uniqueRaw);
        return { ...w, id: uniqueRaw };
      });

    // Merge daily metrics by date WITHOUT letting incoming `undefined` overwrite existing values
    const dailyByDate = new Map<string, DailyMetricRecord>();
    for (const d of snap.dailyMetrics) {
      dailyByDate.set(d.date, d);
    }
    for (const d of newDailyMetrics) {
      const prev = dailyByDate.get(d.date);
      dailyByDate.set(d.date, prev ? mergeDefinedFields(prev, d) : d);
    }
    const mergedDaily = [...dailyByDate.values()].sort((a, b) => a.date.localeCompare(b.date));

    const dates = [
      ...mergedWorkouts.map((w) => w.date),
      ...mergedDaily.map((d) => d.date),
    ].sort();

    const mergedReport: ImportQualityReport = {
      ...report,
      id: `report_${namespace}_${batchId}`,
      namespace,
      batchId,
      importedAt: new Date().toISOString(),
      dateRange: { start: dates[0] ?? '', end: dates[dates.length - 1] ?? '' },
      totalDays: mergedDaily.length || new Set(mergedWorkouts.map((w) => w.date)).size,
      daysWithHrv: mergedDaily.filter((d) => d.hrvSdnnMs != null).length,
      daysWithRhr: mergedDaily.filter((d) => d.rhrBpm != null).length,
      daysWithSleep: mergedDaily.filter((d) => d.sleepTotalMin != null).length,
      workoutCount: mergedWorkouts.length,
      workoutsWithZones: mergedWorkouts.filter((w) => w.hrZones != null).length,
      workoutsWithEffort: mergedWorkouts.filter(
        (w) => w.userSrpe != null || w.appleEffortManual != null || w.appleEffortEst != null
      ).length,
      xmlClosedCleanly: true,
    };

    return this.commitStagedImport(namespace, batchId, mergedWorkouts, mergedDaily, mergedReport);
  }

  async saveFeedback(feedback: SessionFeedback): Promise<void> {
    const db = this.getDbInstance();
    await db.feedbacks.put(feedback);
  }

  async deleteFeedback(id: string): Promise<void> {
    const db = this.getDbInstance();
    await db.feedbacks.delete(id);
  }

  async saveProfile(namespace: DataNamespace, profile: AthleteProfile): Promise<void> {
    const db = this.getDbInstance();
    await db.profiles.put({ ...profile, id: profileKey(namespace) });
  }

  async savePlan(plan: TrainingPlanVersion): Promise<void> {
    const db = this.getDbInstance();
    await db.transaction('rw', [db.trainingPlans, db.meta], async () => {
      await db.trainingPlans.put(plan);
      await db.meta.put({ key: activePlanMetaKey(plan.namespace), value: plan.id });
    });
  }

  async setActivePlan(namespace: DataNamespace, planId: string): Promise<void> {
    const db = this.getDbInstance();
    await db.meta.put({ key: activePlanMetaKey(namespace), value: planId });
  }

  async deletePlan(namespace: DataNamespace, planId: string): Promise<void> {
    const db = this.getDbInstance();
    await db.transaction('rw', [db.trainingPlans, db.meta], async () => {
      await db.trainingPlans.delete(planId);
      const cur = await db.meta.get(activePlanMetaKey(namespace));
      if (cur?.value === planId) {
        const remaining = await db.trainingPlans.where('namespace').equals(namespace).toArray();
        remaining.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        if (remaining[0]) {
          await db.meta.put({ key: activePlanMetaKey(namespace), value: remaining[0].id });
        } else {
          await db.meta.delete(activePlanMetaKey(namespace));
        }
      }
    });
  }

  async exportPersonalBackup(): Promise<PersonalBackupPayload> {
    // Strictly exports ONLY 'personal' namespace; NEVER exports 'demo' or AI secrets
    const snap = await this.getSnapshot('personal');
    return {
      schemaVersion: 1,
      app: 'forma-training',
      exportedAt: new Date().toISOString(),
      notice: 'API keys and AI secrets are strictly excluded from health backups.',
      profile: snap.profile,
      workouts: snap.workouts,
      dailyMetrics: snap.dailyMetrics,
      feedbacks: snap.feedbacks,
      importReport: snap.importReport,
      trainingPlans: snap.plans,
      activePlanId: snap.activePlanId,
    };
  }

  async importPersonalBackup(rawPayload: PersonalBackupPayload): Promise<StoragePersistenceInfo> {
    // Pre-validate entire payload BEFORE touching IndexedDB
    const payload = validateBackupPayload(rawPayload);
    const db = this.getDbInstance();
    const persistence = await this.requestPersistence();
    const prevMeta = await db.meta.get(activeBatchMetaKey('personal'));
    const previousBatchId = prevMeta?.value ?? null;
    const batchId = `backup_${Date.now()}`;
    const hasHealthData = payload.workouts.length > 0 || payload.dailyMetrics.length > 0;

    const report: ImportQualityReport | null = hasHealthData
      ? payload.importReport
        ? {
            ...payload.importReport,
            id: `report_personal_${batchId}`,
            namespace: 'personal',
            batchId,
            importedAt: new Date().toISOString(),
            xmlClosedCleanly: true,
          }
        : {
            id: `report_personal_${batchId}`,
            namespace: 'personal',
            batchId,
            importedAt: new Date().toISOString(),
            fileName: 'forma-backup.json',
            parserVersion: 'backup-v1',
            sourceFormat: 'json',
            dateRange: {
              start: payload.dailyMetrics[0]?.date ?? payload.workouts[0]?.date ?? '',
              end:
                payload.dailyMetrics[payload.dailyMetrics.length - 1]?.date ??
                payload.workouts[payload.workouts.length - 1]?.date ??
                '',
            },
            totalDays: payload.dailyMetrics.length,
            daysWithHrv: payload.dailyMetrics.filter((d) => d.hrvSdnnMs != null).length,
            daysWithRhr: payload.dailyMetrics.filter((d) => d.rhrBpm != null).length,
            daysWithSleep: payload.dailyMetrics.filter((d) => d.sleepTotalMin != null).length,
            workoutCount: payload.workouts.length,
            workoutsWithZones: payload.workouts.filter((w) => w.hrZones != null).length,
            workoutsWithEffort: payload.workouts.filter(
              (w) => w.appleEffortManual != null || w.appleEffortEst != null || w.userSrpe != null
            ).length,
            nestedRecordsSkipped: 0,
            sleepOverlapsMerged: 0,
            sources: { 'Forma Backup': payload.workouts.length },
            completenessPct: payload.dailyMetrics.length > 0 ? 100 : 0,
            xmlClosedCleanly: true,
            warnings: [],
          }
      : null;

    const CHUNK_SIZE = 500;
    try {
      // Stage 1-2: write health data under new batchId WITHOUT touching active pointer or old batch
      if (hasHealthData) {
        const usedRawIds = new Set<string>();
        const normalizedWorkouts = payload.workouts.map((w, idx) => {
          const baseRaw = w.id?.replace(/^(?:demo|personal):[^:]+:/, '') || `bk_${w.date}_${idx}`;
          let uniqueRaw = baseRaw;
          if (usedRawIds.has(uniqueRaw)) {
            uniqueRaw = `${baseRaw}_u${idx}`;
          }
          usedRawIds.add(uniqueRaw);
          return {
            ...w,
            id: scopeWorkoutId('personal', batchId, uniqueRaw),
            namespace: 'personal' as const,
            batchId,
          };
        });
        for (let i = 0; i < normalizedWorkouts.length; i += CHUNK_SIZE) {
          await db.workouts.bulkPut(normalizedWorkouts.slice(i, i + CHUNK_SIZE));
        }

        for (let i = 0; i < payload.dailyMetrics.length; i += CHUNK_SIZE) {
          const slice = payload.dailyMetrics.slice(i, i + CHUNK_SIZE).map((d) => ({
            ...d,
            id: `personal:${batchId}:${d.date}`,
            namespace: 'personal' as const,
            batchId,
          }));
          await db.dailyMetrics.bulkPut(slice);
        }
      }

      // Stage 3: ONE atomic transaction swaps activeBatchId, report, profile, feedbacks & trainingPlans together
      await db.transaction(
        'rw',
        [db.meta, db.importReports, db.profiles, db.feedbacks, db.trainingPlans],
        async () => {
          if (hasHealthData && report) {
            await db.importReports.put(report);
            await db.meta.put({ key: activeBatchMetaKey('personal'), value: batchId });
          } else {
            await db.meta.delete(activeBatchMetaKey('personal'));
          }

          if (payload.profile) {
            await db.profiles.put({ ...payload.profile, id: profileKey('personal') });
          } else if (payload.profile === null) {
            await db.profiles.delete(profileKey('personal'));
            await db.profiles.delete('default');
          }

          await db.feedbacks.where('namespace').equals('personal').delete();
          if (payload.feedbacks.length > 0) {
            await db.feedbacks.bulkPut(
              payload.feedbacks.map((f) => ({ ...f, namespace: 'personal' as const }))
            );
          }

          if (payload.trainingPlans !== undefined) {
            await db.trainingPlans.where('namespace').equals('personal').delete();
            if (payload.trainingPlans.length > 0) {
              const normalized = payload.trainingPlans.map((p) => ({
                ...p,
                namespace: 'personal' as const,
              }));
              await db.trainingPlans.bulkPut(normalized);
              const targetActive =
                payload.activePlanId && normalized.some((p) => p.id === payload.activePlanId)
                  ? payload.activePlanId
                  : normalized[0].id;
              await db.meta.put({ key: activePlanMetaKey('personal'), value: targetActive });
            } else {
              await db.meta.delete(activePlanMetaKey('personal'));
            }
          }
        }
      );
    } catch (err) {
      // Roll back ONLY staged rows from this backup attempt; previous active batch & state stay 100% intact
      if (hasHealthData) {
        await Promise.all([
          db.workouts.where('[namespace+batchId]').equals(['personal', batchId]).delete(),
          db.dailyMetrics.where('[namespace+batchId]').equals(['personal', batchId]).delete(),
          db.importReports.where('[namespace+batchId]').equals(['personal', batchId]).delete(),
        ]).catch(() => undefined);
      }
      throw err;
    }

    // Stage 4: NON-FATAL cleanup of stale previous batch ONLY after full atomic restore succeeded
    if (previousBatchId && previousBatchId !== batchId) {
      try {
        await Promise.all([
          db.workouts.where('[namespace+batchId]').equals(['personal', previousBatchId]).delete(),
          db.dailyMetrics
            .where('[namespace+batchId]')
            .equals(['personal', previousBatchId])
            .delete(),
          db.importReports
            .where('[namespace+batchId]')
            .equals(['personal', previousBatchId])
            .delete(),
        ]);
      } catch {
        // Ignore stale cleanup failure safely
      }
    }

    return persistence;
  }

  async wipeNamespace(namespace: DataNamespace): Promise<void> {
    const db = this.getDbInstance();
    await db.transaction(
      'rw',
      [
        db.workouts,
        db.dailyMetrics,
        db.feedbacks,
        db.importReports,
        db.trainingPlans,
        db.profiles,
        db.meta,
      ],
      async () => {
        await db.workouts.where('namespace').equals(namespace).delete();
        await db.dailyMetrics.where('namespace').equals(namespace).delete();
        await db.feedbacks.where('namespace').equals(namespace).delete();
        await db.importReports.where('namespace').equals(namespace).delete();
        await db.trainingPlans.where('namespace').equals(namespace).delete();
        await db.profiles.delete(profileKey(namespace));
        if (namespace === 'personal') {
          await db.profiles.delete('default');
        }
        await db.meta.delete(activeBatchMetaKey(namespace));
        await db.meta.delete(activePlanMetaKey(namespace));
      }
    );
  }
}

export const storageAdapter: StorageAdapter = new IndexedDbStorageAdapter();
