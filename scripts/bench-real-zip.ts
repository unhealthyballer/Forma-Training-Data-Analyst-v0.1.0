import fs from 'node:fs/promises';
import {
  streamParseAppleHealthZip,
  type RandomAccessReader,
} from '@/lib/parsers/zip-reader';

const DEFAULT_ZIP_PATH = '/Users/qinruida/Desktop/导出.zip';
const ZIP_PATH = process.argv[2] ?? process.env.APPLE_HEALTH_ZIP ?? DEFAULT_ZIP_PATH;
const IS_DEFAULT_FIXTURE = ZIP_PATH === DEFAULT_ZIP_PATH;

async function main() {
  const fh = await fs.open(ZIP_PATH, 'r');
  try {
    const stat = await fh.stat();
    const reader: RandomAccessReader = {
      size: stat.size,
      async readSlice(offset: number, length: number): Promise<Uint8Array> {
        const buf = Buffer.allocUnsafe(Math.min(length, stat.size - offset));
        const { bytesRead } = await fh.read(buf, 0, buf.length, offset);
        return new Uint8Array(buf.buffer, buf.byteOffset, bytesRead);
      },
    };

    const t0 = performance.now();
    let peakRss = process.memoryUsage().rss;
    const out = await streamParseAppleHealthZip(reader, '导出.zip', {
      onProgress: () => {
        const rss = process.memoryUsage().rss;
        if (rss > peakRss) peakRss = rss;
      },
    });
    const elapsedSec = ((performance.now() - t0) / 1000).toFixed(2);
    const peakMb = (peakRss / (1024 * 1024)).toFixed(1);

    console.log('=== REAL APPLE HEALTH ZIP BENCHMARK ===');
    console.log('Selected Entry:', out.selectedEntryName);
    console.log('Elapsed:', `${elapsedSec}s`, '| Peak RSS:', `${peakMb} MB`);
    console.log('xmlClosedCleanly:', out.report.xmlClosedCleanly);
    console.log('Date Range:', out.report.dateRange.start, '->', out.report.dateRange.end);
    console.log('Workouts:', out.report.workoutCount);
    console.log('Workouts w/ HR Zones:', out.report.workoutsWithZones);
    console.log('Workouts w/ Effort:', out.report.workoutsWithEffort);
    console.log('Nested Records Skipped:', out.report.nestedRecordsSkipped);
    console.log('Sleep Overlaps Merged:', out.report.sleepOverlapsMerged);
    console.log('Days w/ HRV (SDNN):', out.report.daysWithHrv);
    console.log('Days w/ RHR:', out.report.daysWithRhr);
    console.log('Days w/ Sleep:', out.report.daysWithSleep);

    if (!out.report.xmlClosedCleanly) throw new Error('xmlClosedCleanly expected true');
    if (out.report.workoutCount <= 0) {
      throw new Error(`Expected workoutCount > 0, got ${out.report.workoutCount}`);
    }

    if (IS_DEFAULT_FIXTURE) {
      if (out.report.workoutCount !== 1094) {
        throw new Error(`Expected 1094 workouts, got ${out.report.workoutCount}`);
      }
      if (out.report.workoutsWithZones !== 761) {
        throw new Error(`Expected 761 workoutsWithZones, got ${out.report.workoutsWithZones}`);
      }
      if (out.report.nestedRecordsSkipped < 150) {
        throw new Error(`Expected >=150 nestedRecordsSkipped, got ${out.report.nestedRecordsSkipped}`);
      }
      if (out.report.sleepOverlapsMerged <= 0) {
        throw new Error(`Expected sleepOverlapsMerged > 0, got ${out.report.sleepOverlapsMerged}`);
      }
      if (out.report.daysWithHrv <= 100) {
        throw new Error(`Expected daysWithHrv > 100, got ${out.report.daysWithHrv}`);
      }
    }

    console.log('ALL REAL-DATA ASSERTIONS PASSED!');
  } finally {
    await fh.close();
  }
}

main().catch((err) => {
  console.error('BENCHMARK FAILED:', err);
  process.exit(1);
});
