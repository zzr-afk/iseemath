import { scanProject, type ScanOptions } from '@/core/eval/scan';
import type { Project } from '@/core/model/types';

self.onmessage = ({ data }: MessageEvent<{ base: Project; next: Project; options: ScanOptions }>) => {
  let version = '当前';
  try {
    const before = scanProject(data.base, data.options);
    version = '试算';
    const after = scanProject(data.next, data.options);
    self.postMessage({ before, after });
  } catch (error) {
    self.postMessage({ error: version + ' · ' + (error instanceof Error ? error.message : String(error)) });
  }
};
