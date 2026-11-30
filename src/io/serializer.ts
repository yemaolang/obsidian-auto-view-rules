import yaml from 'js-yaml';
import {
  createId,
  FilterGroupNode,
  FilterLogic,
  FilterNode,
  FilterOperator,
  TargetViewMode,
  ViewRule,
  VisualConditionNode,
} from '../types';
import { visualConditionToExpression } from '../engine/evaluator';

const VALID_MODES: ReadonlySet<string> = new Set(['reading', 'live-preview', 'source']);
const VALID_LOGICS: ReadonlySet<string> = new Set(['and', 'or', 'not']);
const VALID_OPERATORS: ReadonlySet<string> = new Set([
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
  'in-folder',
  'gt',
  'gte',
  'lt',
  'lte',
  'before',
  'after',
  'on-or-before',
  'on-or-after',
  'within-last-days',
  'is-true',
  'is-false',
  'is-empty',
  'is-not-empty',
]);

function unquoteString(quoted: string): string {
  const inner = quoted.slice(1, -1);
  return inner.replace(/\\(.)/g, '$1');
}

function parseStringListArgs(argsText: string): string[] | null {
  const trimmed = argsText.trim();
  if (!trimmed) return [];
  const regex = /(?:"(?:\\.|[^"])*"|'(?:\\.|[^'])*')/g;
  const matches = trimmed.match(regex);
  if (!matches) return null;
  const reconstructed = matches.join(',').replace(/\s+/g, '');
  const normalized = trimmed.replace(/\s*,\s*/g, ',').replace(/\s+/g, '');
  if (reconstructed !== normalized) return null;
  return matches.map(unquoteString);
}

function normalizeFieldFromExpr(raw: string): string {
  const trimmed = raw.trim();
  const bracketMatch = trimmed.match(/^note\[(["'])((?:\\.|(?!\1).)*)\1\]$/);
  if (bracketMatch) {
    return unquoteString(`${bracketMatch[1]}${bracketMatch[2]}${bracketMatch[1]}`);
  }
  if (trimmed.startsWith('note.')) {
    return trimmed.slice(5);
  }
  return trimmed;
}

/**
 * Attempts to convert a simple canonical Bases-style expression string back
 * into a VisualConditionNode. Returns null if the expression is too complex.
 */
export function tryExpressionToVisualCondition(expression: string): VisualConditionNode | null {
  const expr = expression.trim();
  if (!expr) return null;

  const fieldPat = `(?:file\\.[a-zA-Z_]+|note\\.[\\p{L}\\p{N}_$]+|note\\[(?:"(?:\\\\.|[^"])*"|'(?:\\\\.|[^'])*')\\]|[\\p{L}_$][\\p{L}\\p{N}_$]*)`;
  const strPat = `(?:"(?:\\\\.|[^"])*"|'(?:\\\\.|[^'])*')`;

  // file.hasTag("a") || file.hasTag("b")  (contains-any on file.tags)
  if (expr.includes('||') && !expr.includes('&&')) {
    const parts = expr.split('||').map((p) => p.trim());
    const tagRe = new RegExp(`^file\\.hasTag\\(\\s*(${strPat})\\s*\\)$`);
    const tags: string[] = [];
    if (parts.length >= 2 && parts.every((p) => tagRe.test(p))) {
      for (const p of parts) {
        const mm = p.match(tagRe)!;
        tags.push(unquoteString(mm[1]));
      }
      return {
        id: createId('cond'),
        type: 'condition',
        field: 'file.tags',
        operator: 'contains-any',
        value: tags[0] ?? '',
        values: tags,
      };
    }
    return null;
  }

  // file.hasTag("a") && file.hasTag("b")  (contains-all on file.tags)
  if (expr.includes('&&') && !expr.includes('||')) {
    const parts = expr.split('&&').map((p) => p.trim());
    const tagRe = new RegExp(`^file\\.hasTag\\(\\s*(${strPat})\\s*\\)$`);
    const tags: string[] = [];
    if (parts.length >= 2 && parts.every((p) => tagRe.test(p))) {
      for (const p of parts) {
        const mm = p.match(tagRe)!;
        tags.push(unquoteString(mm[1]));
      }
      return {
        id: createId('cond'),
        type: 'condition',
        field: 'file.tags',
        operator: 'contains-all',
        value: tags[0] ?? '',
        values: tags,
      };
    }
    return null;
  }

  if (expr.includes('&&') || expr.includes('||')) {
    return null;
  }

  // file.inFolder("...")
  let m = expr.match(new RegExp(`^file\\.inFolder\\(\\s*(${strPat})\\s*\\)$`));
  if (m) {
    return {
      id: createId('cond'),
      type: 'condition',
      field: 'file.folder',
      operator: 'in-folder',
      value: unquoteString(m[1]),
    };
  }

  // (!)file.hasTag("...")
  m = expr.match(new RegExp(`^(!)?\\s*file\\.hasTag\\(\\s*(${strPat})\\s*\\)$`));
  if (m) {
    return {
      id: createId('cond'),
      type: 'condition',
      field: 'file.tags',
      operator: m[1] ? 'not-contains' : 'contains',
      value: unquoteString(m[2]),
    };
  }

  // (!)file.hasLink("...")
  m = expr.match(new RegExp(`^(!)?\\s*file\\.hasLink\\(\\s*(${strPat})\\s*\\)$`));
  if (m) {
    return {
      id: createId('cond'),
      type: 'condition',
      field: 'file.links',
      operator: m[1] ? 'not-contains' : 'contains',
      value: unquoteString(m[2]),
    };
  }

  // field.containsAny("a", "b") / field.containsAll("a", "b")
  m = expr.match(new RegExp(`^(${fieldPat})\\.(containsAny|containsAll)\\(([^)]*)\\)$`, 'u'));
  if (m) {
    const parsedArgs = parseStringListArgs(m[3]);
    if (parsedArgs) {
      return {
        id: createId('cond'),
        type: 'condition',
        field: normalizeFieldFromExpr(m[1]),
        operator: m[2] === 'containsAny' ? 'contains-any' : 'contains-all',
        value: parsedArgs[0] ?? '',
        values: parsedArgs,
      };
    }
  }

  // (!)field.isEmpty()
  m = expr.match(new RegExp(`^(!)?\\s*(${fieldPat})\\.isEmpty\\(\\s*\\)$`, 'u'));
  if (m) {
    return {
      id: createId('cond'),
      type: 'condition',
      field: normalizeFieldFromExpr(m[2]),
      operator: m[1] ? 'is-not-empty' : 'is-empty',
      value: '',
    };
  }

  // (!)field.contains("...") / startsWith / endsWith
  m = expr.match(
    new RegExp(`^(!)?\\s*(${fieldPat})\\.(contains|startsWith|endsWith)\\(\\s*(${strPat})\\s*\\)$`, 'u')
  );
  if (m) {
    const negated = Boolean(m[1]);
    const method = m[3];
    const operator: FilterOperator =
      method === 'contains'
        ? negated
          ? 'not-contains'
          : 'contains'
        : method === 'startsWith'
          ? negated
            ? 'not-starts-with'
            : 'starts-with'
          : negated
            ? 'not-ends-with'
            : 'ends-with';
    return {
      id: createId('cond'),
      type: 'condition',
      field: normalizeFieldFromExpr(m[2]),
      operator,
      value: unquoteString(m[4]),
    };
  }

  // /pattern/.matches(field)
  m = expr.match(new RegExp(`^/((?:\\\\.|[^/])+)/\\.matches\\(\\s*(${fieldPat})\\s*\\)$`, 'u'));
  if (m) {
    return {
      id: createId('cond'),
      type: 'condition',
      field: normalizeFieldFromExpr(m[2]),
      operator: 'matches-regex',
      value: m[1].replace(/\\\//g, '/'),
    };
  }

  // (now() - field).days <= N
  m = expr.match(new RegExp(`^\\(now\\(\\)\\s*-\\s*(${fieldPat})\\)\\.days\\s*<=\\s*(\\d+(?:\\.\\d+)?)$`, 'u'));
  if (m) {
    return {
      id: createId('cond'),
      type: 'condition',
      field: normalizeFieldFromExpr(m[1]),
      operator: 'within-last-days',
      value: m[2],
    };
  }

  // field (<|>|<=|>=) date("...")
  m = expr.match(new RegExp(`^(${fieldPat})\\s*(<=|>=|<|>)\\s*date\\(\\s*(${strPat})\\s*\\)$`, 'u'));
  if (m) {
    const opMap: Record<string, FilterOperator> = {
      '<': 'before',
      '>': 'after',
      '<=': 'on-or-before',
      '>=': 'on-or-after',
    };
    return {
      id: createId('cond'),
      type: 'condition',
      field: normalizeFieldFromExpr(m[1]),
      operator: opMap[m[2]],
      value: unquoteString(m[3]),
    };
  }

  // field == true / false
  m = expr.match(new RegExp(`^(${fieldPat})\\s*==\\s*(true|false)$`, 'u'));
  if (m) {
    return {
      id: createId('cond'),
      type: 'condition',
      field: normalizeFieldFromExpr(m[1]),
      operator: m[2] === 'true' ? 'is-true' : 'is-false',
      value: '',
    };
  }

  // field == "val" or field != "val"
  m = expr.match(new RegExp(`^(${fieldPat})\\s*(==|!=)\\s*(${strPat})$`, 'u'));
  if (m) {
    return {
      id: createId('cond'),
      type: 'condition',
      field: normalizeFieldFromExpr(m[1]),
      operator: m[2] === '==' ? 'is' : 'is-not',
      value: unquoteString(m[3]),
    };
  }

  // field (==|!=|>|>=|<|<=) number
  m = expr.match(new RegExp(`^(${fieldPat})\\s*(==|!=|>=|<=|>|<)\\s*(-?\\d+(?:\\.\\d+)?)$`, 'u'));
  if (m) {
    const opMap: Record<string, FilterOperator> = {
      '==': 'is',
      '!=': 'is-not',
      '>': 'gt',
      '>=': 'gte',
      '<': 'lt',
      '<=': 'lte',
    };
    return {
      id: createId('cond'),
      type: 'condition',
      field: normalizeFieldFromExpr(m[1]),
      operator: opMap[m[2]],
      value: m[3],
    };
  }

  return null;
}

// ---------- JSON Serialization ----------

function normalizeJsonNode(raw: unknown): FilterNode {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid filter node in JSON');
  }
  const obj = raw as Record<string, unknown>;
  if (obj.type === 'group') {
    const logic = String(obj.logic ?? 'and');
    if (!VALID_LOGICS.has(logic)) {
      throw new Error(`Invalid group logic: "${logic}"`);
    }
    const children = Array.isArray(obj.children) ? obj.children.map(normalizeJsonNode) : [];
    return {
      id: typeof obj.id === 'string' && obj.id ? obj.id : createId('grp'),
      type: 'group',
      logic: logic as FilterLogic,
      children,
    };
  }
  if (obj.type === 'condition') {
    const field = String(obj.field ?? '').trim();
    const operator = String(obj.operator ?? 'is');
    if (!VALID_OPERATORS.has(operator)) {
      throw new Error(`Invalid condition operator: "${operator}"`);
    }
    const node: VisualConditionNode = {
      id: typeof obj.id === 'string' && obj.id ? obj.id : createId('cond'),
      type: 'condition',
      field,
      operator: operator as FilterOperator,
      value: obj.value === undefined || obj.value === null ? '' : String(obj.value),
    };
    if (Array.isArray(obj.values)) {
      node.values = obj.values.map((v) => String(v));
    }
    return node;
  }
  if (obj.type === 'expression') {
    return {
      id: typeof obj.id === 'string' && obj.id ? obj.id : createId('expr'),
      type: 'expression',
      expression: String(obj.expression ?? ''),
    };
  }
  throw new Error(`Unknown filter node type: "${String(obj.type)}"`);
}

function normalizeJsonRule(raw: unknown): ViewRule {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid rule entry in JSON');
  }
  const obj = raw as Record<string, unknown>;
  const targetMode = String(obj.targetMode ?? 'reading');
  if (!VALID_MODES.has(targetMode)) {
    throw new Error(`Invalid targetMode: "${targetMode}"`);
  }
  const filterNode = normalizeJsonNode(obj.filter);
  if (filterNode.type !== 'group') {
    throw new Error('Rule filter root must be a group node');
  }
  return {
    id: typeof obj.id === 'string' && obj.id ? obj.id : createId('rule'),
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'Untitled Rule',
    enabled: obj.enabled === undefined ? true : Boolean(obj.enabled),
    targetMode: targetMode as TargetViewMode,
    filter: filterNode,
  };
}

export function exportRulesToJson(rules: ViewRule[]): string {
  return JSON.stringify({ version: 1, rules }, null, 2);
}

export function importRulesFromJson(jsonText: string): ViewRule[] {
  const parsed: unknown = JSON.parse(jsonText);
  if (Array.isArray(parsed)) {
    return parsed.map(normalizeJsonRule);
  }
  if (parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).rules)) {
    return ((parsed as Record<string, unknown>).rules as unknown[]).map(normalizeJsonRule);
  }
  throw new Error('JSON must be an array of rules or an object with a "rules" array');
}

// ---------- Bases-style YAML Serialization ----------

type BasesFilterYaml = string | { and: BasesFilterYaml[] } | { or: BasesFilterYaml[] } | { not: BasesFilterYaml[] };

function filterNodeToBasesYaml(node: FilterNode): BasesFilterYaml {
  if (node.type === 'condition') {
    return visualConditionToExpression(node);
  }
  if (node.type === 'expression') {
    return node.expression;
  }
  const children = node.children.map(filterNodeToBasesYaml);
  if (node.logic === 'and') return { and: children };
  if (node.logic === 'or') return { or: children };
  return { not: children };
}

function basesYamlToFilterNode(raw: unknown): FilterNode {
  if (typeof raw === 'string') {
    const visual = tryExpressionToVisualCondition(raw);
    if (visual) return visual;
    return {
      id: createId('expr'),
      type: 'expression',
      expression: raw,
    };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const entries = Object.entries(raw as Record<string, unknown>);
    if (entries.length !== 1) {
      throw new Error('Bases filter group object must have exactly one key: and, or, or not');
    }
    const [key, val] = entries[0];
    if (!VALID_LOGICS.has(key)) {
      throw new Error(`Invalid Bases filter group key: "${key}"`);
    }
    if (!Array.isArray(val)) {
      throw new Error(`Bases filter "${key}" value must be a list`);
    }
    return {
      id: createId('grp'),
      type: 'group',
      logic: key as FilterLogic,
      children: val.map(basesYamlToFilterNode),
    };
  }
  throw new Error('Invalid Bases filter item in YAML');
}

export function exportRulesToYaml(rules: ViewRule[]): string {
  const payload = {
    rules: rules.map((rule) => ({
      name: rule.name,
      enabled: rule.enabled,
      targetMode: rule.targetMode,
      filters: filterNodeToBasesYaml(rule.filter),
    })),
  };
  return yaml.dump(payload, {
    indent: 2,
    lineWidth: 120,
    noRefs: true,
    quotingType: "'",
  });
}

export function importRulesFromYaml(yamlText: string): ViewRule[] {
  const parsed: unknown = yaml.load(yamlText);
  const rawList = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).rules)
      ? ((parsed as Record<string, unknown>).rules as unknown[])
      : null;

  if (!rawList) {
    throw new Error('YAML must contain a top-level "rules" list');
  }

  return rawList.map((item) => {
    if (!item || typeof item !== 'object') {
      throw new Error('Invalid rule entry in YAML');
    }
    const obj = item as Record<string, unknown>;
    const targetMode = String(obj.targetMode ?? 'reading');
    if (!VALID_MODES.has(targetMode)) {
      throw new Error(`Invalid targetMode: "${targetMode}"`);
    }
    const rawFilter = obj.filters ?? obj.filter;
    let filterGroup: FilterGroupNode;
    if (rawFilter === undefined || rawFilter === null) {
      filterGroup = { id: createId('grp'), type: 'group', logic: 'and', children: [] };
    } else {
      const node = basesYamlToFilterNode(rawFilter);
      filterGroup =
        node.type === 'group'
          ? node
          : { id: createId('grp'), type: 'group', logic: 'and', children: [node] };
    }

    return {
      id: createId('rule'),
      name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'Untitled Rule',
      enabled: obj.enabled === undefined ? true : Boolean(obj.enabled),
      targetMode: targetMode as TargetViewMode,
      filter: filterGroup,
    };
  });
}

export function importRulesAuto(text: string): ViewRule[] {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('Input is empty');
  }
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return importRulesFromJson(trimmed);
  }
  return importRulesFromYaml(trimmed);
}
