import { FilterLogic, FilterOperator, TargetViewMode } from './types';

export interface Translations {
  settingsTitle: string;
  settingsSubtitle: string;
  addRule: string;
  importExport: string;
  noRulesHint: string;
  newRuleName: string;
  ruleNamePlaceholder: string;
  targetViewLabel: string;
  dragToReorder: string;
  moveUp: string;
  moveDown: string;
  duplicate: string;
  delete: string;
  edit: string;
  collapse: string;
  enabled: string;
  disabled: string;
  conditionsSummaryEmpty: string;
  conditionsSummaryCount: (count: number) => string;
  conditionRowLabel: string;
  addFilter: string;
  addFilterGroup: string;
  deleteGroup: string;
  switchToExpression: string;
  switchToVisual: string;
  searchPlaceholder: string;
  noValuePlaceholder: string;
  useCustomValue: (val: string) => string;
  noMatches: string;
  expressionPlaceholder: string;
  viewModes: Record<TargetViewMode, string>;
  logicLabels: Record<FilterLogic, string>;
  operators: Record<FilterOperator, string>;
  builtinFieldLabels: Record<string, string>;
  modalTitle: string;
  tabExport: string;
  tabImport: string;
  formatLabel: string;
  formatJson: string;
  formatYaml: string;
  copyClipboard: string;
  copiedNotice: string;
  downloadFile: string;
  importModeLabel: string;
  importModeAppend: string;
  importModeReplace: string;
  loadFromFile: string;
  importButton: string;
  importPlaceholder: string;
  importSuccessNotice: (count: number) => string;
  importErrorPrefix: string;
  copySuffix: string;
}

const BASES_OPERATORS: Record<FilterOperator, string> = {
  'in-folder': 'in folder',
  is: 'is',
  'is-not': 'is not',
  contains: 'contains',
  'contains-any': 'contains any of',
  'contains-all': 'contains all of',
  'not-contains': 'does not contain',
  'starts-with': 'starts with',
  'not-starts-with': 'does not start with',
  'ends-with': 'ends with',
  'not-ends-with': 'does not end with',
  'matches-regex': 'matches',
  gt: '>',
  gte: '>=',
  lt: '<',
  lte: '<=',
  before: 'is before',
  after: 'is after',
  'on-or-before': 'on or before',
  'on-or-after': 'on or after',
  'within-last-days': 'within last days',
  'is-true': 'is true',
  'is-false': 'is false',
  'is-empty': 'is empty',
  'is-not-empty': 'is not empty',
};

const ZH: Translations = {
  settingsTitle: 'Auto View Rules',
  settingsSubtitle:
    '为符合条件的 Markdown 笔记自动设置打开时的视图模式。规则从上到下匹配，命中第一条即生效。',
  addRule: '新建规则',
  importExport: '导入 / 导出',
  noRulesHint: '还没有任何规则，点击“新建规则”开始配置。',
  newRuleName: '新视图规则',
  ruleNamePlaceholder: '输入规则名称...',
  targetViewLabel: '目标视图',
  dragToReorder: '拖拽调整顺序',
  moveUp: '上移',
  moveDown: '下移',
  duplicate: '复制规则',
  delete: '删除',
  edit: '展开编辑',
  collapse: '收起',
  enabled: '已启用',
  disabled: '已禁用',
  conditionsSummaryEmpty: '未设置筛选器',
  conditionsSummaryCount: (count: number) => `${count} 条筛选条件`,
  conditionRowLabel: '条件',
  addFilter: '添加筛选器',
  addFilterGroup: '添加筛选器组',
  deleteGroup: '删除此筛选器组',
  switchToExpression: '切换为代码表达式',
  switchToVisual: '还原为可视化条件',
  searchPlaceholder: '输入并开始搜索...',
  noValuePlaceholder: '没有值',
  useCustomValue: (val: string) => `使用 "${val}"`,
  noMatches: '无匹配项',
  expressionPlaceholder: '例如：file.inFolder("Archive") || file.hasTag("book")',
  viewModes: {
    reading: '阅读视图',
    'live-preview': '实时预览',
    source: '源码模式',
  },
  logicLabels: {
    and: '满足以下所有条件',
    or: '满足以下任一条件',
    not: '不满足以下任何条件',
  },
  operators: BASES_OPERATORS,
  builtinFieldLabels: {
    'file.folder': '文件夹',
    'file.tags': '文件标签',
    'file.basename': '文件名',
    'file.path': '路径',
    'file.mtime': '修改时间',
  },
  modalTitle: '导入 / 导出规则',
  tabExport: '导出',
  tabImport: '导入',
  formatLabel: '数据格式',
  formatJson: 'JSON（完整结构）',
  formatYaml: 'Bases 风格 YAML',
  copyClipboard: '复制到剪贴板',
  copiedNotice: '已复制到剪贴板',
  downloadFile: '下载文件',
  importModeLabel: '导入方式',
  importModeAppend: '追加到现有规则末尾',
  importModeReplace: '替换全部现有规则',
  loadFromFile: '从本地文件读取',
  importButton: '确认导入',
  importPlaceholder: '在此粘贴 JSON 或 Bases 风格 YAML 内容...',
  importSuccessNotice: (count: number) => `成功导入 ${count} 条规则`,
  importErrorPrefix: '导入失败：',
  copySuffix: ' (副本)',
};

const EN: Translations = {
  settingsTitle: 'Auto View Rules',
  settingsSubtitle:
    'Automatically switch Markdown note view modes on open. Rules are evaluated top to bottom; the first match wins.',
  addRule: 'New Rule',
  importExport: 'Import / Export',
  noRulesHint: 'No rules configured yet. Click "New Rule" to get started.',
  newRuleName: 'New View Rule',
  ruleNamePlaceholder: 'Rule name...',
  targetViewLabel: 'Target View',
  dragToReorder: 'Drag to reorder',
  moveUp: 'Move up',
  moveDown: 'Move down',
  duplicate: 'Duplicate rule',
  delete: 'Delete',
  edit: 'Edit',
  collapse: 'Collapse',
  enabled: 'Enabled',
  disabled: 'Disabled',
  conditionsSummaryEmpty: 'No filters',
  conditionsSummaryCount: (count: number) => `${count} filter${count === 1 ? '' : 's'}`,
  conditionRowLabel: 'Where',
  addFilter: 'Add filter',
  addFilterGroup: 'Add filter group',
  deleteGroup: 'Delete group',
  switchToExpression: 'Switch to expression',
  switchToVisual: 'Convert to visual filter',
  searchPlaceholder: 'Type to search...',
  noValuePlaceholder: 'No value',
  useCustomValue: (val: string) => `Use "${val}"`,
  noMatches: 'No matches',
  expressionPlaceholder: 'e.g. file.inFolder("Archive") || file.hasTag("book")',
  viewModes: {
    reading: 'Reading View',
    'live-preview': 'Live Preview',
    source: 'Source Mode',
  },
  logicLabels: {
    and: 'All of the following are true',
    or: 'Any of the following are true',
    not: 'None of the following are true',
  },
  operators: BASES_OPERATORS,
  builtinFieldLabels: {
    'file.folder': 'Folder',
    'file.tags': 'Tags',
    'file.basename': 'File name',
    'file.path': 'Path',
    'file.mtime': 'Modified time',
  },
  modalTitle: 'Import / Export Rules',
  tabExport: 'Export',
  tabImport: 'Import',
  formatLabel: 'Format',
  formatJson: 'JSON (Full Fidelity)',
  formatYaml: 'Bases-style YAML',
  copyClipboard: 'Copy to clipboard',
  copiedNotice: 'Copied to clipboard',
  downloadFile: 'Download file',
  importModeLabel: 'Import mode',
  importModeAppend: 'Append to existing rules',
  importModeReplace: 'Replace all existing rules',
  loadFromFile: 'Load from file',
  importButton: 'Import',
  importPlaceholder: 'Paste JSON or Bases-style YAML here...',
  importSuccessNotice: (count: number) => `Imported ${count} rule${count === 1 ? '' : 's'}`,
  importErrorPrefix: 'Import failed: ',
  copySuffix: ' (Copy)',
};

export function getTranslations(localeOverride?: string): Translations {
  let lang = localeOverride ?? '';
  if (!lang && typeof window !== 'undefined') {
    const win = window as unknown as { moment?: { locale?: () => string }; localStorage?: Storage };
    lang =
      win.localStorage?.getItem('language') ||
      win.moment?.locale?.() ||
      (typeof navigator !== 'undefined' ? navigator.language : '') ||
      'en';
  }
  return lang.toLowerCase().startsWith('zh') ? ZH : EN;
}
