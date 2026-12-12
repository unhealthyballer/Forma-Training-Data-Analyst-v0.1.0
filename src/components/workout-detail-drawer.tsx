'use client';

import React, { useEffect } from 'react';
import { X, Heart, Flame, Clock, MapPin, Gauge, Activity } from 'lucide-react';
import { useLocale } from '@/components/locale-provider';
import { SPORT_MAP, type WorkoutRecord } from '@/types/health';
import { formatDurationMin, round1 } from '@/lib/utils';

interface WorkoutDetailDrawerProps {
  workout: WorkoutRecord | null;
  onClose: () => void;
}

const ZONE_META = [
  { key: 'z1' as const, labelZh: 'Z1 恢复', labelEn: 'Z1 Recovery', color: '#64748B' },
  { key: 'z2' as const, labelZh: 'Z2 有氧基础', labelEn: 'Z2 Aerobic Base', color: '#3B82F6' },
  { key: 'z3' as const, labelZh: 'Z3 节奏耐力', labelEn: 'Z3 Tempo', color: '#10B981' },
  { key: 'z4' as const, labelZh: 'Z4 乳酸阈值', labelEn: 'Z4 Threshold', color: '#F59E0B' },
  { key: 'z5' as const, labelZh: 'Z5 无氧极限', labelEn: 'Z5 Anaerobic', color: '#EF4444' },
];

export function WorkoutDetailDrawer({ workout, onClose }: WorkoutDetailDrawerProps) {
  const { isEn, tr, sportLabel } = useLocale();

  useEffect(() => {
    if (!workout) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [workout, onClose]);

  if (!workout) return null;
  const sport = SPORT_MAP[workout.sportId] ?? SPORT_MAP.other;
  const spName = sportLabel(workout.sportId);
  const zones = workout.hrZones;
  const totalZ = zones ? Math.max(1, zones.coveredMin) : 1;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEn ? `${spName} workout details` : `${spName} 训练详情`}
        className="w-full max-w-md h-full bg-[var(--bg-surface)] border-l border-[var(--border-subtle)] p-5 overflow-y-auto flex flex-col gap-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: sport.color }}
              />
              <span className="text-base font-semibold">{spName}</span>
              <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                {workout.mode === 'assessment'
                  ? tr('考核 / 测试', 'Test / Race')
                  : tr('日常练习', 'Practice')}
              </span>
            </div>
            <div className="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
              {workout.date} · {workout.sourceName}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('关闭详情', 'Close details')}
            className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Core KPI Grid */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="forma-card-elevated p-3">
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <Clock className="w-3.5 h-3.5" /> {tr('时长', 'Duration')}
            </div>
            <div className="text-lg font-semibold tabular-nums mt-1">
              {formatDurationMin(workout.durationMin)}
            </div>
          </div>
          <div className="forma-card-elevated p-3">
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <Heart className="w-3.5 h-3.5 text-rose-500" /> {tr('平均 / 最大心率', 'Avg / Max HR')}
            </div>
            <div className="text-lg font-semibold tabular-nums mt-1">
              {workout.avgHr ? `${Math.round(workout.avgHr)}` : '—'}
              {workout.maxHr ? (
                <span className="text-xs text-[var(--text-muted)] font-normal">
                  {' '}
                  / {Math.round(workout.maxHr)} bpm
                </span>
              ) : null}
            </div>
          </div>
          <div className="forma-card-elevated p-3">
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <Flame className="w-3.5 h-3.5 text-amber-500" /> {tr('活动消耗', 'Active Energy')}
            </div>
            <div className="text-lg font-semibold tabular-nums mt-1">
              {workout.activeKcal ? `${Math.round(workout.activeKcal)} kcal` : '—'}
            </div>
          </div>
          <div className="forma-card-elevated p-3">
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <MapPin className="w-3.5 h-3.5 text-blue-500" /> {tr('距离', 'Distance')}
            </div>
            <div className="text-lg font-semibold tabular-nums mt-1">
              {workout.distanceKm != null ? `${round1(workout.distanceKm)} km` : '—'}
            </div>
          </div>
        </div>

        <div className="forma-card-elevated p-3.5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
            <Gauge className="w-3.5 h-3.5" /> {tr('训练量统计', 'Training Load')}
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <div className="text-[var(--text-muted)]">{tr('心率训练量', 'HR Load')}</div>
              <div className="text-sm font-semibold tabular-nums mt-0.5">
                {workout.hrLoad != null
                  ? isEn
                    ? `${workout.hrLoad} pts`
                    : `${workout.hrLoad} 分`
                  : tr('无心率数据', 'No HR data')}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {workout.hrLoadMethod === 'apple_hr_zones'
                  ? isEn
                    ? `HR zone coverage ${workout.hrZoneCoveragePct ?? 0}%`
                    : `心率区间覆盖 ${workout.hrZoneCoveragePct ?? 0}%`
                  : workout.hrLoadMethod === 'hr_avg_est'
                    ? tr('按平均心率估算', 'Estimated from avg HR')
                    : '—'}
              </div>
            </div>
            <div>
              <div className="text-[var(--text-muted)]">{tr('体感强度分', 'sRPE Load')}</div>
              <div className="text-sm font-semibold tabular-nums mt-0.5">
                {workout.srpeLoad != null
                  ? isEn
                    ? `${workout.srpeLoad} pts`
                    : `${workout.srpeLoad} 分`
                  : tr('未评分', 'Not rated')}
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {workout.srpeLoadMethod === 'srpe_manual'
                  ? isEn
                    ? `Check-in effort ${workout.userSrpe}/10`
                    : `打卡费力 ${workout.userSrpe}/10`
                  : workout.srpeLoadMethod === 'apple_effort_manual'
                    ? isEn
                      ? `Watch effort ${workout.appleEffortManual}/10`
                      : `手表努力分 ${workout.appleEffortManual}/10`
                    : workout.srpeLoadMethod === 'apple_effort_est'
                      ? isEn
                        ? `Estimated effort ${workout.appleEffortEst}/10`
                        : `手表估算 ${workout.appleEffortEst}/10`
                      : tr('可在今日页补录', 'Log on Today tab')}
              </div>
            </div>
          </div>
        </div>

        {/* 5-Zone HR Distribution */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" /> {tr('心率区间分布', 'Heart-Rate Zones')}
            </div>
            {zones && (
              <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                {isEn
                  ? `${round1(zones.coveredMin)}m / ${round1(workout.durationMin)}m`
                  : `区间合计 ${round1(zones.coveredMin)}m / 总时长 ${round1(workout.durationMin)}m`}
              </span>
            )}
          </div>
          {zones ? (
            <div className="space-y-2">
              {ZONE_META.map((zm, idx) => {
                const mins = zones[zm.key];
                const pct = Math.round((mins / totalZ) * 100);
                const b = zones.bounds[idx];
                const boundStr = b
                  ? b.min != null && b.max != null
                    ? `${b.min}–${b.max}`
                    : b.max != null
                      ? `<${b.max}`
                      : b.min != null
                        ? `>${b.min}`
                        : ''
                  : '';
                return (
                  <div key={zm.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="text-[var(--text-secondary)]">
                        {isEn ? zm.labelEn : zm.labelZh}{' '}
                        {boundStr && (
                          <span className="text-[11px] text-[var(--text-muted)]">
                            ({boundStr} bpm)
                          </span>
                        )}
                      </span>
                      <span className="font-medium">
                        {round1(mins)}m <span className="text-[var(--text-muted)]">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${Math.min(100, pct)}%`, backgroundColor: zm.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-[var(--text-muted)] forma-card-elevated p-3">
              {tr('本次训练没有心率区间记录。', 'No heart-rate zone breakdown recorded for this workout.')}
            </div>
          )}
        </div>

        {/* Running Dynamics / Cycling Metrics if present */}
        {workout.runningDynamics && (
          <div className="forma-card-elevated p-3.5 space-y-2">
            <div className="text-xs font-semibold text-[var(--text-secondary)]">
              {tr('跑步动力学', 'Running Dynamics')}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              {workout.runningDynamics.avgPowerW != null && (
                <div>
                  {tr('功率：', 'Power: ')}
                  {workout.runningDynamics.avgPowerW} W
                </div>
              )}
              {workout.runningDynamics.groundContactTimeMs != null && (
                <div>
                  {tr('触地时间：', 'GCT: ')}
                  {workout.runningDynamics.groundContactTimeMs} ms
                </div>
              )}
              {workout.runningDynamics.verticalOscillationCm != null && (
                <div>
                  {tr('垂直振幅：', 'Vert. Osc.: ')}
                  {workout.runningDynamics.verticalOscillationCm} cm
                </div>
              )}
              {workout.runningDynamics.strideLengthM != null && (
                <div>
                  {tr('步幅：', 'Stride: ')}
                  {workout.runningDynamics.strideLengthM} m
                </div>
              )}
            </div>
          </div>
        )}

        {workout.cyclingMetrics && (
          <div className="forma-card-elevated p-3.5 space-y-2">
            <div className="text-xs font-semibold text-[var(--text-secondary)]">
              {tr('骑行专项指标', 'Cycling Metrics')}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              {workout.cyclingMetrics.avgPowerW != null && (
                <div>
                  {tr('平均功率：', 'Avg Power: ')}
                  {workout.cyclingMetrics.avgPowerW} W
                </div>
              )}
              {workout.cyclingMetrics.avgCadenceRpm != null && (
                <div>
                  {tr('平均踏频：', 'Avg Cadence: ')}
                  {workout.cyclingMetrics.avgCadenceRpm} rpm
                </div>
              )}
            </div>
          </div>
        )}

        <div className="text-[11px] text-[var(--text-muted)] pt-2 border-t border-[var(--border-subtle)]">
          {tr('原始类型：', 'Raw Type: ')}
          {workout.rawActivityType}
        </div>
      </div>
    </div>
  );
}
