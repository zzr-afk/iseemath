import { analyzeCollectionFields, collectionBindingIssue } from './collection';
import type { Project, Observation, RelationEvidence } from './types';

export function evidenceWarning(project: Project, source: Observation | RelationEvidence) {
  if (source.datasetId === 'builtin:tempo') return null;
  const data = project.datasets.find(d => d.id === source.datasetId);
  if (!data || data.dataUnavailable || !data.blobKey) return '数据源未绑定，当前仅有快照';
  if (data.datasetHash !== source.datasetHash) return '数据版本已变，请重新分析';
  return null;
}

export function projectWarnings(project: Project) {
  const issues: {message: string; table?: string; relation?: string}[] = [];
  for (const data of project.datasets) {
    if (data.dataUnavailable) issues.push({message: data.name + ' · 数据源缺失'});
  }
  for (const view of project.views) {
    if (view.status === 'broken') issues.push({message: view.name + ' · 分析视图失效'});
  }
  for (const node of Object.values(project.nodes)) {
    if (node.kind === 'collection') {
      const issue = collectionBindingIssue(node, project.datasets.find(d => d.id === node.datasetId))
        || (node.dataMissing ? '未绑定' : null) || analyzeCollectionFields(node).fieldErrors.values().next().value;
      if (issue) issues.push({message: node.label + ' · ' + issue, table: node.id});
    } else if (node.kind === 'variable' && node.observation) {
      const reason = evidenceWarning(project, node.observation);
      if (reason) issues.push({message: node.label + ' · ' + reason});
    }
  }
  for (const relation of project.relations) {
    const reason = relation.evidence && evidenceWarning(project, relation.evidence);
    if (reason) issues.push({message: (relation.label || '隐藏关联') + ' · ' + reason, relation: relation.id});
  }
  return issues;
}
