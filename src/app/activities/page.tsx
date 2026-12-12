'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileUp,
  HardDrive,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { useApp } from '@/components/app-context';
import { useLocale } from '@/components/locale-provider';
import { WorkoutDetailDrawer } from '@/components/workout-detail-drawer';
import { generateFormaCsvTemplate } from '@/lib/parsers/fit-gpx-csv';
import type { StreamProgress } from '@/lib/parsers/zip-reader';
import type {
  WorkerInboundMessage,
  WorkerOutboundMessage,
} from '@/workers/import.worker';
import { SPORT_CATALOG, SPORT_MAP, type SportId, type WorkoutRecord } from '@/types/health';
import { cn, formatDurationMin } from '@/lib/utils';

export default function ActivitiesPage() {
  const { namespace, workouts, importReport, persistence, commitImport, appendImport } = useApp();
  const { isEn, tr, sportLabel } = useLocale();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const cancelledRef = useRef(false);
  const activeJobIdRef = useRef(0);

  const [importStage, setImportStage] = useState<'idle' | 'parsing' | 'committing'>('idle');
  const importing = importStage !== 'idle';
  const [progress, setProgress] = useState<StreamProgress | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  const [sportFilter, setSportFilter] = useState<SportId | 'all'>('all');
  const [query, setQuery] = useState('');
  const [selectedWorkout, setSelectedWorkout] = useState<WorkoutRecord | null>(null);

  useEffect(() => {
    return () => {
      activeJobIdRef.current += 1;
      cancelledRef.current = true;
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  const handleFile = (file: File) => {
    if (importStage !== 'idle') return;
    setImportError(null);
    setImportSuccess(null);
    cancelledRef.current = false;
    workerRef.current?.terminate();
    const jobId = ++activeJobIdRef.current;
    setImportStage('parsing');
    setProgress({
      phase: 'scanning_zip',
      bytesProcessed: 0,
      totalBytes: file.size,
      linesScanned: 0,
      workoutsFound: 0,
    });

    const worker = new Worker(new URL('../../workers/import.worker.ts', import.meta.url));
    workerRef.current = worker;

    worker.onmessage = async (ev: MessageEvent<WorkerOutboundMessage>) => {
      if (cancelledRef.current || activeJobIdRef.current !== jobId) return;
      const msg = ev.data;
      if (msg.type === 'progress') {
        setProgress(msg.progress);
      } else if (msg.type === 'complete') {
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
        try {
          if (cancelledRef.current || activeJobIdRef.current !== jobId) return;
          const isFullArchive =
            msg.report.sourceFormat === 'apple_health_zip' ||
            msg.report.sourceFormat === 'apple_health_xml';

          if (isFullArchive) {
            if (
              namespace === 'personal' &&
              workouts.length > 0 &&
              !window.confirm(
                isEn
                  ? `"My Data" already has ${workouts.length} workouts. Importing a full Apple Health archive will replace the existing batch. Continue?`
                  : `当前「我的数据」已有 ${workouts.length} 条记录，导入完整 Apple Health 导出包将替换现有批次，确认继续吗？`
              )
            ) {
              setImportError(
                tr('已取消替换，原有本地数据未受影响。', 'Replacement canceled. Your existing data is untouched.')
              );
              return;
            }
            setImportStage('committing');
            const batchId = `imp_${Date.now()}`;
            await commitImport(batchId, msg.workouts, msg.dailyMetrics, msg.report);
            if (activeJobIdRef.current === jobId) {
              setImportSuccess(
                isEn
                  ? `Imported ${msg.report.workoutCount} workouts and ${msg.dailyMetrics.length} daily summaries into "My Data".`
                  : `导入成功：${msg.report.workoutCount} 次训练，${msg.dailyMetrics.length} 天生理汇总（已原子切换至「我的数据」）。`
              );
            }
          } else {
            setImportStage('committing');
            await appendImport(msg.workouts, msg.dailyMetrics, msg.report);
            if (activeJobIdRef.current === jobId) {
              setImportSuccess(
                isEn
                  ? `Merged ${msg.report.workoutCount} workouts and ${msg.dailyMetrics.length} daily metrics (existing history preserved).`
                  : `已增量合并 ${msg.report.workoutCount} 次训练，${msg.dailyMetrics.length} 天生理汇总（已保留原有记录）。`
              );
            }
          }
        } catch (err) {
          if (activeJobIdRef.current === jobId) {
            setImportError(err instanceof Error ? err.message : String(err));
          }
        } finally {
          if (activeJobIdRef.current === jobId) {
            setImportStage('idle');
          }
        }
      } else if (msg.type === 'error') {
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
        if (activeJobIdRef.current === jobId) {
          setImportError(msg.message);
          setImportStage('idle');
        }
      }
    };

    worker.onerror = (err) => {
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
      if (cancelledRef.current || activeJobIdRef.current !== jobId) return;
      setImportError(err.message || tr('后台解析 Worker 异常中断', 'Background parser worker stopped unexpectedly'));
      setImportStage('idle');
    };

    worker.postMessage({ type: 'start', file } satisfies WorkerInboundMessage);
  };

  const handleCancel = () => {
    if (importStage !== 'parsing') return;
    activeJobIdRef.current += 1;
    cancelledRef.current = true;
    workerRef.current?.postMessage({ type: 'cancel' } satisfies WorkerInboundMessage);
    workerRef.current?.terminate();
    workerRef.current = null;
    setImportStage('idle');
    setImportError(
      tr('已取消解析，原有本地数据未受任何影响。', 'Parsing canceled. Existing local data was not modified.')
    );
  };

  const downloadCsvTemplate = () => {
    const csv = generateFormaCsvTemplate();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'forma-standard-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredWorkouts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return workouts
      .filter((w) => {
        if (sportFilter !== 'all' && w.sportId !== sportFilter) return false;
        if (!q) return true;
        const sp = SPORT_MAP[w.sportId] ?? SPORT_MAP.other;
        return (
          w.date.includes(q) ||
          sp.nameZh.toLowerCase().includes(q) ||
          sp.nameEn.toLowerCase().includes(q) ||
          w.sourceName.toLowerCase().includes(q)
        );
      })
      .slice()
      .reverse();
  }, [workouts, sportFilter, query]);

  const pct =
    progress && progress.totalBytes > 0
      ? Math.min(100, Math.round((progress.bytesProcessed / progress.totalBytes) * 100))
      : 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight">
          {tr('记录与数据导入', 'Activities & Local Import')}
        </h1>
        <button
          type="button"
          onClick={downloadCsvTemplate}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-medium hover:bg-[var(--bg-elevated)] cursor-pointer self-start"
        >
          <Download className="w-3.5 h-3.5" /> {tr('下载标准 CSV 模板', 'Download CSV Template')}
        </button>
      </div>

      {/* Importer + Data Quality 2-Column */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Dropzone */}
        <section className="lg:col-span-6 forma-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{tr('多格式本地导入', 'Multi-Format Local Import')}</h2>
            <span className="text-[11px] text-emerald-500 font-medium">
              {tr('100% 本地解析 · 零上传', '100% Local · Zero Upload')}
            </span>
          </div>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f && !importing) handleFile(f);
            }}
            onClick={() => !importing && fileInputRef.current?.click()}
            className={cn(
              'border-2 border-dashed rounded-xl p-6 text-center transition-colors cursor-pointer space-y-2',
              importing
                ? 'border-[var(--accent-fitness)] bg-[var(--accent-fitness)]/5 cursor-default'
                : 'border-[var(--border-strong)] hover:border-[var(--accent-brand)] bg-[var(--bg-subtle)]'
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,.xml,.fit,.gpx,.tcx,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = '';
              }}
            />
            <FileUp className="w-8 h-8 mx-auto text-[var(--accent-brand)]" />
            <div className="text-sm font-medium">
              {tr('拖拽文件到此处，或点击选择本地文件', 'Drop your health export here, or click to select')}
            </div>
            <div className="flex flex-wrap justify-center gap-1.5 pt-1">
              {['Apple Health .zip / .xml', 'Garmin / COROS .fit', '.gpx / .tcx', 'Forma .csv'].map(
                (fmt) => (
                  <span
                    key={fmt}
                    className="px-2 py-0.5 rounded bg-[var(--bg-elevated)] text-[11px] text-[var(--text-secondary)] font-medium"
                  >
                    {fmt}
                  </span>
                )
              )}
            </div>
          </div>

          {/* Live Streaming Progress */}
          {importing && progress && (
            <div className="forma-card-elevated p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">
                  {progress.phase === 'scanning_zip'
                    ? tr('正在读取 ZIP 中央目录…', 'Scanning ZIP directory…')
                    : progress.phase === 'streaming_xml'
                      ? isEn
                        ? `Streaming ${progress.selectedEntryName ?? 'XML'}…`
                        : `流式扫描 ${progress.selectedEntryName ?? 'XML'}…`
                      : tr('正在汇总指标并原子落库…', 'Aggregating metrics & committing…')}
                </span>
                <span className="tabular-nums font-semibold">{pct}%</span>
              </div>
              <div className="h-2 rounded-full bg-[var(--bg-surface)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent-brand)] transition-all duration-150"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
                <span>
                  {isEn
                    ? `${progress.linesScanned.toLocaleString()} lines · ${progress.workoutsFound} workouts`
                    : `已扫描 ${progress.linesScanned.toLocaleString()} 行 · 发现 ${progress.workoutsFound} 次训练`}
                </span>
                {importStage === 'committing' ? (
                  <span className="text-[var(--text-secondary)]">
                    {tr('正在安全写入本地数据库，请稍候…', 'Committing safely to IndexedDB…')}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="text-rose-500 hover:underline cursor-pointer"
                  >
                    {tr('取消导入', 'Cancel')}
                  </button>
                )}
              </div>
            </div>
          )}

          {importError && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-500 flex items-start gap-2">
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{importError}</span>
            </div>
          )}

          {importSuccess && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-500 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{importSuccess}</span>
            </div>
          )}
        </section>

        {/* Data Quality Center */}
        <section className="lg:col-span-6 forma-card p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{tr('数据概览', 'Data Overview')}</h2>
            <span className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
              <HardDrive className="w-3.5 h-3.5" />
              {persistence.persisted
                ? tr('本地持久化', 'Persistent Storage')
                : tr('本地缓存', 'Browser Storage')}
            </span>
          </div>

          {importReport ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs tabular-nums">
                <div className="forma-card-elevated p-3">
                  <div className="text-[var(--text-muted)]">{tr('日期范围', 'Date Range')}</div>
                  <div className="font-semibold mt-0.5">
                    {importReport.dateRange.start || '—'} → {importReport.dateRange.end || '—'}
                  </div>
                </div>
                <div className="forma-card-elevated p-3">
                  <div className="text-[var(--text-muted)]">{tr('含心率区间', 'With HR Zones')}</div>
                  <div className="font-semibold mt-0.5">
                    {importReport.workoutsWithZones} / {importReport.workoutCount}
                  </div>
                </div>
                <div className="forma-card-elevated p-3">
                  <div className="text-[var(--text-muted)]">{tr('含强度评分', 'With Effort Score')}</div>
                  <div className="font-semibold mt-0.5">
                    {importReport.workoutsWithEffort} / {importReport.workoutCount}
                  </div>
                </div>
                <div className="forma-card-elevated p-3">
                  <div className="text-[var(--text-muted)]">
                    {tr('HRV / 静息心率 / 睡眠', 'HRV / RHR / Sleep')}
                  </div>
                  <div className="font-semibold mt-0.5">
                    {importReport.daysWithHrv} / {importReport.daysWithRhr} / {importReport.daysWithSleep}{' '}
                    {tr('天', 'd')}
                  </div>
                </div>
                <div className="forma-card-elevated p-3">
                  <div className="text-[var(--text-muted)]">{tr('自动去重', 'Deduplicated')}</div>
                  <div className="font-semibold mt-0.5">
                    {isEn
                      ? `${importReport.nestedRecordsSkipped + importReport.sleepOverlapsMerged} overlaps`
                      : `已合并重复 ${importReport.nestedRecordsSkipped + importReport.sleepOverlapsMerged} 条`}
                  </div>
                </div>
                <div className="forma-card-elevated p-3">
                  <div className="text-[var(--text-muted)]">{tr('文件完整性', 'File Integrity')}</div>
                  <div className="font-semibold mt-0.5 text-emerald-500">
                    {importReport.xmlClosedCleanly ? tr('校验通过', 'Verified') : tr('不完整', 'Incomplete')}
                  </div>
                </div>
              </div>

              {importReport.warnings.length > 0 && (
                <div className="space-y-1.5">
                  {importReport.warnings.slice(0, 2).map((w, idx) => (
                    <div
                      key={idx}
                      className="text-xs text-[var(--text-secondary)] flex items-start gap-1.5 bg-[var(--bg-elevated)] rounded-lg px-3 py-2"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="py-10 text-center text-sm text-[var(--text-muted)]">
              {tr(
                '上传设备导出文件后，将在此展示数据统计与完整性检查。',
                'Upload a watch export to inspect data coverage and integrity checks.'
              )}
            </div>
          )}
        </section>
      </div>

      {/* Filterable Activity Table */}
      <section className="forma-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">
            {isEn
              ? `Workouts (${filteredWorkouts.length} · click a row for HR zones & dynamics)`
              : `训练明细（${filteredWorkouts.length} 条 · 点击行查看心率区间与动力学详情）`}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tr('搜索日期 / 运动 / 来源', 'Search date / sport / source')}
                className="forma-input pl-8 py-1.5 text-xs w-44"
              />
            </div>
            <select
              value={sportFilter}
              onChange={(e) => setSportFilter(e.target.value as SportId | 'all')}
              className="forma-input py-1.5 text-xs"
            >
              <option value="all">{tr('全部运动', 'All Sports')}</option>
              {SPORT_CATALOG.map((s) => (
                <option key={s.id} value={s.id}>
                  {isEn ? s.nameEn : s.nameZh}
                </option>
              ))}
              <option value="other">{tr('其他运动', 'Other')}</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)] text-left">
                <th className="py-2 pr-3 font-medium">{tr('日期', 'Date')}</th>
                <th className="py-2 pr-3 font-medium">{tr('项目', 'Sport')}</th>
                <th className="py-2 pr-3 font-medium">{tr('时长', 'Duration')}</th>
                <th className="py-2 pr-3 font-medium">{tr('平均心率', 'Avg HR')}</th>
                <th className="py-2 pr-3 font-medium">{tr('心率训练量', 'HR Load')}</th>
                <th className="py-2 pr-3 font-medium">{tr('体感强度分', 'sRPE')}</th>
                <th className="py-2 font-medium hidden md:table-cell">{tr('来源设备', 'Source')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {filteredWorkouts.slice(0, 120).map((w) => {
                const sp = SPORT_MAP[w.sportId] ?? SPORT_MAP.other;
                return (
                  <tr
                    key={w.id}
                    onClick={() => setSelectedWorkout(w)}
                    className="hover:bg-[var(--bg-elevated)]/70 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 pr-3 tabular-nums whitespace-nowrap">{w.date}</td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: sp.color }}
                        />
                        {sportLabel(w.sportId)}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums whitespace-nowrap">
                      {formatDurationMin(w.durationMin)}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums whitespace-nowrap">
                      {w.avgHr ? `${Math.round(w.avgHr)} bpm` : '—'}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums whitespace-nowrap font-medium text-[var(--accent-fitness)]">
                      {w.hrLoad != null ? `${w.hrLoad}` : '—'}
                    </td>
                    <td className="py-2.5 pr-3 tabular-nums whitespace-nowrap font-medium text-[var(--accent-load)]">
                      {w.srpeLoad != null ? `${w.srpeLoad}` : '—'}
                    </td>
                    <td className="py-2.5 text-[var(--text-muted)] hidden md:table-cell truncate max-w-[180px]">
                      {w.sourceName}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filteredWorkouts.length > 120 && (
            <div className="text-center text-[11px] text-[var(--text-muted)] pt-3">
              {isEn
                ? `Showing latest 120 of ${filteredWorkouts.length} workouts. Use search or filters above.`
                : `当前展示最新 120 条（共 ${filteredWorkouts.length} 条），可使用上方筛选精确查找。`}
            </div>
          )}
        </div>
      </section>

      <WorkoutDetailDrawer workout={selectedWorkout} onClose={() => setSelectedWorkout(null)} />
    </div>
  );
}
