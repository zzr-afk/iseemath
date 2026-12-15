import { createAttackExample } from '@/core/model/attackExample';

export const LAST_PROJECT_KEY = 'iseemath:lastProjectId';

export interface Template {
  id: string;
  label: string;
  load: () => Promise<string>;
  tab?: 'canvas' | 'compare';
}

// Keep the registry explicit. Local projects outside this list must never enter a build.
export const templates: Template[] = [
  { id: 'attack', label: '普攻伤害', load: async () => {
    return JSON.stringify(createAttackExample(window.innerWidth <= 640));
  } },
  { id: 'position', label: '站位与行动点',
    load: async () => (await import('../../projects/date_站位与行动点.numlab.json?raw')).default },
  { id: 'skyfire', label: '天火与建筑净差',
    load: async () => (await import('../../projects/date_天火抉择.numlab.json?raw')).default },
  { id: 'siege', label: '推塔决策', tab: 'compare',
    load: async () => (await import('../../projects/siege.numlab.json?raw')).default },
  { id: 'date', label: '晨昏之战',
    load: async () => (await import('../../projects/date_晨昏之战_v6.numlab.json?raw')).default },
  { id: 'tempo', label: '即时制对局节奏 · 模拟观测', load: async () => {
    const { createTempoExample } = await import('@/core/research/tempoExample');
    return JSON.stringify(createTempoExample());
  } },
];

export function exampleOnEntry(search: string) {
  const id = new URLSearchParams(search).get('demo');
  return templates.find(item => item.id === id);
}
