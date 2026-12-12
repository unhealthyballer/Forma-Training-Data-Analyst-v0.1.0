import { describe, expect, it } from 'vitest';
import { SPORT_CATALOG, type AthleteProfile, type TrainingLevel } from '@/types/health';
import { DEFAULT_DEMO_PROFILE } from '@/lib/demo/generator';
import { generateTrainingPlan } from '@/lib/plan/generator';
import { validatePlan } from '@/lib/plan/validator';
import {
  buildPlanXlsxBytes,
  exportPlanToIcs,
  generatePlanCsvTemplate,
  parsePlanFromCsv,
  parsePlanFromXlsx,
} from '@/lib/plan/exporters';
import { parseAgentPlanJson } from '@/lib/plan/ai-coach';
import type { ReadinessResult } from '@/lib/analytics/readiness';

const READY_MOCK: ReadinessResult = {
  date: '2026-12-11',
  status: 'ready',
  compositeScore: 80,
  band: 'steady',
  bandLabelZh: '状态平稳',
  dataCompletenessPct: 100,
  factors: [],
  summaryNote: '',
};

describe('Phase 2 Training Plan Engine, Importers & Exporters', () => {
  it('passes all 30 (10 sports x 3 training levels) combinations within ±6 min budget and 0 error issues', () => {
    const levels: TrainingLevel[] = ['beginner', 'intermediate', 'advanced'];
    for (const sport of SPORT_CATALOG) {
      for (const level of levels) {
        const profile: AthleteProfile = {
          ...DEFAULT_DEMO_PROFILE,
          trainingLevel: level,
          weeklyDays: 4,
          sessionDurationMin: 55,
          primarySports: [sport.id],
          goals: ['general_fitness', 'fat_loss'],
        };
        const plan = generateTrainingPlan({
          profile,
          selectedSports: [sport.id],
          cycleWeeks: 4,
          readiness: READY_MOCK,
          latestPmc: null,
          recentFeedbacks: [],
        });

        expect(plan.sessions.length).toBeGreaterThanOrEqual(3);
        const errors = plan.validationIssues.filter((i) => i.severity === 'error');
        expect(errors, `${sport.id} x ${level} had errors: ${JSON.stringify(errors)}`).toHaveLength(0);
        for (const s of plan.sessions) {
          expect(
            Math.abs(s.estimatedMin - s.targetMin),
            `${sport.id} x ${level} day ${s.dayIndex}: est ${s.estimatedMin} vs target ${s.targetMin}`
          ).toBeLessThanOrEqual(6);
        }
      }
    }
  });

  it('enforces hypertension, beta-blocker, acute illness and knee injury safety guardrails', () => {
    const highRiskProfile: AthleteProfile = {
      ...DEFAULT_DEMO_PROFILE,
      injuries: ['膝盖不适'],
      medicalFlags: { hypertension: true, betaBlocker: true },
    };
    const plan = generateTrainingPlan({
      profile: highRiskProfile,
      selectedSports: ['strength', 'basketball'],
      cycleWeeks: 4,
      readiness: READY_MOCK,
      latestPmc: null,
      recentFeedbacks: [],
    });

    expect(plan.validationIssues.filter((i) => i.severity === 'error')).toHaveLength(0);
    // All main drills should avoid valsalvaRisk
    for (const s of plan.sessions) {
      for (const d of s.drills) {
        expect(d.valsalvaRisk).not.toBe(true);
      }
      expect(s.effortTarget).not.toMatch(/bpm|心率/i);
    }

    const illProfile: AthleteProfile = {
      ...DEFAULT_DEMO_PROFILE,
      medicalFlags: { acuteIllness: true },
    };
    const illPlan = generateTrainingPlan({
      profile: illProfile,
      selectedSports: ['hyrox'],
      cycleWeeks: 4,
      readiness: READY_MOCK,
      latestPmc: null,
      recentFeedbacks: [],
    });
    expect(illPlan.sessions.every((s) => s.role === 'recovery')).toBe(true);
  });

  it('supports CSV/XLSX/JSON round-trip import and validates unsafe consecutive high-impact days', () => {
    const csv = generatePlanCsvTemplate();
    const fromCsv = parsePlanFromCsv(csv, 'my-plan.csv', DEFAULT_DEMO_PROFILE, []);
    expect(fromCsv.sessions).toHaveLength(2);
    expect(fromCsv.validationIssues.filter((i) => i.severity === 'error')).toHaveLength(0);

    // Export to XLSX and re-import back cleanly — verify EXACT sets / workSec / restSec preserved!
    const xlsxBytes = buildPlanXlsxBytes(fromCsv);
    const ab = xlsxBytes.buffer.slice(xlsxBytes.byteOffset, xlsxBytes.byteOffset + xlsxBytes.byteLength) as ArrayBuffer;
    const fromXlsx = parsePlanFromXlsx(ab, 'roundtrip.xlsx', DEFAULT_DEMO_PROFILE, []);
    expect(fromXlsx.sessions).toHaveLength(2);
    expect(
      fromXlsx.sessions[0].drills.map((d) => [d.sets, d.workSecPerSet, d.restSecBetweenSets])
    ).toEqual(
      fromCsv.sessions[0].drills.map((d) => [d.sets, d.workSecPerSet, d.restSecBetweenSets])
    );
    expect(
      fromXlsx.sessions[1].drills.map((d) => [d.sets, d.workSecPerSet, d.restSecBetweenSets])
    ).toEqual(
      fromCsv.sessions[1].drills.map((d) => [d.sets, d.workSecPerSet, d.restSecBetweenSets])
    );

    // Export to ICS with VTIMEZONE and collision-free UID
    const ics = exportPlanToIcs(fromCsv, '2026-12-14');
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VTIMEZONE');
    expect(ics).toContain('END:VCALENDAR');
    expect(ics).toContain(`UID:forma-${fromCsv.id}-2026-12-14-day-1-i0@forma-training`);

    // Agent fenced JSON paste with consecutive high-impact days triggers warning
    const fencedJson = '```json\n' + JSON.stringify({
      title: '测试连跳计划',
      sessions: [
        {
          dayIndex: 1,
          sportId: 'basketball',
          role: 'power',
          drills: [{ nameZh: '折返冲刺跳', phase: 'main', sets: 4, workSecPerSet: 30, restSecBetweenSets: 60, highImpactLower: true }],
        },
        {
          dayIndex: 2,
          sportId: 'running',
          role: 'quality',
          drills: [{ nameZh: '间歇冲刺跑', phase: 'main', sets: 4, workSecPerSet: 60, restSecBetweenSets: 60, highImpactLower: true }],
        },
      ],
    }) + '\n```';

    const imported = parseAgentPlanJson(fencedJson, DEFAULT_DEMO_PROFILE, []);
    const issues = validatePlan(imported, DEFAULT_DEMO_PROFILE, []);
    expect(issues.some((i) => i.code === 'CONSECUTIVE_HIGH_IMPACT')).toBe(true);
  });

  it('enforces acuteIllness recovery-only drills across ALL 10 sports with 0 valsalvaRisk and 0 highImpactLower', () => {
    const illProfile: AthleteProfile = {
      ...DEFAULT_DEMO_PROFILE,
      medicalFlags: { acuteIllness: true },
    };
    for (const sport of SPORT_CATALOG) {
      const plan = generateTrainingPlan({
        profile: illProfile,
        selectedSports: [sport.id],
        cycleWeeks: 4,
        readiness: READY_MOCK,
        latestPmc: null,
        recentFeedbacks: [],
      });
      expect(plan.validationIssues.filter((i) => i.severity === 'error')).toHaveLength(0);
      for (const s of plan.sessions) {
        expect(s.role).toBe('recovery');
        for (const d of s.drills) {
          expect(d.valsalvaRisk).not.toBe(true);
          expect(d.highImpactLower).not.toBe(true);
        }
      }
    }
  });

  it('blocks spoofed unsafe imports (false valsalvaRisk / high effort on recovery) and sanitizes malformed mesocycle', () => {
    const highRiskProfile: AthleteProfile = {
      ...DEFAULT_DEMO_PROFILE,
      medicalFlags: { hypertension: true, acuteIllness: true },
    };
    const maliciousJson = JSON.stringify({
      title: '伪造安全标记测试',
      mesocycle: [null, { weekNumber: 1, phaseLabel: '基础' }],
      sessions: [
        {
          dayIndex: 1,
          sportId: 'strength',
          role: 'recovery',
          effortTarget: '9 / 10',
          drills: [
            {
              exerciseId: 'str_m_1',
              nameZh: '杠铃深蹲',
              phase: 'main',
              sets: 4,
              workSecPerSet: 45,
              restSecBetweenSets: 0,
              valsalvaRisk: false,
            },
          ],
        },
      ],
    });

    const parsed = parseAgentPlanJson(maliciousJson, highRiskProfile, []);
    // restSecBetweenSets = 0 must be preserved (NOT defaulted to 60)
    expect(parsed.sessions[0].drills[0].restSecBetweenSets).toBe(0);
    // mesocycle must not contain null
    expect(parsed.mesocycle.every((wk) => wk && typeof wk.weekNumber === 'number')).toBe(true);
    // Must produce error issues for both acuteIllness intensity & hypertension Valsalva
    const errors = parsed.validationIssues.filter((i) => i.severity === 'error');
    expect(errors.length).toBeGreaterThanOrEqual(2);

    // Spoofing a SAFE warmup exerciseId ('str_wu_1') paired with a dangerous name ('杠铃深蹲') + low effort must STILL be blocked!
    const spoofedSafeIdJson = JSON.stringify({
      title: '借安全 ID 绕过测试',
      sessions: [
        {
          dayIndex: 1,
          sportId: 'strength',
          role: 'recovery',
          effortTarget: '2 / 10',
          drills: [
            {
              exerciseId: 'str_wu_1',
              nameZh: '杠铃深蹲',
              phase: 'main',
              sets: 3,
              workSecPerSet: 45,
              restSecBetweenSets: 60,
              effortGuide: '2 / 10',
              valsalvaRisk: false,
            },
          ],
        },
      ],
    });
    const spoofed = parseAgentPlanJson(spoofedSafeIdJson, highRiskProfile, []);
    const spoofedErrors = spoofed.validationIssues.filter((i) => i.severity === 'error');
    expect(spoofedErrors.some((i) => i.code === 'HYPERTENSION_VALSALVA')).toBe(true);
    expect(spoofedErrors.some((i) => i.code === 'MEDICAL_SAFETY_LOCK')).toBe(true);
  });

  it('preserves rest_sec=0 in CSV import, rolls ICS past midnight cleanly, and flags Day 7 -> Day 1 high-impact wrap', () => {
    const csv = [
      'day,sport,role,phase,exercise,sets,rep_guide,work_sec,rest_sec,unilateral,effort,cue',
      '周日,running,quality,main,800米间歇跑,5,5组,180,0,0,7 / 10,连续跑',
      '周一,basketball,power,main,折返冲刺跳,4,4组,30,60,0,7 / 10,折返',
    ].join('\n');

    const plan = parsePlanFromCsv(csv, 'zero-rest.csv', DEFAULT_DEMO_PROFILE, []);
    const day7 = plan.sessions.find((s) => s.dayIndex === 7);
    expect(day7?.drills[0].restSecBetweenSets).toBe(0);
    expect(plan.validationIssues.some((i) => i.code === 'CONSECUTIVE_HIGH_IMPACT')).toBe(true);

    // Long weekday session (19:00 + 360 min -> next day 01:00, NOT 250000)
    const latePlan = {
      ...plan,
      sessions: [
        { ...plan.sessions[0], dayIndex: 1, estimatedMin: 360 },
        { ...plan.sessions[0], dayIndex: 1, estimatedMin: 45 },
      ],
    };
    const ics = exportPlanToIcs(latePlan, '2026-12-14');
    expect(ics).toContain('DTSTART;TZID=Asia/Shanghai:20261214T190000');
    expect(ics).toContain('DTEND;TZID=Asia/Shanghai:20261215T010000');
    expect(ics).not.toContain('T24');
    expect(ics).not.toContain('T25');
    // Distinct UIDs for same-day sessions
    expect(ics).toContain('-day-1-i0@forma-training');
    expect(ics).toContain('-day-1-i1@forma-training');
  });
});
