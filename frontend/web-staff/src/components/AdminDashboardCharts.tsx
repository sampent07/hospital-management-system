import { useId, useState } from 'react';
import type { DashboardResponse } from '../types/admin-api';
import { values, vi, dashboardChartText as chartText } from '../utils/adminResources';
import { Empty } from './AdminUI';

export const dashboardNumber = (value: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(value);
export const dashboardDate = (value: string) => value.split('-').reverse().slice(0, 2).join('/');
const STATUS_COLORS: Record<string, string> = { COMPLETED: '#168572', IN_PROGRESS: '#3578bd', REGISTERED: '#c48315', CANCELLED: '#cf5555' };

export function VisitTrend({ data, onSelectDay, selectedDate = '' }: { data: DashboardResponse; onSelectDay?: (date: string) => void; selectedDate?: string }) {
  const titleId = useId();
  const [focused, setFocused] = useState<string | null>(null);
  if (!data.trend.length) return <Empty/>;
  const width = Math.max(640, data.trend.length * 42);
  const chart = { left: 38, right: 16, top: 26, bottom: 204, height: 246 };
  const step = (width - chart.left - chart.right) / Math.max(data.trend.length, 1);
  const tick = Math.max(1, Math.ceil(Math.max(...data.trend.flatMap(row => [Number(row.individual || 0), Number(row.enterprise || 0)]), 1) / 4));
  const max = tick * 4;
  const barWidth = Math.min(17, step * .28);
  const y = (count: number) => chart.bottom - count / max * (chart.bottom - chart.top);
  const selected = data.trend.find(row => row.date === focused);
  return <div className="trend-visual">
    <div className="trend-tooltip" aria-live="polite">{selected ? <><strong>{dashboardDate(String(selected.date))}</strong><span>{chartText.individual}: <b>{dashboardNumber(Number(selected.individual))}</b></span><span>{chartText.enterprise}: <b>{dashboardNumber(Number(selected.enterprise))}</b></span></> : <span>{vi.periodNote}</span>}</div>
    <div className="trend-scroll" tabIndex={0} aria-label={vi.trend}>
      <svg viewBox={`0 0 ${width} ${chart.height}`} style={{ minWidth: width > 700 ? width : undefined }} aria-labelledby={titleId}>
        <title id={titleId}>{vi.trendDesc}</title>
        {[0, 1, 2, 3, 4].map(index => <g key={index}><line x1={chart.left} x2={width - chart.right} y1={y(index * tick)} y2={y(index * tick)} stroke="#e8eeed" strokeDasharray="4 5"/><text x={chart.left - 12} y={y(index * tick) + 4} textAnchor="end" className="trend-tick">{dashboardNumber(index * tick)}</text></g>)}
        {data.trend.map((row, index) => {
          const x = chart.left + step * (index + .5);
          const total = Number(row.individual || 0); const completed = Number(row.enterprise || 0); const date = String(row.date);
          const description = `${dashboardDate(date)}: ${chartText.individual} ${total}, ${chartText.enterprise} ${completed}`;
          return <g key={date} tabIndex={0} role="button" aria-label={description} onClick={() => onSelectDay?.(date)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelectDay?.(date); } }} aria-pressed={selectedDate === date} className={`trend-day ${selectedDate === date ? 'selected' : selectedDate ? 'muted' : ''}`} onFocus={() => setFocused(date)} onBlur={() => setFocused(null)} onMouseEnter={() => setFocused(date)} onMouseLeave={() => setFocused(null)}>
            <title>{description}</title>
            <rect x={x - step * .45} y={chart.top - 8} width={step * .9} height={chart.bottom - chart.top + 12} rx={7} className="trend-hit"/>
            <rect x={x - barWidth - 2} y={y(total)} width={barWidth} height={chart.bottom - y(total)} rx={4} fill="#3578bd"/>
            <rect x={x + 2} y={y(completed)} width={barWidth} height={chart.bottom - y(completed)} rx={4} fill="#9263b5"/>
            <text x={x} y={chart.bottom + 27} textAnchor="middle" className="trend-tick">{dashboardDate(date)}</text>
          </g>;
        })}
      </svg>
    </div>
  </div>;
}

export function VisitDistribution({ data }: { data: DashboardResponse }) {
  if (!data.total_visits) return <Empty/>;
  const radius = 76; const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return <div className="distribution-visual">
    <div className="donut-wrap">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle cx="100" cy="100" r={radius} fill="none" stroke="#edf2f0" strokeWidth="19"/>
        {data.visit_statuses.map(row => {
          const segment = data.total_visits ? row.count / data.total_visits * circumference : 0;
          const start = offset; offset += segment;
          return <circle key={row.status} cx="100" cy="100" r={radius} fill="none" stroke={STATUS_COLORS[row.status]} strokeWidth="19" strokeDasharray={`${segment} ${circumference - segment}`} strokeDashoffset={-start} transform="rotate(-90 100 100)"/>;
        })}
      </svg>
      <div className="donut-label"><strong>{dashboardNumber(data.total_visits)}</strong><span>{chartText.total}</span></div>
    </div>
    <div><p className="distribution-completion">{chartText.completion}: <strong>{dashboardNumber(data.completion_rate)}%</strong></p><ul className="distribution-legend" aria-label={vi.visitDistribution}>{data.visit_statuses.map(row => <li key={row.status}><span className="legend-dot" style={{ background: STATUS_COLORS[row.status] }}/><span>{values[row.status]}</span><strong>{dashboardNumber(row.count)}</strong><small>{dashboardNumber(row.percentage)}%</small></li>)}</ul></div>
  </div>;
}
