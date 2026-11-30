import {
  FilterGroupNode,
  FilterNode,
  getConditionValues,
  MULTI_VALUE_OPERATORS,
  VALUELESS_OPERATORS,
  ViewRule,
  VisualConditionNode,
} from '../types';
import {
  NoteContext,
  normalizeFolder,
  noteHasLink,
  noteHasTag,
  noteInFolder,
  resolveFieldValue,
} from './context';
import { evaluateExpression, parseDateValue } from './expression';

function isValueEmpty(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'string') return val.trim().length === 0;
  if (Array.isArray(val)) return val.length === 0;
  return false;
}

function toComparableNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    return Number.isNaN(n) ? null : n;
  }
  return null;
}

function toBoolean(val: unknown): boolean | null {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower === 'true') return true;
    if (lower === 'false') return false;
  }
  return null;
}

function startOfLocalDayMs(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0).getTime();
}

export function isFilterNodeActive(node: FilterNode): boolean {
  if (node.type === 'condition') {
    if (!node.field.trim()) return false;
    if (VALUELESS_OPERATORS.has(node.operator)) return true;
    if (MULTI_VALUE_OPERATORS.has(node.operator)) {
      return getConditionValues(node).length > 0;
    }
    return (node.value ?? '').trim().length > 0;
  }
  if (node.type === 'expression') {
    return node.expression.trim().length > 0;
  }
  return node.children.some(isFilterNodeActive);
}

function matchesSingleContains(field: string, actual: unknown, ctx: NoteContext, needle: string): boolean {
  if (field === 'file.tags') {
    return noteHasTag(ctx.file.tags, needle);
  }
  if (field === 'file.links') {
    return noteHasLink(ctx.file.links, needle);
  }
  if (Array.isArray(actual)) {
    const target = needle.trim().toLowerCase();
    return actual.some((item) => String(item ?? '').toLowerCase() === target);
  }
  if (actual === null || actual === undefined) return false;
  return String(actual).toLowerCase().includes(needle.toLowerCase());
}

export function evaluateVisualCondition(
  cond: VisualConditionNode,
  ctx: NoteContext,
  now = new Date()
): boolean {
  const field = cond.field.trim();
  if (!field) return false;

  const actual = resolveFieldValue(ctx, field);
  const rawValue = cond.value ?? '';

  switch (cond.operator) {
    case 'is-empty':
      return isValueEmpty(actual);

    case 'is-not-empty':
      return !isValueEmpty(actual);

    case 'is-true':
      return toBoolean(actual) === true;

    case 'is-false':
      return toBoolean(actual) === false;

    case 'in-folder':
      return noteInFolder(ctx.file.folder, rawValue);

    case 'is': {
      if (field === 'file.folder') {
        return normalizeFolder(String(actual ?? '')) === normalizeFolder(rawValue);
      }
      if (actual instanceof Date) {
        const target = parseDateValue(rawValue);
        if (!target) return false;
        return (
          actual.getFullYear() === target.getFullYear() &&
          actual.getMonth() === target.getMonth() &&
          actual.getDate() === target.getDate()
        );
      }
      const numActual = toComparableNumber(actual);
      const numTarget = toComparableNumber(rawValue);
      if (numActual !== null && numTarget !== null) {
        return numActual === numTarget;
      }
      if (actual === null || actual === undefined) return false;
      return String(actual).toLowerCase() === rawValue.trim().toLowerCase();
    }

    case 'is-not': {
      if (field === 'file.folder') {
        return normalizeFolder(String(actual ?? '')) !== normalizeFolder(rawValue);
      }
      if (actual instanceof Date) {
        const target = parseDateValue(rawValue);
        if (!target) return true;
        return !(
          actual.getFullYear() === target.getFullYear() &&
          actual.getMonth() === target.getMonth() &&
          actual.getDate() === target.getDate()
        );
      }
      const numActual = toComparableNumber(actual);
      const numTarget = toComparableNumber(rawValue);
      if (numActual !== null && numTarget !== null) {
        return numActual !== numTarget;
      }
      if (actual === null || actual === undefined) return true;
      return String(actual).toLowerCase() !== rawValue.trim().toLowerCase();
    }

    case 'contains':
      return matchesSingleContains(field, actual, ctx, rawValue);

    case 'not-contains':
      return !matchesSingleContains(field, actual, ctx, rawValue);

    case 'contains-any': {
      const vals = getConditionValues(cond);
      if (vals.length === 0) return false;
      return vals.some((v) => matchesSingleContains(field, actual, ctx, v));
    }

    case 'contains-all': {
      const vals = getConditionValues(cond);
      if (vals.length === 0) return false;
      return vals.every((v) => matchesSingleContains(field, actual, ctx, v));
    }

    case 'starts-with': {
      if (actual === null || actual === undefined) return false;
      return String(actual).toLowerCase().startsWith(rawValue.toLowerCase());
    }

    case 'not-starts-with': {
      if (actual === null || actual === undefined) return true;
      return !String(actual).toLowerCase().startsWith(rawValue.toLowerCase());
    }

    case 'ends-with': {
      if (actual === null || actual === undefined) return false;
      return String(actual).toLowerCase().endsWith(rawValue.toLowerCase());
    }

    case 'not-ends-with': {
      if (actual === null || actual === undefined) return true;
      return !String(actual).toLowerCase().endsWith(rawValue.toLowerCase());
    }

    case 'matches-regex': {
      if (actual === null || actual === undefined || !rawValue) return false;
      try {
        const regex = new RegExp(rawValue);
        return regex.test(String(actual));
      } catch {
        return false;
      }
    }

    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte': {
      const a = toComparableNumber(actual);
      const b = toComparableNumber(rawValue);
      if (a === null || b === null) return false;
      if (cond.operator === 'gt') return a > b;
      if (cond.operator === 'gte') return a >= b;
      if (cond.operator === 'lt') return a < b;
      return a <= b;
    }

    case 'before':
    case 'after':
    case 'on-or-before':
    case 'on-or-after': {
      const a = parseDateValue(actual);
      const b = parseDateValue(rawValue);
      if (!a || !b) return false;
      const aDay = startOfLocalDayMs(a);
      const bDay = startOfLocalDayMs(b);
      if (cond.operator === 'before') return aDay < bDay;
      if (cond.operator === 'after') return aDay > bDay;
      if (cond.operator === 'on-or-before') return aDay <= bDay;
      return aDay >= bDay;
    }

    case 'within-last-days': {
      const a = parseDateValue(actual);
      const days = toComparableNumber(rawValue);
      if (!a || days === null || days < 0) return false;
      const diffMs = now.getTime() - a.getTime();
      return diffMs >= 0 && diffMs <= days * 24 * 60 * 60 * 1000;
    }

    default:
      return false;
  }
}

export function evaluateFilterNode(node: FilterNode, ctx: NoteContext, now = new Date()): boolean {
  if (node.type === 'condition') {
    return evaluateVisualCondition(node, ctx, now);
  }
  if (node.type === 'expression') {
    return evaluateExpression(node.expression, ctx, now);
  }
  return evaluateFilterGroup(node, ctx, now);
}

export function evaluateFilterGroup(group: FilterGroupNode, ctx: NoteContext, now = new Date()): boolean {
  const activeChildren = group.children.filter(isFilterNodeActive);
  if (activeChildren.length === 0) {
    return false;
  }
  if (group.logic === 'and') {
    return activeChildren.every((child) => evaluateFilterNode(child, ctx, now));
  }
  if (group.logic === 'or') {
    return activeChildren.some((child) => evaluateFilterNode(child, ctx, now));
  }
  return activeChildren.every((child) => !evaluateFilterNode(child, ctx, now));
}

export function findMatchingRule(rules: ViewRule[], ctx: NoteContext, now = new Date()): ViewRule | null {
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (evaluateFilterGroup(rule.filter, ctx, now)) {
      return rule;
    }
  }
  return null;
}

function escapeDoubleQuotes(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function quote(str: string): string {
  return `"${escapeDoubleQuotes(str)}"`;
}

function formatFieldRef(field: string): string {
  const trimmed = field.trim();
  if (trimmed.startsWith('file.') || trimmed.startsWith('note.')) {
    return trimmed;
  }
  if (/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(trimmed)) {
    return trimmed;
  }
  return `note[${quote(trimmed)}]`;
}

/**
 * Converts a VisualConditionNode into an equivalent Bases-style expression string.
 */
export function visualConditionToExpression(cond: VisualConditionNode): string {
  const field = cond.field.trim();
  const ref = formatFieldRef(field);
  const val = cond.value ?? '';
  const quoted = quote(val);

  switch (cond.operator) {
    case 'in-folder':
      return `file.inFolder(${quoted})`;
    case 'contains':
      if (field === 'file.tags') return `file.hasTag(${quoted})`;
      if (field === 'file.links') return `file.hasLink(${quoted})`;
      return `${ref}.contains(${quoted})`;
    case 'not-contains':
      if (field === 'file.tags') return `!file.hasTag(${quoted})`;
      if (field === 'file.links') return `!file.hasLink(${quoted})`;
      return `!${ref}.contains(${quoted})`;
    case 'contains-any': {
      const vals = getConditionValues(cond);
      if (field === 'file.tags') {
        if (vals.length === 0) return 'file.hasTag("")';
        return vals.map((v) => `file.hasTag(${quote(v)})`).join(' || ');
      }
      return `${ref}.containsAny(${vals.map(quote).join(', ')})`;
    }
    case 'contains-all': {
      const vals = getConditionValues(cond);
      if (field === 'file.tags') {
        if (vals.length === 0) return 'file.hasTag("")';
        return vals.map((v) => `file.hasTag(${quote(v)})`).join(' && ');
      }
      return `${ref}.containsAll(${vals.map(quote).join(', ')})`;
    }
    case 'is':
      if (field === 'file.size' && val !== '' && !Number.isNaN(Number(val))) {
        return `${ref} == ${val}`;
      }
      return `${ref} == ${quoted}`;
    case 'is-not':
      if (field === 'file.size' && val !== '' && !Number.isNaN(Number(val))) {
        return `${ref} != ${val}`;
      }
      return `${ref} != ${quoted}`;
    case 'starts-with':
      return `${ref}.startsWith(${quoted})`;
    case 'not-starts-with':
      return `!${ref}.startsWith(${quoted})`;
    case 'ends-with':
      return `${ref}.endsWith(${quoted})`;
    case 'not-ends-with':
      return `!${ref}.endsWith(${quoted})`;
    case 'matches-regex':
      return `/${val.replace(/\//g, '\\/')}/.matches(${ref})`;
    case 'gt':
      return `${ref} > ${val || '0'}`;
    case 'gte':
      return `${ref} >= ${val || '0'}`;
    case 'lt':
      return `${ref} < ${val || '0'}`;
    case 'lte':
      return `${ref} <= ${val || '0'}`;
    case 'before':
      return `${ref} < date(${quoted})`;
    case 'after':
      return `${ref} > date(${quoted})`;
    case 'on-or-before':
      return `${ref} <= date(${quoted})`;
    case 'on-or-after':
      return `${ref} >= date(${quoted})`;
    case 'within-last-days':
      return `(now() - ${ref}).days <= ${val || '7'}`;
    case 'is-true':
      return `${ref} == true`;
    case 'is-false':
      return `${ref} == false`;
    case 'is-empty':
      return `${ref}.isEmpty()`;
    case 'is-not-empty':
      return `!${ref}.isEmpty()`;
  }
}
