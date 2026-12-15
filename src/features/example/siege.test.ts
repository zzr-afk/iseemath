import { expect, it } from 'vitest';
import { siegeModel, siegeScan } from './siege';
import { LAST_PROJECT_KEY, exampleOnEntry } from '@/app/entry';

it('opens the editor on first visit and keeps existing project selection', () => {
  localStorage.removeItem(LAST_PROJECT_KEY);
  expect(exampleOnEntry('')).toBeUndefined();
  expect(exampleOnEntry('?workspace')).toBeUndefined();
  localStorage.setItem(LAST_PROJECT_KEY, 'existing');
  try {
    expect(exampleOnEntry('')).toBeUndefined();
    expect(exampleOnEntry('?demo=siege')?.tab).toBe('compare');
    expect(localStorage.getItem(LAST_PROJECT_KEY)).toBe('existing');
  } finally { localStorage.removeItem(LAST_PROJECT_KEY); }
});

it('recomputes the survival threshold and damage from the built-in project', () => {
  for (let attack = 4; attack <= 12; attack++) {
    const rows = siegeScan(attack);
    expect(rows).toHaveLength(16);
    for (const row of rows) {
      expect(row.stand).toBe(6);
      expect(row.move).toBe(row.hp > attack ? 13 : 3);
      expect(row.gain).toBe(row.move - row.stand);
      expect(row.saved).toBe(attack - 2);
    }
  }
  expect(siegeModel(10,11).nodes.var_前兵生命).toMatchObject({value:11});
  expect(siegeModel(10,11).nodes.var_外塔攻击).toMatchObject({value:10});
});
