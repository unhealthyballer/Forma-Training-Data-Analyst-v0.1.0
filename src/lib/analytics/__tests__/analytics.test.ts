import { describe, expect, it } from 'vitest';
import { computePmcSeries } from '@/lib/analytics/load-model';
import { computeReadiness } from '@/lib/analytics/readiness';
import type { DailyMetricRecord, WorkoutRecord } from '@/types/health';
import { addDaysISO, formatDateISO } from '@/lib/utils';

describe('Sports-science analytics kernel', () => {
  it('strictly separates HR load and sRPE load and uses yesterday CTL-ATL for today TSB', () => {
    const workouts: WorkoutRecord[] = [
      {
        id: 'w1',
        namespace: 'personal',
        batchId: 'b1',
        date: '2026-11-01',
        startIso: '2026-11-01T18:00:00Z',
        endIso: '2026-11-01T19:00:00Z',
        durationMin: 60,
        sportId: 'running',
        rawActivityType: 'HKWorkoutActivityTypeRunning',
        sourceName: 'Watch',
        hrZones: { z1: 10, z2: 20, z3: 20, z4: 10, z5: 0, coveredMin: 60, bounds: [] },
        // NO effort score!
        mode: 'practice',
      },
      {
        id: 'w2',
        namespace: 'personal',
        batchId: 'b1',
        date: '2026-11-02',
        startIso: '2026-11-02T18:00:00Z',
        endIso: '2026-11-02T19:00:00Z',
        durationMin: 60,
        sportId: 'strength',
        rawActivityType: 'HKWorkoutActivityTypeTraditionalStrengthTraining',
        sourceName: 'Watch',
        userSrpe: 8,
        // NO HR zones or avgHr!
        mode: 'practice',
      },
    ];

    const hrPmc = computePmcSeries(workouts, [], 'hr', '2026-11-01', '2026-11-03');
    const srpePmc = computePmcSeries(workouts, [], 'srpe', '2026-11-01', '2026-11-03');

    // Day 1 has HR load 150 (10*1+20*2+20*3+10*4), Day 2 has 0 HR load
    expect(hrPmc.points[0].load).toBe(150);
    expect(hrPmc.points[1].load).toBe(0);
    // Day 1 TSB starts at 0 (prevCtl=0, prevAtl=0); Day 2 TSB = Day1.ctl - Day1.atl < 0
    expect(hrPmc.points[0].tsb).toBe(0);
    expect(hrPmc.points[1].tsb).toBeLessThan(0);

    // sRPE series must NOT include Day 1's HR load!
    expect(srpePmc.points[0].load).toBe(0);
    expect(srpePmc.points[1].load).toBe(480);
  });

  it('guards Foster Monotony against zero standard deviation', () => {
    // 7 identical days of load = 100 -> SD = 0 -> monotony must be null (not Infinity/NaN)
    const workouts: WorkoutRecord[] = Array.from({ length: 7 }, (_, i) => ({
      id: `w_${i}`,
      namespace: 'personal',
      batchId: 'b1',
      date: addDaysISO('2026-11-01', i),
      startIso: `${addDaysISO('2026-11-01', i)}T18:00:00Z`,
      endIso: `${addDaysISO('2026-11-01', i)}T19:00:00Z`,
      durationMin: 50,
      sportId: 'running',
      rawActivityType: 'Running',
      sourceName: 'Watch',
      userSrpe: 2,
      mode: 'practice',
    }));

    const pmc = computePmcSeries(workouts, [], 'srpe', '2026-11-01', '2026-11-07');
    expect(pmc.latest?.monotony7d).toBeNull();
    expect(pmc.latest?.strain7d).toBeNull();
  });

  it('returns null compositeScore (building_baseline) when fewer than 2 factors meet 7-day baseline', () => {
    const metrics: DailyMetricRecord[] = [
      {
        id: 'p:b:2026-11-01',
        namespace: 'personal',
        batchId: 'b',
        date: '2026-11-01',
        hrvSdnnMs: 65,
        rhrBpm: 54,
        sleepTotalMin: 420,
      },
    ];
    const res = computeReadiness(metrics, [], [], '2026-11-01');
    expect(res.status).toBe('building_baseline');
    expect(res.compositeScore).toBeNull();
  });

  it('anchors readiness to today for recent feedback-only logs and keeps stale biometric dates synchronized with today', () => {
    const todayIso = formatDateISO(new Date());
    const yesterdayIso = addDaysISO(todayIso, -1);
    const res = computeReadiness(
      [],
      [],
      [
        {
          id: 'fb1',
          namespace: 'personal',
          date: yesterdayIso,
          createdAt: `${yesterdayIso}T20:00:00Z`,
          sportId: 'running',
          rpe: 5,
          durationMin: 45,
          srpeLoad: 225,
          completionPct: 100,
          mode: 'practice',
          envDisturbance: false,
          painAreas: [],
          subjectiveEnergy: 4,
          subjectiveSleep: 4,
          subjectiveStress: 2,
          subjectiveSoreness: 2,
        },
      ]
    );
    expect(res.date).toBe(todayIso);
    const subj = res.factors.find((f) => f.key === 'subjective');
    expect(subj?.status).toBe('available');
    expect(subj?.signedContribution).toBeTypeOf('number');

    // Old metrics from 20 days ago should advance Readiness date to today (syncing with PMC) instead of reporting stale date
    const staleDate = addDaysISO(todayIso, -20);
    const staleRes = computeReadiness(
      [
        {
          id: `p:b:${staleDate}`,
          namespace: 'personal',
          batchId: 'b',
          date: staleDate,
          hrvSdnnMs: 70,
          rhrBpm: 52,
          sleepTotalMin: 450,
        },
      ],
      [],
      []
    );
    expect(staleRes.date).toBe(todayIso);
    expect(staleRes.status).toBe('building_baseline');
  });

  it('advances PMC series across rest days up to today so fatigue decays naturally', () => {
    const fiveDaysAgo = addDaysISO(new Date().toISOString().slice(0, 10), -5);
    const workouts: WorkoutRecord[] = [
      {
        id: 'w_recent',
        namespace: 'personal',
        batchId: 'b1',
        date: fiveDaysAgo,
        startIso: `${fiveDaysAgo}T18:00:00Z`,
        endIso: `${fiveDaysAgo}T19:00:00Z`,
        durationMin: 60,
        sportId: 'running',
        rawActivityType: 'Running',
        sourceName: 'Watch',
        userSrpe: 8,
        mode: 'practice',
      },
    ];
    const pmc = computePmcSeries(workouts, [], 'srpe');
    expect(pmc.points.length).toBeGreaterThanOrEqual(6);
    expect(pmc.points[pmc.points.length - 1].atl).toBeLessThan(pmc.points[0].atl);
  });
});
