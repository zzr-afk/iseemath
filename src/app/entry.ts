export const LAST_PROJECT_KEY = 'iseemath:lastProjectId';

export function showExampleOnEntry(search: string): boolean {
  const params = new URLSearchParams(search);
  if (params.get('demo') === 'siege') return true;
  if (params.has('workspace')) return false;
  try {
    return !localStorage.getItem(LAST_PROJECT_KEY);
  } catch {
    // Recruiters can still explore the example with browser storage disabled.
    return true;
  }
}
