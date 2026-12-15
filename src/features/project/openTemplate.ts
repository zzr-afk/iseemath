import type { Template } from '@/app/entry';
import { importProjectFromText } from '@/platform/storage/autosave';
import { useUiStore } from '@/stores/uiStore';

export async function openTemplate(template: Template) {
  await importProjectFromText(await template.load());
  const ui = useUiStore.getState();
  ui.setEdgeFilter('all');
  ui.setActiveTab(template.tab ?? 'canvas');
}
