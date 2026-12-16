import { useEffect, useRef } from 'react';
import { BarChart, LineChart } from 'echarts/charts';
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  MarkPointComponent,
  ToolboxComponent,
  TooltipComponent,
} from 'echarts/components';
import * as echarts from 'echarts/core';
import type { EChartsCoreOption } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import type { AggregateResult } from '@/core/logs/aggregate';
import type { TimeBucketUnit } from '@/core/logs/aggregate';
import styles from './ChartPanel.module.css';

echarts.use([
  LineChart,
  BarChart,
  GridComponent,
  ToolboxComponent,
  TooltipComponent,
  LegendComponent,
  MarkLineComponent,
  MarkPointComponent,
  DataZoomComponent,
  CanvasRenderer,
]);

export interface ChartPanelProps {
  result: AggregateResult;
  chartType: 'line' | 'bar';
  exportName?: string;
  /** Zero-based sample on a categorical scan chart. Omit for passive log charts. */
  cursor?: number;
  onPick?: (index: number) => void;
  timeUnit?: TimeBucketUnit;
  timeZone?: string;
}

const PALETTE = ['#4f9dff', '#3ecf8e', '#e3b341', '#f0616d', '#a78bfa', '#22d3ee'];

const formatters = new Map<string, Intl.DateTimeFormat>();
export function formatTimeLabel(value: number, unit?: TimeBucketUnit, timeZone?: string): string {
  const key = timeZone ?? '';
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
    });
    formatters.set(key, formatter);
  }
  const parts = formatter.formatToParts(value);
  const p = Object.fromEntries(parts.map(part => [part.type, part.value]));
  if (unit === 'month') return p.year + '-' + p.month;
  const day = p.month + '-' + p.day;
  return unit === 'day' ? day : day + ' ' + p.hour + ':' + p.minute;
}

function formatGroupKey(
  value: string | number | null,
  type: string,
  unit?: TimeBucketUnit,
  timeZone?: string,
): string {
  if (value === null) return '（空）';
  if (type === 'date' && typeof value === 'number') {
    return formatTimeLabel(value, unit, timeZone);
  }
  return String(value);
}

function buildOption(
  result: AggregateResult,
  chartType: 'line' | 'bar',
  timeUnit?: TimeBucketUnit,
  timeZone?: string,
  showAxisName = false,
): EChartsCoreOption {
  const groupColumns = result.columns.filter((column) => !column.id.startsWith('metric:'));
  const metricColumns = result.columns.filter((column) => column.id.startsWith('metric:'));
  // Bucketed dates get evenly spaced category labels; raw dates keep a real
  // time axis so gaps between samples stay meaningful.
  const timeAxis = groupColumns.length === 1 && groupColumns[0]!.type === 'date' && !timeUnit;

  const categories = result.rows.map((row) =>
    groupColumns
      .map((column, index) => formatGroupKey(row[index] ?? null, column.type, timeUnit, timeZone))
      .join(' / '),
  );

  const series = metricColumns.map((column, metricIndex) => ({
    name: column.name,
    type: chartType,
    smooth: false,
    symbolSize: 5,
    connectNulls: false,
    data: timeAxis
      ? result.rows.map((row) => [row[0], row[groupColumns.length + metricIndex] ?? null])
      : result.rows.map((row) => row[groupColumns.length + metricIndex] ?? null),
  }));

  if (series.length === 0) {
    series.push({
      name: '行数',
      type: chartType,
      smooth: false,
      symbolSize: 5,
      connectNulls: false,
      data: [],
    });
  }

  return {
    color: PALETTE,
    animation: false,
    grid: { left: 52, right: 20, top: 36, bottom: timeAxis || showAxisName ? 48 : 28 },
    tooltip: { trigger: 'axis', renderMode: 'richText', axisPointer: { label: timeAxis ?
      { formatter: (params: { value: string | number }) => formatTimeLabel(Number(params.value), undefined, timeZone) } : undefined } },
    legend: { top: 4, type: 'scroll', textStyle: { color: '#9aa4b2', fontSize: 11 } },
    dataZoom: timeAxis
      ? [{ type: 'inside' }, { type: 'slider', height: 16, bottom: 4 }]
      : undefined,
    xAxis: timeAxis
      ? {
          type: 'time',
          axisLabel: {
            color: '#9aa4b2',
            fontSize: 11,
            hideOverlap: true,
            formatter: (value: number) => formatTimeLabel(value, timeUnit, timeZone),
          },
          axisLine: { lineStyle: { color: '#2a3040' } },
        }
      : {
          type: 'category',
          data: categories,
          name: showAxisName ? groupColumns[0]?.name : undefined,
          nameLocation: 'middle', nameGap: 30, nameTextStyle: {color:'#bbc8d5'},
          axisLabel: { color: '#9aa4b2', fontSize: 11, hideOverlap: true },
          axisLine: { lineStyle: { color: '#2a3040' } },
        },
    yAxis: {
      type: 'value',
      axisLabel: { color: '#9aa4b2', fontSize: 11 },
      splitLine: { lineStyle: { color: '#1c2130' } },
    },
    series,
  };
}

export default function ChartPanel({ result, chartType, timeUnit, timeZone, exportName, cursor, onPick }: ChartPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const pickRef = useRef(onPick);
  useEffect(() => { pickRef.current = onPick; }, [onPick]);

  useEffect(() => {
    if (!hostRef.current) return undefined;
    const chart = echarts.init(hostRef.current);
    chartRef.current = chart;
    chart.getZr().on('click', event => {
      if (!pickRef.current) return;
      const point = [event.offsetX, event.offsetY];
      if (!chart.containPixel({gridIndex: 0}, point)) return;
      const coord = chart.convertFromPixel({gridIndex: 0}, point);
      if (Array.isArray(coord) && Number.isFinite(coord[0])) pickRef.current(Math.round(coord[0]!));
    });
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(hostRef.current);
    return () => {
      observer.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  const interactive = cursor !== undefined;
  useEffect(() => {
    const option = buildOption(result, chartType, timeUnit, timeZone, interactive);
    if (exportName) {
      option.toolbox = {feature:{saveAsImage:{name:exportName, pixelRatio:2, backgroundColor:'#111a24',title:'保存 PNG'}}};
    }
    chartRef.current?.setOption(option, true);
  }, [result, chartType, timeUnit, timeZone, exportName, interactive]);

  // Update just the marker layer. Dragging must not reset the legend or rebuild scan data.
  useEffect(() => {
    if (cursor === undefined) return;
    const row = result.rows[cursor];
    const series = result.columns.slice(1).map((_, j) => ({
      markLine: {
        silent: true, symbol: 'none', animation: false, label: {show: false},
        lineStyle: {color:'#83ddd3', width:1, type:'dashed'},
        data: row && !j ? [{xAxis:cursor}] : [],
      },
      markPoint: {
        silent: true, animation: false, symbol: 'circle', symbolSize: 11,
        label: {show: false}, itemStyle: {borderColor:'#edfaff', borderWidth:2},
        data: row ? [{coord:[cursor, row[j+1]]}] : [],
      },
    }));
    chartRef.current?.setOption({series});
  }, [cursor, result, chartType, timeUnit, timeZone, exportName]);

  return <div ref={hostRef} className={styles.chart} />;
}
