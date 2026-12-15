import { useEffect, useRef } from 'react';
import { LineChart, ScatterChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { init, use } from 'echarts/core';
import type { SampleStats } from '@/core/research/association';
import styles from './research.module.css';

use([LineChart, ScatterChart, GridComponent, TooltipComponent, CanvasRenderer]);

export function fmt(v: number) {
  return String(Number(v.toPrecision(5)));
}

export function equation({slope, intercept}: {slope: number; intercept: number}) {
  return 'ŷ = ' + fmt(slope) + ' x ' + (intercept < 0 ? '− ' : '+ ') + fmt(Math.abs(intercept));
}

export default function Scatter({ stats, showFit }: { stats: SampleStats; showFit: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!host.current) return;
    const chart = init(host.current);
    const { fit } = stats;
    const axis = {
      type: 'value', scale: true, splitNumber: 5,
      axisLabel: { color: '#9fb2c6', hideOverlap: true, formatter: fmt },
      splitLine: { lineStyle: { color: '#213142' } },
    };
    chart.setOption({
      animation: false,
      grid: { top: 16, bottom: 12, left: 12, right: 22, containLabel: true },
      tooltip: {
        trigger: 'item', renderMode: 'richText', confine: true,
        formatter: (item: { value: number[] }) => {
          const [x,y,row] = item.value;
          return '数据行 ' + row + '\nX    ' + fmt(x!) + '\nY    ' + fmt(y!);
        },
      },
      xAxis: axis, yAxis: axis,
      series: [
        {
          type: 'scatter', data: stats.points, encode: { x: 0, y: 1 },
          symbolSize: stats.points.length > 300 ? 5 : 9,
          itemStyle: { color: '#63cdfa', opacity: stats.points.length > 300 ? 0.55 : 0.86 },
        },
        ...(fit && showFit ? [{
          type: 'line', showSymbol: false, silent: true, tooltip: { show: false },
          lineStyle: { color: '#c7a5ff', width: 2 },
          data: [fit.minX, fit.maxX].map(x => [x, fit.slope * x + fit.intercept]),
        }] : []),
      ],
    });
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(host.current);
    return () => { observer.disconnect(); chart.dispose(); };
  }, [stats, showFit]);
  return <div ref={host} className={styles.plot} role="img"
    aria-label={'有效配对散点图，显示 ' + stats.points.length + ' 点' + (showFit && stats.fit ? '，' + equation(stats.fit) : '')}/>;
}
