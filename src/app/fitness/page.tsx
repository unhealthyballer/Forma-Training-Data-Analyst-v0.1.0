'use client';

import React, { useMemo, useState } from 'react';
import { useTheme } from 'next-themes';
import type { EChartsOption } from 'echarts';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useApp } from '@/components/app-context';
import { useLocale } from '@/components/locale-provider';
import { EChartsBox } from '@/components/charts/echarts-box';
import { WorkoutDetailDrawer } from '@/components/workout-detail-drawer';
import type { LoadSeriesMode } from '@/lib/analytics/load-model';
import { SPORT_MAP, type WorkoutRecord } from '@/types/health';
import { addDaysISO, cn, formatDurationMin, round1 } from '@/lib/utils';

type TimeframeKey = '30d' | '90d' | '180d' | '365d' | 'all';

const TIMEFRAMES: Array<{ key: TimeframeKey; labelZh: string; labelEn: string; days: number | null }> = [
  { key: '30d', labelZh: '30 天', labelEn: '30D', days: 30 },
  { key: '90d', labelZh: '90 天', labelEn: '90D', days: 90 },
  { key: '180d', labelZh: '180 天', labelEn: '180D', days: 180 },
  { key: '365d', labelZh: '1 年', labelEn: '1Y', days: 365 },
  { key: 'all', labelZh: '全部', labelEn: 'All', days: null },
];

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function FitnessPage() {
  const { loading, workouts, dailyMetrics, hrPmc, srpePmc } = useApp();
  const { resolvedTheme } = useTheme();
  const { isEn, tr, sportLabel } = useLocale();
  const isDark = resolvedTheme !== 'light';

  const [timeframe, setTimeframe] = useState<TimeframeKey>('90d');
  const [loadMode, setLoadMode] = useState<LoadSeriesMode>('hr');
  const [selectedWorkout, setSelectedWorkout] = useState<WorkoutRecord | null>(null);

  const activePmc = loadMode === 'hr' ? hrPmc : srpePmc;

  const latestDate = useMemo(() => {
    const d1 = activePmc.latest?.date ?? '';
    const d2 = dailyMetrics[dailyMetrics.length - 1]?.date ?? '';
    return d1 > d2 ? d1 : d2;
  }, [activePmc.latest, dailyMetrics]);

  const cutoffDate = useMemo(() => {
    const tf = TIMEFRAMES.find((t) => t.key === timeframe);
    if (!tf?.days || !latestDate) return '';
    return addDaysISO(latestDate, -(tf.days - 1));
  }, [timeframe, latestDate]);

  const filteredPmc = useMemo(() => {
    if (!cutoffDate) return activePmc.points;
    return activePmc.points.filter((p) => p.date >= cutoffDate);
  }, [activePmc.points, cutoffDate]);

  const filteredWeekly = useMemo(() => {
    if (!cutoffDate) return activePmc.weekly;
    return activePmc.weekly.filter((w) => w.weekStart >= addDaysISO(cutoffDate, -6));
  }, [activePmc.weekly, cutoffDate]);

  const filteredDaily = useMemo(() => {
    if (!cutoffDate) return dailyMetrics;
    return dailyMetrics.filter((d) => d.date >= cutoffDate);
  }, [dailyMetrics, cutoffDate]);

  // Calendar month state anchored to latest workout month
  const [monthOffset, setMonthOffset] = useState(0);
  const calendarMonth = useMemo(() => {
    const baseStr = latestDate || '2026-12-01';
    const [y, m] = baseStr.split('-').map(Number);
    const dt = new Date(y, m - 1 + monthOffset, 1);
    return { year: dt.getFullYear(), month: dt.getMonth() };
  }, [latestDate, monthOffset]);

  const chartColors = useMemo(
    () => ({
      text: isDark ? '#94a3b8' : '#475569',
      grid: isDark ? '#1f2737' : '#e2e8f0',
      tooltipBg: isDark ? '#11151e' : '#ffffff',
      tooltipBorder: isDark ? '#2d384f' : '#cbd5e1',
      tooltipText: isDark ? '#f1f5f9' : '#0f172a',
    }),
    [isDark]
  );

  // 1. PMC Chart Option (CTL / ATL / TSB)
  const pmcOption = useMemo<EChartsOption>(() => {
    const dates = filteredPmc.map((p) => p.date);
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: chartColors.tooltipBg,
        borderColor: chartColors.tooltipBorder,
        textStyle: { color: chartColors.tooltipText, fontSize: 12 },
      },
      legend: {
        top: 0,
        itemGap: 10,
        textStyle: { color: chartColors.text, fontSize: 11 },
      },
      grid: { left: 50, right: 48, top: 56, bottom: 52 },
      xAxis: {
        type: 'category',
        data: dates,
        axisLine: { lineStyle: { color: chartColors.grid } },
        axisLabel: { color: chartColors.text, fontSize: 11 },
      },
      yAxis: [
        {
          type: 'value',
          name: isEn ? 'Fitness / Fatigue' : '体能 / 疲劳',
          nameGap: 10,
          nameTextStyle: { color: chartColors.text, fontSize: 10, align: 'left' },
          splitLine: { lineStyle: { color: chartColors.grid } },
          axisLabel: { color: chartColors.text, fontSize: 11 },
        },
        {
          type: 'value',
          name: isEn ? 'Form' : '恢复状态',
          nameGap: 10,
          nameTextStyle: { color: chartColors.text, fontSize: 10, align: 'right' },
          splitLine: { show: false },
          axisLabel: { color: chartColors.text, fontSize: 11 },
        },
      ],
      dataZoom: [
        { type: 'inside' },
        {
          type: 'slider',
          height: 18,
          bottom: 6,
          borderColor: chartColors.grid,
          textStyle: { color: chartColors.text, fontSize: 10 },
        },
      ],
      series: [
        {
          name: isEn ? 'Fitness (42d)' : '体能基础 (42天)',
          type: 'line',
          smooth: true,
          showSymbol: false,
          lineStyle: { width: 2.2, color: '#3B82F6' },
          itemStyle: { color: '#3B82F6' },
          data: filteredPmc.map((p) => p.ctl),
        },
        {
          name: isEn ? 'Fatigue (7d)' : '近期疲劳 (7天)',
          type: 'line',
          smooth: true,
          showSymbol: false,
          lineStyle: { width: 2, color: '#F97316' },
          itemStyle: { color: '#F97316' },
          data: filteredPmc.map((p) => p.atl),
        },
        {
          name: isEn ? 'Form (TSB)' : '恢复状态',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          showSymbol: false,
          lineStyle: { width: 1.5, color: '#10B981' },
          itemStyle: { color: '#10B981' },
          areaStyle: { color: 'rgba(16, 185, 129, 0.14)' },
          data: filteredPmc.map((p) => p.tsb),
        },
      ],
    };
  }, [filteredPmc, chartColors, isEn]);

  // 2. Weekly Load + 7d/28d Change Ratio
  const weeklyOption = useMemo<EChartsOption>(() => {
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: chartColors.tooltipBg,
        borderColor: chartColors.tooltipBorder,
        textStyle: { color: chartColors.tooltipText, fontSize: 12 },
      },
      legend: { top: 0, itemGap: 10, textStyle: { color: chartColors.text, fontSize: 11 } },
      grid: { left: 50, right: 46, top: 52, bottom: 28 },
      xAxis: {
        type: 'category',
        data: filteredWeekly.map((w) => w.weekStart.slice(5)),
        axisLine: { lineStyle: { color: chartColors.grid } },
        axisLabel: { color: chartColors.text, fontSize: 11 },
      },
      yAxis: [
        {
          type: 'value',
          name: isEn ? 'Weekly Load' : '周训练量',
          nameGap: 10,
          nameTextStyle: { color: chartColors.text, fontSize: 10, align: 'left' },
          splitLine: { lineStyle: { color: chartColors.grid } },
          axisLabel: { color: chartColors.text, fontSize: 11 },
        },
        {
          type: 'value',
          name: isEn ? '7d/28d' : '周增幅',
          min: 0,
          max: 2.2,
          nameGap: 10,
          nameTextStyle: { color: chartColors.text, fontSize: 10, align: 'right' },
          splitLine: { show: false },
          axisLabel: { color: chartColors.text, fontSize: 11 },
        },
      ],
      series: [
        {
          name: isEn ? 'Weekly Load' : '每周训练量',
          type: 'bar',
          barMaxWidth: 28,
          itemStyle: { color: loadMode === 'hr' ? '#3B82F6' : '#A855F7', borderRadius: [4, 4, 0, 0] },
          data: filteredWeekly.map((w) => Math.round(w.totalLoad)),
        },
        {
          name: isEn ? '7d/28d Ratio' : '近一周增幅',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbolSize: 5,
          lineStyle: { width: 2, color: '#F59E0B' },
          itemStyle: { color: '#F59E0B' },
          markArea: {
            silent: true,
            itemStyle: { color: 'rgba(16, 185, 129, 0.08)' },
            data: [[{ yAxis: 0.8 }, { yAxis: 1.3 }]],
          },
          data: filteredWeekly.map((w) => w.ratio7to28),
        },
      ],
    };
  }, [filteredWeekly, loadMode, chartColors, isEn]);

  // 3. HRV (SDNN · ms) + 28-day Rolling Mean
  const hrvOption = useMemo<EChartsOption>(() => {
    const rows = filteredDaily.filter((d) => d.hrvSdnnMs != null);
    const vals = rows.map((d) => d.hrvSdnnMs as number);
    const rollingMean: Array<number | null> = [];
    for (let i = 0; i < vals.length; i++) {
      const win = vals.slice(Math.max(0, i - 27), i + 1);
      rollingMean.push(
        win.length >= 7 ? round1(win.reduce((a, b) => a + b, 0) / win.length) : null
      );
    }

    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: chartColors.tooltipBg,
        borderColor: chartColors.tooltipBorder,
        textStyle: { color: chartColors.tooltipText, fontSize: 12 },
      },
      legend: { top: 0, itemGap: 10, textStyle: { color: chartColors.text, fontSize: 11 } },
      grid: { left: 44, right: 16, top: 50, bottom: 26 },
      xAxis: {
        type: 'category',
        data: rows.map((r) => r.date.slice(5)),
        axisLine: { lineStyle: { color: chartColors.grid } },
        axisLabel: { color: chartColors.text, fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        scale: true,
        splitLine: { lineStyle: { color: chartColors.grid } },
        axisLabel: { color: chartColors.text, fontSize: 10 },
      },
      series: [
        {
          name: 'HRV (SDNN ms)',
          type: 'scatter',
          symbolSize: 5,
          itemStyle: { color: 'rgba(16, 185, 129, 0.7)' },
          data: vals,
        },
        {
          name: isEn ? '28d Rolling Mean' : '28 天滚动均值',
          type: 'line',
          smooth: true,
          showSymbol: false,
          lineStyle: { width: 2, color: '#10B981' },
          itemStyle: { color: '#10B981' },
          data: rollingMean,
        },
      ],
    };
  }, [filteredDaily, chartColors, isEn]);

  // 4. RHR & VO2 Max Option
  const rhrOption = useMemo<EChartsOption>(() => {
    const rows = filteredDaily.filter((d) => d.rhrBpm != null || d.vo2Max != null);
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        backgroundColor: chartColors.tooltipBg,
        borderColor: chartColors.tooltipBorder,
        textStyle: { color: chartColors.tooltipText, fontSize: 12 },
      },
      legend: { top: 0, itemGap: 10, textStyle: { color: chartColors.text, fontSize: 11 } },
      grid: { left: 44, right: 44, top: 50, bottom: 26 },
      xAxis: {
        type: 'category',
        data: rows.map((r) => r.date.slice(5)),
        axisLine: { lineStyle: { color: chartColors.grid } },
        axisLabel: { color: chartColors.text, fontSize: 10 },
      },
      yAxis: [
        {
          type: 'value',
          name: 'RHR',
          scale: true,
          nameGap: 10,
          nameTextStyle: { color: chartColors.text, fontSize: 10, align: 'left' },
          splitLine: { lineStyle: { color: chartColors.grid } },
          axisLabel: { color: chartColors.text, fontSize: 10 },
        },
        {
          type: 'value',
          name: 'VO2',
          scale: true,
          nameGap: 10,
          nameTextStyle: { color: chartColors.text, fontSize: 10, align: 'right' },
          splitLine: { show: false },
          axisLabel: { color: chartColors.text, fontSize: 10 },
        },
      ],
      series: [
        {
          name: isEn ? 'Resting HR (bpm)' : '静息心率 (bpm)',
          type: 'line',
          smooth: true,
          connectNulls: true,
          showSymbol: false,
          lineStyle: { width: 2, color: '#F43F5E' },
          itemStyle: { color: '#F43F5E' },
          data: rows.map((r) => r.rhrBpm ?? null),
        },
        {
          name: 'VO2 Max',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          connectNulls: true,
          symbolSize: 5,
          lineStyle: { width: 2, color: '#06B6D4' },
          itemStyle: { color: '#06B6D4' },
          data: rows.map((r) => r.vo2Max ?? null),
        },
      ],
    };
  }, [filteredDaily, chartColors, isEn]);

  // 5. Sleep Stages Stacked Bar
  const sleepOption = useMemo<EChartsOption>(() => {
    const rows = filteredDaily.filter((d) => d.sleepTotalMin != null).slice(-45);
    return {
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: chartColors.tooltipBg,
        borderColor: chartColors.tooltipBorder,
        textStyle: { color: chartColors.tooltipText, fontSize: 12 },
      },
      legend: { top: 0, itemGap: 10, textStyle: { color: chartColors.text, fontSize: 11 } },
      grid: { left: 44, right: 16, top: 50, bottom: 26 },
      xAxis: {
        type: 'category',
        data: rows.map((r) => r.date.slice(5)),
        axisLine: { lineStyle: { color: chartColors.grid } },
        axisLabel: { color: chartColors.text, fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        name: isEn ? 'Hours' : '小时',
        nameTextStyle: { color: chartColors.text, fontSize: 10 },
        splitLine: { lineStyle: { color: chartColors.grid } },
        axisLabel: { color: chartColors.text, fontSize: 10 },
      },
      series: [
        {
          name: isEn ? 'Deep' : '深睡',
          type: 'bar',
          stack: 'sleep',
          itemStyle: { color: '#4F46E5' },
          data: rows.map((r) => (r.sleepDeepMin != null ? round1(r.sleepDeepMin / 60) : 0)),
        },
        {
          name: 'REM',
          type: 'bar',
          stack: 'sleep',
          itemStyle: { color: '#0EA5E9' },
          data: rows.map((r) => (r.sleepRemMin != null ? round1(r.sleepRemMin / 60) : 0)),
        },
        {
          name: isEn ? 'Core / Other' : '核心/总睡',
          type: 'bar',
          stack: 'sleep',
          itemStyle: { color: '#6366F1', opacity: 0.55 },
          data: rows.map((r) => {
            if (r.sleepCoreMin != null) return round1(r.sleepCoreMin / 60);
            const known = (r.sleepDeepMin ?? 0) + (r.sleepRemMin ?? 0);
            return round1(Math.max(0, (r.sleepTotalMin ?? 0) - known) / 60);
          }),
        },
      ],
    };
  }, [filteredDaily, chartColors, isEn]);

  // Build Interactive Monthly Training Calendar
  const calendarWeeks = useMemo(() => {
    const { year, month } = calendarMonth;
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startDow = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1;
    const gridStart = new Date(year, month, 1 - startDow);

    const workoutsByDate = new Map<string, WorkoutRecord[]>();
    for (const w of workouts) {
      const list = workoutsByDate.get(w.date) ?? [];
      list.push(w);
      workoutsByDate.set(w.date, list);
    }

    const weeks: Array<{
      days: Array<{ date: string; dayNum: number; inMonth: boolean; items: WorkoutRecord[] }>;
      weekDurationMin: number;
      weekLoad: number;
    }> = [];

    const cursor = new Date(gridStart);
    while (cursor <= lastDay || weeks.length < 5) {
      const days = [];
      let weekDurationMin = 0;
      let weekLoad = 0;
      for (let d = 0; d < 7; d++) {
        const y = cursor.getFullYear();
        const m = cursor.getMonth();
        const dayNum = cursor.getDate();
        const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
        const items = workoutsByDate.get(iso) ?? [];
        for (const it of items) {
          weekDurationMin += it.durationMin;
          weekLoad += loadMode === 'hr' ? (it.hrLoad ?? 0) : (it.srpeLoad ?? 0);
        }
        days.push({ date: iso, dayNum, inMonth: m === month, items });
        cursor.setDate(cursor.getDate() + 1);
      }
      weeks.push({ days, weekDurationMin: Math.round(weekDurationMin), weekLoad: Math.round(weekLoad) });
      if (cursor > lastDay && cursor.getDay() === 1) break;
      if (weeks.length >= 6) break;
    }
    return weeks;
  }, [calendarMonth, workouts, loadMode]);

  const methodDesc = isEn
    ? loadMode === 'hr'
      ? 'Heart-Rate Load (weighted 5-zone watch minutes, tracked separately from sRPE)'
      : 'Subjective Effort Load (Duration × RPE 1–10, prioritizing your manual check-ins)'
    : activePmc.methodDescription;

  const unitDisplay = isEn ? 'pts' : activePmc.unitLabel;

  if (loading) {
    return (
      <div className="py-20 text-center text-sm text-[var(--text-muted)]">
        {tr('正在计算负荷曲线…', 'Computing fitness & fatigue curves…')}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            {tr('体能与恢复趋势', 'Fitness & Recovery Trends')}
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">{methodDesc}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Explicit Load Mode Toggle */}
          <div className="inline-flex rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setLoadMode('hr')}
              className={cn(
                'px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer',
                loadMode === 'hr'
                  ? 'bg-[var(--accent-fitness)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              {tr('心率训练量', 'HR Load')}
            </button>
            <button
              type="button"
              onClick={() => setLoadMode('srpe')}
              className={cn(
                'px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer',
                loadMode === 'srpe'
                  ? 'bg-[var(--accent-load)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              {tr('体感强度分', 'sRPE Load')}
            </button>
          </div>

          {/* Timeframe Switcher */}
          <div className="inline-flex rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-0.5 text-xs">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf.key}
                type="button"
                onClick={() => setTimeframe(tf.key)}
                className={cn(
                  'px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer',
                  timeframe === tf.key
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                )}
              >
                {isEn ? tf.labelEn : tf.labelZh}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* PMC Performance Management Chart */}
      <section className="forma-card p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold">
            {tr('体能基础与疲劳趋势', 'Fitness, Fatigue & Form')}
          </div>
          <div className="flex items-center gap-3 text-xs tabular-nums">
            <span className="text-[var(--accent-fitness)] font-medium">
              {tr('体能', 'Fitness')} {activePmc.latest?.ctl ?? '—'}
            </span>
            <span className="text-[var(--accent-fatigue)] font-medium">
              {tr('疲劳', 'Fatigue')} {activePmc.latest?.atl ?? '—'}
            </span>
            <span className="text-[var(--accent-form)] font-medium">
              {tr('恢复', 'Form')}{' '}
              {activePmc.latest
                ? `${activePmc.latest.tsb > 0 ? '+' : ''}${activePmc.latest.tsb}`
                : '—'}
            </span>
          </div>
        </div>
        {filteredPmc.length > 0 ? (
          <EChartsBox option={pmcOption} height={310} />
        ) : (
          <div className="h-[220px] flex items-center justify-center text-xs text-[var(--text-muted)]">
            {tr('当前统计方式下暂无足够训练记录', 'Not enough workouts under this load mode yet')}
          </div>
        )}
      </section>

      {/* Weekly Load + Change Ratio */}
      <section className="forma-card p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">
              {tr('每周训练量与增幅', 'Weekly Load & Ramp Ratio')}
            </h2>
            <span className="text-xs text-[var(--text-muted)] hidden sm:inline">
              {tr('绿色区 0.8–1.3× 为常规节奏参考', 'Green band 0.8–1.3× indicates steady progression')}
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs tabular-nums text-[var(--text-secondary)]">
            <span>
              {tr('节奏单调度：', 'Monotony: ')}
              <strong>{activePmc.latest?.monotony7d ?? '—'}</strong>
            </span>
          </div>
        </div>
        {filteredWeekly.length > 0 ? (
          <EChartsBox option={weeklyOption} height={250} />
        ) : (
          <div className="h-[180px] flex items-center justify-center text-xs text-[var(--text-muted)]">
            {tr('暂无周汇总数据', 'No weekly totals yet')}
          </div>
        )}
      </section>

      {/* Physiological Baselines 3-Panel Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <section className="forma-card p-4 space-y-2">
          <div className="text-sm font-semibold">{tr('心率变异性 (HRV)', 'HRV (SDNN)')}</div>
          <EChartsBox option={hrvOption} height={220} />
        </section>
        <section className="forma-card p-4 space-y-2">
          <div className="text-sm font-semibold">
            {tr('静息心率 & 最大摄氧量', 'Resting HR & VO2 Max')}
          </div>
          <EChartsBox option={rhrOption} height={220} />
        </section>
        <section className="forma-card p-4 space-y-2">
          <div className="text-sm font-semibold">
            {tr('睡眠结构（近 45 天）', 'Sleep Stages (Last 45d)')}
          </div>
          <EChartsBox option={sleepOption} height={220} />
        </section>
      </div>

      {/* Interactive Monthly Training Calendar */}
      <section className="forma-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">
            {tr('训练日历（点击任意训练看心率详情）', 'Training Calendar (click any session for details)')}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMonthOffset((v) => v - 1)}
              aria-label={tr('上一月', 'Previous month')}
              className="p-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--border-subtle)] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-semibold tabular-nums min-w-[84px] text-center">
              {isEn
                ? `${MONTHS_EN[calendarMonth.month]} ${calendarMonth.year}`
                : `${calendarMonth.year} 年 ${calendarMonth.month + 1} 月`}
            </span>
            <button
              type="button"
              onClick={() => setMonthOffset((v) => v + 1)}
              aria-label={tr('下一月', 'Next month')}
              className="p-1.5 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--border-subtle)] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[680px]">
            <div className="grid grid-cols-8 gap-1.5 text-[11px] font-medium text-[var(--text-muted)] pb-1.5">
              {(isEn
                ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Weekly']
                : ['周一', '周二', '周三', '周四', '周五', '周六', '周日', '周汇总']
              ).map((d) => (
                <div key={d} className="px-1.5">
                  {d}
                </div>
              ))}
            </div>
            <div className="space-y-1.5">
              {calendarWeeks.map((wk, wIdx) => (
                <div key={wIdx} className="grid grid-cols-8 gap-1.5">
                  {wk.days.map((day) => (
                    <div
                      key={day.date}
                      className={cn(
                        'min-h-[78px] rounded-lg border p-1.5 flex flex-col gap-1',
                        day.inMonth
                          ? 'bg-[var(--bg-subtle)] border-[var(--border-subtle)]'
                          : 'bg-transparent border-[var(--border-subtle)]/40 opacity-50'
                      )}
                    >
                      <div className="text-[11px] tabular-nums text-[var(--text-muted)]">
                        {day.dayNum}
                      </div>
                      <div className="space-y-1">
                        {day.items.map((item) => {
                          const sp = SPORT_MAP[item.sportId] ?? SPORT_MAP.other;
                          const spName = sportLabel(item.sportId);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setSelectedWorkout(item)}
                              className="w-full text-left px-1.5 py-1 rounded text-[10px] leading-tight font-medium text-white truncate cursor-pointer hover:opacity-90 transition-opacity"
                              style={{ backgroundColor: sp.color }}
                              title={`${spName} ${formatDurationMin(item.durationMin)}`}
                            >
                              {spName} {Math.round(item.durationMin)}m
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  {/* Weekly Rollup Cell */}
                  <div className="min-h-[78px] rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-2 flex flex-col justify-center tabular-nums">
                    <div className="text-[11px] text-[var(--text-muted)]">{tr('时长', 'Time')}</div>
                    <div className="text-xs font-semibold">
                      {wk.weekDurationMin > 0 ? formatDurationMin(wk.weekDurationMin) : '—'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] mt-1">{tr('负荷', 'Load')}</div>
                    <div className="text-xs font-semibold text-[var(--accent-fitness)]">
                      {wk.weekLoad > 0 ? `${wk.weekLoad} ${unitDisplay}` : '—'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <WorkoutDetailDrawer workout={selectedWorkout} onClose={() => setSelectedWorkout(null)} />
    </div>
  );
}
