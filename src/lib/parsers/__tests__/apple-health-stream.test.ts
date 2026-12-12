import { describe, expect, it } from 'vitest';
import { AppleHealthStreamParser } from '@/lib/parsers/apple-health-stream';
import { parseFormaCsvText, parseGpxOrTcxText } from '@/lib/parsers/fit-gpx-csv';
import { parseCsvRows } from '@/lib/parsers/csv-utils';

describe('AppleHealthStreamParser', () => {
  it('deduplicates nested WorkoutEffortScore records, handles optional WorkoutZone bounds, merges Watch-over-InBed sleep, and verifies </HealthData>', () => {
    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<HealthData locale="zh_CN">
  <Record type="HKQuantityTypeIdentifierHeartRateVariabilitySDNN" unit="ms" startDate="2025-06-05 07:10:00 +0800" endDate="2025-06-05 07:11:00 +0800" value="62.5"/>
  <Record type="HKQuantityTypeIdentifierHeartRateVariabilitySDNN" unit="ms" startDate="2025-06-05 08:10:00 +0800" endDate="2025-06-05 08:11:00 +0800" value="70.5"/>
  <Record type="HKQuantityTypeIdentifierRestingHeartRate" unit="count/min" startDate="2025-06-05 07:00:00 +0800" endDate="2025-06-05 07:05:00 +0800" value="53"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="小秦的手机" startDate="2025-06-05 01:00:00 +0800" endDate="2025-06-05 07:00:00 +0800" value="HKCategoryValueSleepAnalysisInBed"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Apple Watch" startDate="2025-06-05 01:30:00 +0800" endDate="2025-06-05 04:00:00 +0800" value="HKCategoryValueSleepAnalysisAsleepCore"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Apple Watch" startDate="2025-06-05 04:00:00 +0800" endDate="2025-06-05 05:30:00 +0800" value="HKCategoryValueSleepAnalysisAsleepDeep"/>
  <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Apple Watch" startDate="2025-06-05 05:30:00 +0800" endDate="2025-06-05 06:45:00 +0800" value="HKCategoryValueSleepAnalysisAsleepREM"/>
  <Record type="HKQuantityTypeIdentifierWorkoutEffortScore" unit="appleEffortScore" startDate="2025-06-05 19:32:51 +0800" endDate="2025-06-05 20:16:56 +0800" value="7"/>
  <Workout workoutActivityType="HKWorkoutActivityTypeBasketball" duration="44.0" durationUnit="min" sourceName="Apple Watch" startDate="2025-06-05 19:32:51 +0800" endDate="2025-06-05 20:16:56 +0800">
    <WorkoutStatistics type="HKQuantityTypeIdentifierActiveEnergyBurned" sum="480" unit="kcal"/>
    <WorkoutStatistics type="HKQuantityTypeIdentifierHeartRate" average="152" minimum="98" maximum="184" unit="count/min"/>
    <WorkoutZoneGroup type="HKQuantityTypeIdentifierHeartRate" source="system" unit="count/min">
      <WorkoutZone maximum="139" duration="10" durationUnit="min"/>
      <WorkoutZone minimum="139" maximum="152" duration="12" durationUnit="min"/>
      <WorkoutZone minimum="152" maximum="166" duration="10" durationUnit="min"/>
      <WorkoutZone minimum="166" maximum="179" duration="8" durationUnit="min"/>
      <WorkoutZone minimum="179" duration="4" durationUnit="min"/>
    </WorkoutZoneGroup>
    <Record type="HKQuantityTypeIdentifierWorkoutEffortScore" unit="appleEffortScore" startDate="2025-06-05 19:32:51 +0800" endDate="2025-06-05 20:16:56 +0800" value="7"/>
  </Workout>
</HealthData>`;

    const parser = new AppleHealthStreamParser();
    // Feed in tiny chunks to test line splitting across chunk boundaries
    for (let i = 0; i < sampleXml.length; i += 47) {
      parser.pushChunk(sampleXml.slice(i, i + 47));
    }
    const out = parser.finish('test.xml', 'apple_health_xml');

    expect(out.report.xmlClosedCleanly).toBe(true);
    expect(out.report.nestedRecordsSkipped).toBe(1);
    expect(out.report.sleepOverlapsMerged).toBeGreaterThan(0);
    expect(out.workouts).toHaveLength(1);

    const wk = out.workouts[0];
    expect(wk.sportId).toBe('basketball');
    expect(wk.appleEffortManual).toBe(7);
    expect(wk.srpeLoad).toBe(Math.round(44 * 7));
    expect(wk.hrZones?.z1).toBe(10);
    expect(wk.hrZones?.z5).toBe(4);
    expect(wk.hrLoad).toBe(10 * 1 + 12 * 2 + 10 * 3 + 8 * 4 + 4 * 5);
    expect(wk.hrLoadMethod).toBe('apple_hr_zones');

    // Sleep should be 150 + 90 + 75 = 315 min (NOT 315 + 360 InBed!)
    const day = out.dailyMetrics.find((d) => d.date === '2025-06-05');
    expect(day?.sleepTotalMin).toBe(315);
    expect(day?.sleepDeepMin).toBe(90);
    expect(day?.hrvSdnnMs).toBe(66.5);
    expect(day?.rhrBpm).toBe(53);
  });

  it('flags truncated XML without </HealthData> as xmlClosedCleanly = false', () => {
    const parser = new AppleHealthStreamParser();
    parser.pushChunk('<HealthData><Record type="HKQuantityTypeIdentifierRestingHeartRate" startDate="2025-06-05 07:00:00 +0800" value="55"/>');
    const out = parser.finish('broken.xml', 'apple_health_xml');
    expect(out.report.xmlClosedCleanly).toBe(false);
  });

  it('parses RFC 4180 CSV with quoted commas, enforces RPE bounds, and rejects unclosed quotes/GPX', () => {
    const rows = parseCsvRows('a,b,c\n1,"膝盖对准脚尖, 保持呼吸",3');
    expect(rows[1][1]).toBe('膝盖对准脚尖, 保持呼吸');

    // Unclosed quote in CSV must throw
    expect(() => parseCsvRows('a,b\n1,"unfinished')).toThrow('未闭合的双引号');

    const csv = [
      'date,sport,duration_min,avg_hr,rpe,distance_km,active_kcal,hrv_sdnn_ms,rhr_bpm,sleep_min',
      '2026-12-01,running,45,152,7,8.2,480,68,54,430',
      '2026-99-99,running,45,152,7,8.2,480,68,54,430',
      '2026-12-02,strength,50,130,15,0,300,,,',
    ].join('\n');

    const parsed = parseFormaCsvText(csv, 'test.csv');
    expect(parsed.workouts).toHaveLength(2);
    expect(parsed.workouts[0].date).toBe('2026-12-01');
    // Valid RPE 7 must actually be parsed (proving header matched!)
    expect(parsed.workouts[0].userSrpe).toBe(7);
    // Row with invalid date 2026-99-99 skipped
    expect(parsed.workouts.some((w) => w.date === '2026-99-99')).toBe(false);
    // Out-of-range RPE 15 must be ignored (not saved as 15)
    const strengthW = parsed.workouts.find((w) => w.date === '2026-12-02');
    expect(strengthW?.userSrpe).toBeUndefined();
  });

  it('rejects arbitrary plain text and truncated unclosed XML saved with .gpx extension', () => {
    expect(() => parseGpxOrTcxText('hello world not xml', 'fake.gpx')).toThrow();
    expect(() =>
      parseGpxOrTcxText('<gpx><trkpt><time>2026-12-01T18:00:00Z</time>', 'truncated.gpx')
    ).toThrow();
  });
});
