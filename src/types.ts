export type TargetViewMode = 'reading' | 'live-preview' | 'source';

export type FilterLogic = 'and' | 'or' | 'not';

export type FieldKind = 'folder' | 'string' | 'list' | 'tags' | 'number' | 'date' | 'boolean';

export type FilterOperator =
  | 'is'
  | 'is-not'
  | 'contains'
  | 'not-contains'
  | 'contains-any'
  | 'contains-all'
  | 'starts-with'
  | 'not-starts-with'
  | 'ends-with'
  | 'not-ends-with'
  | 'matches-regex'
  | 'in-folder'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'before'
  | 'after'
  | 'on-or-before'
  | 'on-or-after'
  | 'within-last-days'
  | 'is-true'
  | 'is-false'
  | 'is-empty'
  | 'is-not-empty';

export interface VisualConditionNode {
  id: string;
  type: 'condition';
  field: string;
  operator: FilterOperator;
  value: string;
  values?: string[];
}

export interface ExpressionConditionNode {
  id: string;
  type: 'expression';
  expression: string;
}

export interface FilterGroupNode {
  id: string;
  type: 'group';
  logic: FilterLogic;
  children: FilterNode[];
}

export type FilterNode =
  | VisualConditionNode
  | ExpressionConditionNode
  | FilterGroupNode;

export interface ViewRule {
  id: string;
  name: string;
  enabled: boolean;
  targetMode: TargetViewMode;
  filter: FilterGroupNode;
}

export interface PluginSettings {
  version: number;
  rules: ViewRule[];
}

export const DEFAULT_SETTINGS: PluginSettings = {
  version: 1,
  rules: [],
};

export interface BuiltinFieldSpec {
  key: string;
  kind: FieldKind;
  icon: string;
}

/**
 * Curated built-in file fields that are genuinely useful for deciding
 * which view mode (Reading / Live Preview / Source) a Markdown note should open in.
 */
export const BUILTIN_FIELDS: BuiltinFieldSpec[] = [
  { key: 'file.folder', kind: 'folder', icon: 'align-left' },
  { key: 'file.tags', kind: 'tags', icon: 'tag' },
  { key: 'file.basename', kind: 'string', icon: 'align-left' },
  { key: 'file.path', kind: 'string', icon: 'align-left' },
  { key: 'file.mtime', kind: 'date', icon: 'clock' },
];

export const OPERATORS_BY_KIND: Record<FieldKind, FilterOperator[]> = {
  folder: [
    'in-folder',
    'is',
    'is-not',
    'contains',
    'not-contains',
    'starts-with',
    'not-starts-with',
    'ends-with',
    'not-ends-with',
    'matches-regex',
    'is-empty',
    'is-not-empty',
  ],
  string: [
    'is',
    'is-not',
    'contains',
    'not-contains',
    'contains-any',
    'contains-all',
    'starts-with',
    'not-starts-with',
    'ends-with',
    'not-ends-with',
    'matches-regex',
    'is-empty',
    'is-not-empty',
  ],
  tags: [
    'contains',
    'not-contains',
    'contains-any',
    'contains-all',
    'is-empty',
    'is-not-empty',
  ],
  list: [
    'contains',
    'not-contains',
    'contains-any',
    'contains-all',
    'is-empty',
    'is-not-empty',
  ],
  number: ['is', 'is-not', 'gt', 'gte', 'lt', 'lte', 'is-empty', 'is-not-empty'],
  date: [
    'is',
    'before',
    'after',
    'on-or-before',
    'on-or-after',
    'within-last-days',
    'is-empty',
    'is-not-empty',
  ],
  boolean: ['is-true', 'is-false', 'is-empty', 'is-not-empty'],
};

export const VALUELESS_OPERATORS: ReadonlySet<FilterOperator> = new Set([
  'is-true',
  'is-false',
  'is-empty',
  'is-not-empty',
]);

export const MULTI_VALUE_OPERATORS: ReadonlySet<FilterOperator> = new Set([
  'contains-any',
  'contains-all',
]);

export function getConditionValues(cond: VisualConditionNode): string[] {
  if (Array.isArray(cond.values) && cond.values.length > 0) {
    return cond.values.filter((v) => v.trim().length > 0);
  }
  const single = (cond.value ?? '').trim();
  return single ? [single] : [];
}

export function getFieldKind(field: string, propertyTypes?: Record<string, FieldKind>): FieldKind {
  const trimmed = field.trim();
  const builtin = BUILTIN_FIELDS.find((f) => f.key === trimmed);
  if (builtin) return builtin.kind;
  if (propertyTypes) {
    if (trimmed in propertyTypes) return propertyTypes[trimmed];
    const lower = trimmed.toLowerCase();
    if (lower in propertyTypes) return propertyTypes[lower];
  }
  // Matches Obsidian Properties default: untyped properties are treated as Text
  return 'string';
}

export function getDefaultOperatorForField(
  field: string,
  propertyTypes?: Record<string, FieldKind>
): FilterOperator {
  const kind = getFieldKind(field, propertyTypes);
  return OPERATORS_BY_KIND[kind][0];
}

export function createId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36);
  return `${prefix}_${time}_${rand}`;
}

export function createEmptyCondition(field = 'file.folder'): VisualConditionNode {
  return {
    id: createId('cond'),
    type: 'condition',
    field,
    operator: getDefaultOperatorForField(field),
    value: '',
  };
}

export function createEmptyExpression(expression = ''): ExpressionConditionNode {
  return {
    id: createId('expr'),
    type: 'expression',
    expression,
  };
}

export function createEmptyGroup(logic: FilterLogic = 'and'): FilterGroupNode {
  return {
    id: createId('grp'),
    type: 'group',
    logic,
    children: [],
  };
}

export function createDefaultRule(name: string): ViewRule {
  return {
    id: createId('rule'),
    name,
    enabled: true,
    targetMode: 'reading',
    filter: {
      id: createId('grp'),
      type: 'group',
      logic: 'and',
      children: [createEmptyCondition('file.folder')],
    },
  };
}
