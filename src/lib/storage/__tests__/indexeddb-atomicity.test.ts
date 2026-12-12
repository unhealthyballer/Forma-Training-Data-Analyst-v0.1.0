import { describe, expect, it } from 'vitest';
import { IndexedDbStorageAdapter } from '@/lib/storage/indexeddb';
import type {
  AthleteProfile,
  DailyMetricRecord,
  ImportQualityReport,
  PersonalBackupPayload,
  WorkoutRecord,
} from '@/types/health';

function createFakeDexieDb(options?: {
  failDailyMetricsOnBatch?: string;
  failDeleteOnBatch?: string;
  failFeedbacksBulkPut?: boolean;
}) {
  const workouts = new Map<string, WorkoutRecord>();
  const dailyMetrics = new Map<string, DailyMetricRecord>();
  const importReports = new Map<string, ImportQualityReport>();
  const meta = new Map<string, { key: string; value: string }>();
  const profiles = new Map<string, AthleteProfile>();
  const feedbacks = new Map<string, { id: string; namespace?: string; date?: string }>();
  const trainingPlans = new Map<string, { id: string; namespace?: string }>();

  const allMaps = [
    workouts,
    dailyMetrics,
    importReports,
    meta,
    profiles,
    feedbacks,
    trainingPlans,
  ] as Map<string, unknown>[];

  function makeTable<T extends { id?: string; key?: string; namespace?: string; batchId?: string }>(
    store: Map<string, T>,
    tableName: string
  ) {
    return {
      async get(key: string) {
        return store.get(key);
      },
      async put(row: T) {
        const k = row.id ?? row.key!;
        store.set(k, row);
        return k;
      },
      async delete(key: string) {
        store.delete(key);
      },
      async bulkPut(rows: T[]) {
        if (tableName === 'feedbacks' && options?.failFeedbacksBulkPut) {
          throw new Error('Simulated feedback write failure during backup restore');
        }
        for (const r of rows) {
          if (
            tableName === 'dailyMetrics' &&
            options?.failDailyMetricsOnBatch &&
            r.batchId === options.failDailyMetricsOnBatch
          ) {
            throw new Error('Simulated Stage 2 QuotaExceededError');
          }
          const k = r.id ?? r.key!;
          store.set(k, r);
        }
      },
      where(index: string) {
        return {
          equals(val: unknown) {
            const match = (row: T) => {
              if (index === '[namespace+batchId]' && Array.isArray(val)) {
                return row.namespace === val[0] && row.batchId === val[1];
              }
              if (index === 'namespace') {
                return row.namespace === val;
              }
              return false;
            };
            return {
              async toArray() {
                return [...store.values()].filter(match);
              },
              async first() {
                return [...store.values()].find(match);
              },
              async delete() {
                if (
                  options?.failDeleteOnBatch &&
                  Array.isArray(val) &&
                  val[1] === options.failDeleteOnBatch
                ) {
                  throw new Error('Simulated Stage 4 cleanup error');
                }
                let count = 0;
                for (const [k, row] of store.entries()) {
                  if (match(row)) {
                    store.delete(k);
                    count++;
                  }
                }
                return count;
              },
            };
          },
        };
      },
    };
  }

  return {
    workouts: makeTable(workouts, 'workouts'),
    dailyMetrics: makeTable(dailyMetrics, 'dailyMetrics'),
    importReports: makeTable(importReports, 'importReports'),
    meta: makeTable(meta, 'meta'),
    profiles: makeTable(profiles, 'profiles'),
    feedbacks: makeTable(feedbacks, 'feedbacks'),
    trainingPlans: makeTable(trainingPlans, 'trainingPlans'),
    async transaction(_mode: string, _tables: unknown[], fn: () => Promise<void>) {
      // Simulate real IndexedDB transaction rollback on error
      const snapshots = allMaps.map((m) => new Map(m.entries()));
      try {
        await fn();
      } catch (err) {
        allMaps.forEach((m, i) => {
          m.clear();
          for (const [k, v] of snapshots[i].entries()) m.set(k, v);
        });
        throw err;
      }
    },
  };
}

function sampleWorkout(id: string, startIso = '2026-12-01T18:00:00Z'): WorkoutRecord {
  return {
    id,
    namespace: 'personal',
    batchId: 'raw',
    date: startIso.slice(0, 10),
    startIso,
    endIso: startIso.replace('18:00', '18:45').replace('20:00', '20:45'),
    durationMin: 45,
    sportId: 'running',
    rawActivityType: 'Running',
    sourceName: 'Apple Watch',
    mode: 'practice',
  };
}

function sampleMetric(
  date: string,
  extra?: Partial<DailyMetricRecord>
): DailyMetricRecord {
  return {
    id: `m_${date}`,
    namespace: 'personal',
    batchId: 'raw',
    date,
    hrvSdnnMs: 65,
    rhrBpm: 55,
    ...extra,
  };
}

function sampleProfile(name = 'Old User'): AthleteProfile {
  return {
    id: 'profile:personal',
    displayName: name,
    age: 30,
    sex: 'male',
    heightCm: 175,
    weightKg: 70,
    trainingLevel: 'intermediate',
    primarySports: ['running'],
    primaryGoal: 'general_fitness',
    weeklyDays: 4,
    sessionDurationMin: 50,
    equipment: [],
    injuries: [],
    medicalFlags: {},
    updatedAt: '2026-12-11T00:00:00Z',
  };
}

function sampleReport(): ImportQualityReport {
  return {
    id: 'r',
    namespace: 'personal',
    batchId: 'raw',
    importedAt: '2026-12-11T00:00:00Z',
    sourceFormat: 'apple_health_zip',
    fileName: 'export.zip',
    parserVersion: '1.0.0',
    dateRange: { start: '2026-12-01', end: '2026-12-01' },
    totalDays: 1,
    workoutCount: 1,
    workoutsWithZones: 0,
    workoutsWithEffort: 0,
    daysWithHrv: 1,
    daysWithRhr: 1,
    daysWithSleep: 0,
    nestedRecordsSkipped: 0,
    sleepOverlapsMerged: 0,
    xmlClosedCleanly: true,
    sources: { 'Apple Watch': 1 },
    completenessPct: 100,
    warnings: [],
  };
}

describe('IndexedDbStorageAdapter atomicity, append conservation & backup safety', () => {
  it('preserves old active batch workouts when re-importing identical workout IDs fails in Stage 2', async () => {
    const fakeDb = createFakeDexieDb({ failDailyMetricsOnBatch: 'batch_2' });
    const adapter = new IndexedDbStorageAdapter(fakeDb as never);

    await adapter.commitStagedImport(
      'personal',
      'batch_1',
      [sampleWorkout('same_workout_id')],
      [sampleMetric('2026-12-01')],
      sampleReport()
    );

    await expect(
      adapter.commitStagedImport(
        'personal',
        'batch_2',
        [sampleWorkout('same_workout_id')],
        [sampleMetric('2026-12-02')],
        sampleReport()
      )
    ).rejects.toThrow('Simulated Stage 2 QuotaExceededError');

    const snap = await adapter.getSnapshot('personal');
    expect(snap.activeBatchId).toBe('batch_1');
    expect(snap.workouts).toHaveLength(1);
    expect(snap.workouts[0].batchId).toBe('batch_1');
    expect(snap.dailyMetrics).toHaveLength(1);
  });

  it('does NOT roll back newly committed batch when Stage 4 stale-batch cleanup fails', async () => {
    const fakeDb = createFakeDexieDb({ failDeleteOnBatch: 'batch_1' });
    const adapter = new IndexedDbStorageAdapter(fakeDb as never);

    await adapter.commitStagedImport(
      'personal',
      'batch_1',
      [sampleWorkout('w1')],
      [sampleMetric('2026-12-01')],
      sampleReport()
    );

    await adapter.commitStagedImport(
      'personal',
      'batch_2',
      [sampleWorkout('w2')],
      [sampleMetric('2026-12-02')],
      sampleReport()
    );

    const snap = await adapter.getSnapshot('personal');
    expect(snap.activeBatchId).toBe('batch_2');
    expect(snap.workouts).toHaveLength(1);
    expect(snap.workouts[0].batchId).toBe('batch_2');
  });

  it('preserves BOTH same-day workouts even with colliding raw IDs and keeps existing HRV/RHR when appending sleep only', async () => {
    const fakeDb = createFakeDexieDb();
    const adapter = new IndexedDbStorageAdapter(fakeDb as never);

    await adapter.commitStagedImport(
      'personal',
      'b1',
      [sampleWorkout('gpx_wk_2026-12-01_1', '2026-12-01T18:00:00Z')],
      [sampleMetric('2026-12-01', { hrvSdnnMs: 65, rhrBpm: 55 })],
      sampleReport()
    );

    // Append a 20:00 workout on the SAME day with the SAME raw ID, plus a daily metric with explicit undefined fields
    await adapter.appendImport(
      'personal',
      [sampleWorkout('gpx_wk_2026-12-01_1', '2026-12-01T20:00:00Z')],
      [
        {
          id: 'm_2026-12-01',
          namespace: 'personal',
          batchId: 'pending',
          date: '2026-12-01',
          hrvSdnnMs: undefined,
          rhrBpm: undefined,
          sleepTotalMin: 420,
        },
      ],
      sampleReport()
    );

    const snap = await adapter.getSnapshot('personal');
    expect(snap.workouts).toHaveLength(2);
    expect(snap.workouts.map((w) => w.startIso)).toEqual([
      '2026-12-01T18:00:00Z',
      '2026-12-01T20:00:00Z',
    ]);
    expect(snap.dailyMetrics).toHaveLength(1);
    expect(snap.dailyMetrics[0].hrvSdnnMs).toBe(65);
    expect(snap.dailyMetrics[0].rhrBpm).toBe(55);
    expect(snap.dailyMetrics[0].sleepTotalMin).toBe(420);
  });

  it('rolls back entire backup restore (preserving old health data & profile) if transaction fails mid-way', async () => {
    const fakeDb = createFakeDexieDb({ failFeedbacksBulkPut: true });
    const adapter = new IndexedDbStorageAdapter(fakeDb as never);

    await adapter.saveProfile('personal', sampleProfile('Original Athlete'));
    await adapter.commitStagedImport(
      'personal',
      'old_batch',
      [sampleWorkout('old_w1')],
      [sampleMetric('2026-12-01')],
      sampleReport()
    );

    const backup: PersonalBackupPayload = {
      schemaVersion: 1,
      app: 'forma-training',
      exportedAt: '2026-12-11T00:00:00Z',
      notice: 'API keys and AI secrets are strictly excluded from health backups.',
      profile: sampleProfile('New Athlete'),
      workouts: [sampleWorkout('new_w1', '2026-12-05T18:00:00Z')],
      dailyMetrics: [sampleMetric('2026-12-05')],
      feedbacks: [
        {
          id: 'fb_new',
          namespace: 'personal',
          date: '2026-12-05',
          createdAt: '2026-12-05T20:00:00Z',
          sportId: 'running',
          durationMin: 40,
          rpe: 6,
          srpeLoad: 240,
          completionPct: 100,
          mode: 'practice',
          envDisturbance: false,
          painAreas: [],
        },
      ],
      importReport: null,
      trainingPlans: [],
    };

    await expect(adapter.importPersonalBackup(backup)).rejects.toThrow(
      'Simulated feedback write failure'
    );

    // Old active batch, workouts, and profile MUST remain untouched
    const snap = await adapter.getSnapshot('personal');
    expect(snap.activeBatchId).toBe('old_batch');
    expect(snap.workouts).toHaveLength(1);
    expect(snap.workouts[0].date).toBe('2026-12-01');
    expect(snap.profile?.displayName).toBe('Original Athlete');
  });

  it('restores empty backup accurately (clearing old health data & null profile) and rejects malformed sessions:[null]', async () => {
    const fakeDb = createFakeDexieDb();
    const adapter = new IndexedDbStorageAdapter(fakeDb as never);

    await adapter.saveProfile('personal', sampleProfile('Existing User'));
    await adapter.commitStagedImport(
      'personal',
      'old_batch',
      [sampleWorkout('old_w1')],
      [sampleMetric('2026-12-01')],
      sampleReport()
    );

    // Malformed sessions:[null] must be rejected BEFORE touching IndexedDB
    const badBackup = {
      schemaVersion: 1,
      app: 'forma-training',
      exportedAt: '2026-12-11T00:00:00Z',
      notice: 'API keys and AI secrets are strictly excluded from health backups.',
      profile: null,
      workouts: [],
      dailyMetrics: [],
      feedbacks: [],
      importReport: null,
      trainingPlans: [{ id: 'bad', sessions: [null] }],
    } as unknown as PersonalBackupPayload;

    await expect(adapter.importPersonalBackup(badBackup)).rejects.toThrow('损坏的课次结构');

    // Valid empty backup with profile: null clears old health batch and old profile
    const emptyBackup: PersonalBackupPayload = {
      schemaVersion: 1,
      app: 'forma-training',
      exportedAt: '2026-12-11T00:00:00Z',
      notice: 'API keys and AI secrets are strictly excluded from health backups.',
      profile: null,
      workouts: [],
      dailyMetrics: [],
      feedbacks: [],
      importReport: null,
      trainingPlans: [],
    };

    await adapter.importPersonalBackup(emptyBackup);
    const snap = await adapter.getSnapshot('personal');
    expect(snap.activeBatchId).toBeNull();
    expect(snap.workouts).toHaveLength(0);
    expect(snap.dailyMetrics).toHaveLength(0);
    expect(snap.profile).toBeNull();
  });
});
