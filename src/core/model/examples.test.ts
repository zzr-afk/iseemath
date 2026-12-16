import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { scanProject } from '@/core/eval/scan';
import { importDataset } from '@/core/logs/importDataset';
import { analyzePair } from '@/core/research/association';
import { evaluateProject } from '@/core/eval/projectEval';
import { analyzeCollectionFields } from './collection';
import { validateProject } from './invariants';
import { parseProject } from './projectSchema';
import type { CollectionNode } from './types';

function loadExample(file: string): unknown {
  const path = resolve(process.cwd(), 'docs', 'examples', file);
  return JSON.parse(readFileSync(path, 'utf8')) as unknown;
}

describe('docs/examples', () => {
  it('reproduces the baseline, cap and trial point from the README', () => {
    const file = loadExample('linear-cap.project.json') as { project: unknown };
    const project = parseProject(file.project);
    expect(validateProject(project)).toEqual([]);
    const { base, rows } = scanProject(project, project.scanPreset!);
    expect(base).toMatchObject({ x: 8, values: [24, 24] });
    expect(rows).toHaveLength(21);
    expect(rows[10]).toMatchObject({ x: 10, values: [30, 30] });
    expect(rows[12]).toMatchObject({ x: 12, values: [36, 30] });
    expect(rows.find(row => row.values[0]! > row.values[1]!)?.x).toBe(11);
  });

  it('reproduces paired observations from the research guide', () => {
    const { table } = importDataset({
      datasetId: 'usage', name: 'usage', fileName: 'usage.csv',
      bytes: readFileSync('docs/examples/usage.csv'),
    });
    const [x, divisor, y] = table.columns;
    const result = analyzePair(table, {
      xColumnId: x!.id, divisorColumnId: divisor!.id, yColumnId: y!.id,
    });
    expect(result).toMatchObject({ total: 5, count: 4, zeroDivisor: 1 });
    expect(result.points.map(([value]) => value)).toEqual([0.3, 0.5, 0.7, 0.9]);
  });

  it('formula example passes schema and invariants, and evaluates', () => {
    const envelope = loadExample('formula.project.json') as { project?: unknown };
    const project = parseProject(envelope.project);
    expect(validateProject(project)).toEqual([]);

    const result = evaluateProject(project);
    expect(result.errors).toEqual({});
    expect(result.values.var_damage).toBeCloseTo(170, 10);
  });

  it('collection example passes schema and invariants, with resolvable fields', () => {
    const envelope = loadExample('collection.project.json') as { project?: unknown };
    const project = parseProject(envelope.project);
    expect(validateProject(project)).toEqual([]);

    const collection = project.nodes.col_monster as CollectionNode;
    const dataset = project.datasets[0];
    expect(dataset?.id).toBe(collection.datasetId);
    for (const field of collection.fields) {
      if (field.role !== 'input') continue;
      expect(dataset?.columns.some((column) => column.id === field.sourceColumnId)).toBe(true);
    }

    const analysis = analyzeCollectionFields(collection);
    expect(analysis.fieldErrors.size).toBe(0);
    expect(analysis.unresolved.get('f_power')).toEqual(['伤害倍率']);
    expect(analysis.dependencies.get('f_power')).toEqual(
      expect.arrayContaining(['f_hp', 'f_atk', 'f_def']),
    );
  });
});
