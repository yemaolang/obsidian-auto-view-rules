import { describe, expect, it } from 'vitest';
import {
  exportRulesToJson,
  exportRulesToYaml,
  importRulesAuto,
  importRulesFromJson,
  importRulesFromYaml,
  tryExpressionToVisualCondition,
} from '../src/io/serializer';
import { ViewRule } from '../src/types';

const sampleRules: ViewRule[] = [
  {
    id: 'rule_1',
    name: 'Reading Notes',
    enabled: true,
    targetMode: 'reading',
    filter: {
      id: 'grp_1',
      type: 'group',
      logic: 'and',
      children: [
        { id: 'c1', type: 'condition', field: 'file.folder', operator: 'in-folder', value: 'Reading' },
        { id: 'c2', type: 'condition', field: 'status', operator: 'is', value: 'done' },
        {
          id: 'grp_2',
          type: 'group',
          logic: 'not',
          children: [
            { id: 'c3', type: 'condition', field: 'file.tags', operator: 'contains', value: 'draft' },
          ],
        },
        { id: 'e1', type: 'expression', expression: 'priority > 2 && !status.isEmpty()' },
      ],
    },
  },
];

describe('JSON and Bases-style YAML serializer', () => {
  it('round-trips rules cleanly via JSON', () => {
    const json = exportRulesToJson(sampleRules);
    const imported = importRulesFromJson(json);
    expect(imported).toHaveLength(1);
    expect(imported[0].name).toBe('Reading Notes');
    expect(imported[0].targetMode).toBe('reading');
    expect(imported[0].filter.children).toHaveLength(4);
  });

  it('exports Bases-style YAML and smartly restores visual & expression nodes on import', () => {
    const yamlStr = exportRulesToYaml(sampleRules);
    expect(yamlStr).toContain('file.inFolder("Reading")');
    expect(yamlStr).toContain('status == "done"');
    expect(yamlStr).toContain('not:');

    const imported = importRulesFromYaml(yamlStr);
    expect(imported).toHaveLength(1);
    const children = imported[0].filter.children;
    expect(children[0].type).toBe('condition');
    if (children[0].type === 'condition') {
      expect(children[0].field).toBe('file.folder');
      expect(children[0].operator).toBe('in-folder');
      expect(children[0].value).toBe('Reading');
    }
    expect(children[1].type).toBe('condition');
    expect(children[2].type).toBe('group');
    // Compound expression stays as expression node
    expect(children[3].type).toBe('expression');
  });

  it('auto-detects JSON vs YAML in importRulesAuto', () => {
    const json = exportRulesToJson(sampleRules);
    const yamlStr = exportRulesToYaml(sampleRules);
    expect(importRulesAuto(json)).toHaveLength(1);
    expect(importRulesAuto(yamlStr)).toHaveLength(1);
  });

  it('converts canonical expressions to visual conditions and returns null for complex ones', () => {
    const visual = tryExpressionToVisualCondition('!file.hasTag("archived")');
    expect(visual?.field).toBe('file.tags');
    expect(visual?.operator).toBe('not-contains');
    expect(visual?.value).toBe('archived');

    const multiTag = tryExpressionToVisualCondition('file.hasTag("book") || file.hasTag("doc")');
    expect(multiTag?.field).toBe('file.tags');
    expect(multiTag?.operator).toBe('contains-any');
    expect(multiTag?.values).toEqual(['book', 'doc']);

    const notStarts = tryExpressionToVisualCondition('!file.basename.startsWith("WIP")');
    expect(notStarts?.field).toBe('file.basename');
    expect(notStarts?.operator).toBe('not-starts-with');
    expect(notStarts?.value).toBe('WIP');

    expect(tryExpressionToVisualCondition('a == 1 && b == 2')).toBeNull();
  });
});
