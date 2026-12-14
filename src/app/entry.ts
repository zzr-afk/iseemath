export const LAST_PROJECT_KEY = 'iseemath:lastProjectId';

// Only an explicit, older permalink opens the standalone chart.
export function showExampleOnEntry(search: string): boolean {
  return new URLSearchParams(search).get('demo') === 'siege';
}
