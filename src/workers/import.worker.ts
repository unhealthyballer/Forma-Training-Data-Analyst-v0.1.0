import {
  createBlobReader,
  streamParseAppleHealthXml,
  streamParseAppleHealthZip,
  type StreamProgress,
} from '@/lib/parsers/zip-reader';
import {
  parseFitFile,
  parseFormaCsvText,
  parseGpxOrTcxText,
} from '@/lib/parsers/fit-gpx-csv';
import type {
  DailyMetricRecord,
  ImportQualityReport,
  WorkoutRecord,
} from '@/types/health';

export type WorkerInboundMessage =
  | { type: 'start'; file: File }
  | { type: 'cancel' };

export type WorkerOutboundMessage =
  | { type: 'progress'; progress: StreamProgress }
  | {
      type: 'complete';
      workouts: WorkoutRecord[];
      dailyMetrics: DailyMetricRecord[];
      report: ImportQualityReport;
    }
  | { type: 'error'; message: string };

let currentController: AbortController | null = null;

self.onmessage = async (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;
  if (msg.type === 'cancel') {
    currentController?.abort();
    currentController = null;
    return;
  }

  if (msg.type === 'start') {
    currentController?.abort();
    currentController = new AbortController();
    const { file } = msg;
    const lower = file.name.toLowerCase();

    try {
      const onProgress = (progress: StreamProgress) => {
        self.postMessage({ type: 'progress', progress } satisfies WorkerOutboundMessage);
      };

      let result: {
        workouts: WorkoutRecord[];
        dailyMetrics: DailyMetricRecord[];
        report: ImportQualityReport;
      };

      if (lower.endsWith('.zip')) {
        result = await streamParseAppleHealthZip(createBlobReader(file), file.name, {
          signal: currentController.signal,
          onProgress,
        });
      } else if (lower.endsWith('.xml')) {
        result = await streamParseAppleHealthXml(createBlobReader(file), file.name, {
          signal: currentController.signal,
          onProgress,
        });
      } else if (lower.endsWith('.fit')) {
        const buf = await file.arrayBuffer();
        result = await parseFitFile(buf, file.name);
      } else if (lower.endsWith('.gpx') || lower.endsWith('.tcx')) {
        const txt = await file.text();
        result = parseGpxOrTcxText(txt, file.name);
      } else if (lower.endsWith('.csv')) {
        const txt = await file.text();
        result = parseFormaCsvText(txt, file.name);
      } else {
        throw new Error(`暂不支持该文件格式：${file.name}（支持 .zip / .xml / .fit / .gpx / .tcx / .csv）`);
      }

      self.postMessage({
        type: 'complete',
        workouts: result.workouts,
        dailyMetrics: result.dailyMetrics,
        report: result.report,
      } satisfies WorkerOutboundMessage);
    } catch (err) {
      self.postMessage({
        type: 'error',
        message: err instanceof Error ? err.message : String(err),
      } satisfies WorkerOutboundMessage);
    } finally {
      currentController = null;
    }
  }
};
