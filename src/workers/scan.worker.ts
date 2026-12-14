import { scanProject, type ScanOptions } from '@/core/eval/scan';
import type { Project } from '@/core/model/types';

self.onmessage = ({data}: MessageEvent<{project: Project; options: ScanOptions}>) => {
  try {
    self.postMessage({ result: scanProject(data.project, data.options) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
