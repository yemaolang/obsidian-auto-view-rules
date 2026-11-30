import { describe, expect, it } from 'vitest';
import { NoteContext } from '../src/engine/context';
import {
  evaluateFilterGroup,
  findMatchingRule,
  visualConditionToExpression,
} from '../src/engine/evaluator';
import {
  FilterGroupNode,
  getFieldKind,
  OPERATORS_BY_KIND,
  ViewRule,
} from '../src/types';

const ctx: NoteContext = {
  file: {
    name: 'Design Spec.md',
    basename: 'Design Spec',
    path: 'Archive/2026/Design Spec.md',
    folder: 'Archive/2026',
    ext: 'md',
    size: 2500,
    ctime: new Date('2026-11-10T00:00:00Z').getTime(),
    mtime: new Date('2026-11-29T00:00:00Z').getTime(),
    tags: ['docs/spec', 'final'],
    links: ['Index'],
    embeds: [],
  },
  properties: {
    status: 'published',
    rating: 5,
    readonly: true,
    emptyProp: '',
  },
};

const fixedNow = new Date('2026-11-30T12:00:00Z');

describe('Visual filter & nested group evaluator', () => {
  it('returns false for empty filter group to avoid matching entire vault', () => {
    const emptyGroup: FilterGroupNode = { id: 'g1', type: 'group', logic: 'and', children: [] };
    expect(evaluateFilterGroup(emptyGroup, ctx, fixedNow)).toBe(false);
  });

  it('evaluates nested AND / OR / NOT groups with visual + expression conditions', () => {
    const group: FilterGroupNode = {
      id: 'root',
      type: 'group',
      logic: 'and',
      children: [
        { id: 'c1', type: 'condition', field: 'file.folder', operator: 'in-folder', value: 'Archive' },
        {
          id: 'sub-or',
          type: 'group',
          logic: 'or',
          children: [
            { id: 'c2', type: 'condition', field: 'file.tags', operator: 'contains', value: 'docs' },
            { id: 'c3', type: 'condition', field: 'rating', operator: 'lt', value: '3' },
          ],
        },
        {
          id: 'sub-not',
          type: 'group',
          logic: 'not',
          children: [
            { id: 'e1', type: 'expression', expression: 'status == "draft"' },
          ],
        },
      ],
    };

    expect(evaluateFilterGroup(group, ctx, fixedNow)).toBe(true);
  });

  it('evaluates numeric, boolean, empty, date, and regex operators', () => {
    const group: FilterGroupNode = {
      id: 'root',
      type: 'group',
      logic: 'and',
      children: [
        { id: '1', type: 'condition', field: 'file.size', operator: 'gte', value: '2000' },
        { id: '2', type: 'condition', field: 'readonly', operator: 'is-true', value: '' },
        { id: '3', type: 'condition', field: 'emptyProp', operator: 'is-empty', value: '' },
        { id: '4', type: 'condition', field: 'file.mtime', operator: 'within-last-days', value: '3' },
        { id: '5', type: 'condition', field: 'file.basename', operator: 'matches-regex', value: '^Design\\s+' },
      ],
    };
    expect(evaluateFilterGroup(group, ctx, fixedNow)).toBe(true);
  });

  it('applies top-to-bottom priority and skips disabled rules', () => {
    const rules: ViewRule[] = [
      {
        id: 'r1',
        name: 'Disabled Rule',
        enabled: false,
        targetMode: 'source',
        filter: {
          id: 'g1',
          type: 'group',
          logic: 'and',
          children: [{ id: 'c1', type: 'condition', field: 'file.folder', operator: 'in-folder', value: 'Archive' }],
        },
      },
      {
        id: 'r2',
        name: 'Archive Reading',
        enabled: true,
        targetMode: 'reading',
        filter: {
          id: 'g2',
          type: 'group',
          logic: 'and',
          children: [{ id: 'c2', type: 'condition', field: 'file.folder', operator: 'in-folder', value: 'Archive' }],
        },
      },
      {
        id: 'r3',
        name: 'Final Source',
        enabled: true,
        targetMode: 'source',
        filter: {
          id: 'g3',
          type: 'group',
          logic: 'and',
          children: [{ id: 'c3', type: 'condition', field: 'file.tags', operator: 'contains', value: 'final' }],
        },
      },
    ];

    const matched = findMatchingRule(rules, ctx, fixedNow);
    expect(matched?.id).toBe('r2');
    expect(matched?.targetMode).toBe('reading');
  });

  it('evaluates multi-value contains-any / contains-all and negated prefix/suffix operators', () => {
    const group: FilterGroupNode = {
      id: 'multi',
      type: 'group',
      logic: 'and',
      children: [
        {
          id: 'm1',
          type: 'condition',
          field: 'file.tags',
          operator: 'contains-any',
          value: 'missing',
          values: ['missing', 'docs'],
        },
        {
          id: 'm2',
          type: 'condition',
          field: 'file.tags',
          operator: 'contains-all',
          value: 'docs',
          values: ['docs', 'final'],
        },
        {
          id: 'm3',
          type: 'condition',
          field: 'file.basename',
          operator: 'not-starts-with',
          value: 'Draft',
        },
        {
          id: 'm4',
          type: 'condition',
          field: 'file.basename',
          operator: 'not-ends-with',
          value: 'WIP',
        },
      ],
    };
    expect(evaluateFilterGroup(group, ctx, fixedNow)).toBe(true);
  });

  it('ignores incomplete empty-value draft conditions and nested draft groups like Obsidian Bases', () => {
    const groupWithDrafts: FilterGroupNode = {
      id: 'root',
      type: 'group',
      logic: 'and',
      children: [
        { id: 'c1', type: 'condition', field: 'file.folder', operator: 'in-folder', value: 'Archive' },
        { id: 'c2', type: 'condition', field: 'status', operator: 'is', value: 'published' },
        {
          id: 'draft-sub',
          type: 'group',
          logic: 'and',
          children: [
            { id: 'd1', type: 'condition', field: 'file.tags', operator: 'contains', value: '' },
          ],
        },
      ],
    };
    expect(evaluateFilterGroup(groupWithDrafts, ctx, fixedNow)).toBe(true);

    const onlyDrafts: FilterGroupNode = {
      id: 'only-draft',
      type: 'group',
      logic: 'and',
      children: [
        { id: 'd1', type: 'condition', field: 'file.tags', operator: 'contains', value: '' },
      ],
    };
    expect(evaluateFilterGroup(onlyDrafts, ctx, fixedNow)).toBe(false);
  });

  it('evaluates on-or-before and on-or-after date operators', () => {
    const group: FilterGroupNode = {
      id: 'date-ops',
      type: 'group',
      logic: 'and',
      children: [
        { id: 'd1', type: 'condition', field: 'file.mtime', operator: 'on-or-before', value: '2026-11-29' },
        { id: 'd2', type: 'condition', field: 'file.mtime', operator: 'on-or-after', value: '2026-11-29' },
      ],
    };
    expect(evaluateFilterGroup(group, ctx, fixedNow)).toBe(true);
  });

  it('restricts operators strictly by property type with case-insensitive lookup', () => {
    const propTypes = { type: 'string' as const, complete: 'boolean' as const, rating: 'number' as const };
    expect(getFieldKind('Type', propTypes)).toBe('string');
    expect(getFieldKind('complete', propTypes)).toBe('boolean');
    expect(getFieldKind('unknownProp', propTypes)).toBe('string');

    expect(OPERATORS_BY_KIND.string).not.toContain('gt');
    expect(OPERATORS_BY_KIND.string).not.toContain('is-true');
    expect(OPERATORS_BY_KIND.string).not.toContain('before');
    expect(OPERATORS_BY_KIND.boolean).toEqual(['is-true', 'is-false', 'is-empty', 'is-not-empty']);
    expect(OPERATORS_BY_KIND.number).not.toContain('contains');
  });

  it('converts visual conditions to Bases-style expressions', () => {
    expect(
      visualConditionToExpression({
        id: '1',
        type: 'condition',
        field: 'file.folder',
        operator: 'in-folder',
        value: 'Reading',
      })
    ).toBe('file.inFolder("Reading")');

    expect(
      visualConditionToExpression({
        id: '2',
        type: 'condition',
        field: 'file.tags',
        operator: 'contains-any',
        value: 'book',
        values: ['book', 'article'],
      })
    ).toBe('file.hasTag("book") || file.hasTag("article")');

    expect(
      visualConditionToExpression({
        id: '3',
        type: 'condition',
        field: 'file.basename',
        operator: 'not-starts-with',
        value: 'Temp',
      })
    ).toBe('!file.basename.startsWith("Temp")');
  });
});
