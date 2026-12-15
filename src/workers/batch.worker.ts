import {
  createValidationJob,
  type ValidationRequest,
  type ValidationResponse,
} from '@/core/eval/batchValidation';

let run: ReturnType<typeof createValidationJob> | undefined;
self.onmessage = ({ data }: MessageEvent<ValidationRequest>) => {
  try {
    if ('project' in data) {
      const node = data.project.nodes[data.nodeId];
      if (node?.kind !== 'collection') throw Error('数据表不存在');
      run = createValidationJob(data.project, node);
      return;
    }
    if (!run) throw Error('缺少校验模型');
    self.postMessage({ report: run(data.table) } satisfies ValidationResponse);
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : String(error),
    } satisfies ValidationResponse);
  }
};
