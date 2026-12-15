import type { ColumnarTable, NumericVector } from '@/core/logs/parse';
import type { RelationEvidence } from '@/core/model/types';

export type PairColumns = Pick<RelationEvidence, 'xColumnId' | 'divisorColumnId' | 'yColumnId'>;
export type DataOrigin = Pick<RelationEvidence, 'datasetId' | 'datasetName' | 'datasetHash'>;
type Fit = Pick<RelationEvidence, 'r' | 'r2' | 'intercept' | 'slope' | 'minX' | 'maxX'> & {
  meanX: number;
  meanY: number;
};

export interface SampleStats {
  count: number;
  total: number;
  missing: number;
  zeroDivisor: number;
  overflow: number;
  points: [number, number, number][]; // x, y, one-based data row
  fit?: Fit;
  problem?: string;
}

function numeric(table: ColumnarTable, id: string): NumericVector {
  const vector = table.vectors[table.columns.findIndex(c => c.id === id)];
  if (vector?.type !== 'number') throw new Error('所选数值列缺失或类型改变，请重新选择。');
  return vector;
}

export function axisLabels(table: ColumnarTable, columns: PairColumns) {
  const name = (id: string) => table.columns.find(c => c.id === id)?.name ?? '缺失列';
  const { xColumnId, divisorColumnId, yColumnId } = columns;
  return {
    xLabel: name(xColumnId) + (divisorColumnId ? ' / ' + name(divisorColumnId) : ''),
    yLabel: name(yColumnId),
  };
}

// Full-sample online covariance. Only the scatter plot uses a bounded, reproducible reservoir.
export function analyzePair(table: ColumnarTable, columns: PairColumns): SampleStats {
  const xColumn = numeric(table, columns.xColumnId);
  const divisor = columns.divisorColumnId ? numeric(table, columns.divisorColumnId) : undefined;
  const yColumn = numeric(table, columns.yColumnId);
  if (xColumn === yColumn && !divisor) throw new Error('X、Y 请选择不同的数值列。');
  const result: SampleStats = {
    count: 0, total: table.rowCount, missing: 0, zeroDivisor: 0, overflow: 0, points: [],
  };
  let meanX = 0, meanY = 0, sxx = 0, syy = 0, sxy = 0;
  let minX = Infinity, maxX = -Infinity;
  let seed = 104729;
  const maxPoints = 1500;
  for (let i = 0; i < table.rowCount; i++) {
    if (xColumn.valid[i] !== 1 || yColumn.valid[i] !== 1 || (divisor && divisor.valid[i] !== 1)) {
      result.missing++;
      continue;
    }
    const denominator = divisor ? divisor.values[i]! : 1;
    if (denominator === 0) {
      result.zeroDivisor++;
      continue;
    }
    const x = xColumn.values[i]! / denominator;
    const y = yColumn.values[i]!;
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      result.overflow++;
      continue;
    }
    const n = ++result.count;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    const dx = x - meanX, dy = y - meanY;
    meanX += dx / n;
    meanY += dy / n;
    sxx += dx * (x - meanX);
    syy += dy * (y - meanY);
    sxy += dx * (y - meanY);

    if (n <= maxPoints) result.points.push([x, y, i + 1]);
    else {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const index = Math.floor(seed / 4294967296 * n);
      if (index < maxPoints) result.points[index] = [x, y, i + 1];
    }
  }
  if (result.count < 3) {
    result.problem = '有效配对少于 3 行，请补充样本或改选数值列。';
  } else if (sxx === 0 || syy === 0) {
    result.problem = (sxx === 0 ? 'X' : 'Y') + ' 在有效样本中没有可分辨的变化，相关系数无定义。';
  } else {
    const r = Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx) / Math.sqrt(syy)));
    const slope = sxy / sxx;
    const intercept = meanY - slope * meanX;
    if (![sxx, syy, sxy, r, slope, intercept, slope * minX + intercept, slope * maxX + intercept]
      .every(Number.isFinite)) {
      result.problem = '数值范围超出计算精度，请先换算单位。';
    } else {
      result.fit = { meanX, meanY, r, r2: r * r, slope, intercept, minX, maxX };
    }
  }
  return result;
}

export function evidenceFrom(
  origin: DataOrigin, columns: PairColumns, labels: { xLabel: string; yLabel: string }, stats: SampleStats,
): RelationEvidence {
  if (!stats.fit) throw new Error(stats.problem || '缺少配对统计结果。');
  const { r, r2, slope, intercept, minX, maxX } = stats.fit;
  return {
    datasetId: origin.datasetId, datasetHash: origin.datasetHash, datasetName: origin.datasetName,
    xColumnId: columns.xColumnId, yColumnId: columns.yColumnId, divisorColumnId: columns.divisorColumnId,
    xLabel: labels.xLabel, yLabel: labels.yLabel,
    r, r2, slope, intercept, minX, maxX, createdAt: Date.now(), count: stats.count, total: stats.total,
  };
}

/** Distinguish re-running another analysis from a disagreement on the exact same data. */
export function compareEvidence(saved: RelationEvidence, current: RelationEvidence) {
  if (saved.datasetId !== current.datasetId || saved.datasetHash !== current.datasetHash ||
      saved.xColumnId !== current.xColumnId || saved.yColumnId !== current.yColumnId ||
      saved.divisorColumnId !== current.divisorColumnId) return 'different';
  const metrics = ['r', 'r2', 'slope', 'intercept', 'minX', 'maxX'] as const;
  if (saved.count !== current.count || saved.total !== current.total ||
      metrics.some(key => Math.abs(saved[key] - current[key]) > 1e-10 * Math.max(1, Math.abs(current[key])))) {
    return 'mismatch';
  }
  return 'match';
}
