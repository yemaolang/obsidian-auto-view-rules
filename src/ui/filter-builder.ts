import { App, setIcon } from 'obsidian';
import {
  BUILTIN_FIELDS,
  createEmptyCondition,
  createEmptyExpression,
  createEmptyGroup,
  ExpressionConditionNode,
  FieldKind,
  FilterGroupNode,
  FilterLogic,
  FilterNode,
  FilterOperator,
  getConditionValues,
  getDefaultOperatorForField,
  getFieldKind,
  MULTI_VALUE_OPERATORS,
  OPERATORS_BY_KIND,
  VALUELESS_OPERATORS,
  VisualConditionNode,
} from '../types';
import { Translations } from '../i18n';
import { visualConditionToExpression } from '../engine/evaluator';
import { validateExpression } from '../engine/expression';
import { tryExpressionToVisualCondition } from '../io/serializer';
import { PopoverItem, SearchablePopover } from './searchable-popover';

export interface VaultSuggestions {
  frontmatterProperties: string[];
  propertyTypes: Record<string, FieldKind>;
  propertyValues: Record<string, string[]>;
  folders: string[];
  tags: string[];
  basenames: string[];
  paths: string[];
}

function mapObsidianPropType(rawType: string | undefined, propName: string): FieldKind | null {
  if (propName.toLowerCase() === 'aliases' || propName.toLowerCase() === 'cssclasses') {
    return 'list';
  }
  switch (rawType) {
    case 'multitext':
    case 'aliases':
    case 'tags':
      return 'list';
    case 'number':
      return 'number';
    case 'checkbox':
      return 'boolean';
    case 'date':
    case 'datetime':
      return 'date';
    case 'text':
      return 'string';
    default:
      return null;
  }
}

export function getFieldIcon(field: string, propertyTypes?: Record<string, FieldKind>): string {
  const builtin = BUILTIN_FIELDS.find((f) => f.key === field);
  if (builtin) return builtin.icon;
  if (field.toLowerCase() === 'aliases') return 'corner-up-right';
  const kind = propertyTypes?.[field] ?? propertyTypes?.[field.toLowerCase()];
  switch (kind) {
    case 'list':
      return 'list';
    case 'date':
      return 'calendar';
    case 'boolean':
      return 'check-square';
    case 'number':
      return 'hash';
    case 'tags':
      return 'tag';
    default:
      return 'align-left';
  }
}

export function collectVaultSuggestions(app: App): VaultSuggestions {
  const propSet = new Set<string>();
  const propertyTypes: Record<string, FieldKind> = {};
  const propValueSets = new Map<string, Set<string>>();
  const folderSet = new Set<string>();
  const tagSet = new Set<string>();
  const basenameSet = new Set<string>();
  const pathSet = new Set<string>();

  // Try Obsidian's internal metadataTypeManager for accurate property types
  const typeManager = (
    app as unknown as {
      metadataTypeManager?: {
        getAllProperties?: () => Record<string, { name?: string; type?: string; widget?: string }>;
        getAssignedType?: (name: string) => string | undefined;
      };
    }
  ).metadataTypeManager;

  if (typeManager?.getAllProperties) {
    try {
      const allProps = typeManager.getAllProperties();
      for (const [key, info] of Object.entries(allProps ?? {})) {
        const displayName = info?.name || key;
        if (!displayName || displayName.toLowerCase() === 'tags' || displayName.toLowerCase() === 'tag') continue;
        propSet.add(displayName);
        const rawType = info?.type ?? info?.widget;
        const mapped = mapObsidianPropType(rawType, displayName);
        if (mapped) {
          propertyTypes[displayName.toLowerCase()] = mapped;
        }
      }
    } catch {
      // ignore if internal API shape differs
    }
  }

  // Collect folders
  const allFiles = app.vault.getAllLoadedFiles();
  for (const abstract of allFiles) {
    if ('children' in abstract && abstract.path && abstract.path !== '/') {
      folderSet.add(abstract.path);
    }
  }

  // Collect frontmatter properties, values, tags, basenames, paths
  const mdFiles = app.vault.getMarkdownFiles();
  for (const file of mdFiles) {
    basenameSet.add(file.basename);
    pathSet.add(file.path);

    const cache = app.metadataCache.getFileCache(file);
    if (cache?.frontmatter) {
      for (const [key, val] of Object.entries(cache.frontmatter)) {
        if (key === 'position') continue;
        if (key === 'tags' || key === 'tag') {
          if (typeof val === 'string') {
            val.split(/[,\s]+/).forEach((t) => {
              const clean = t.trim().replace(/^#+/, '');
              if (clean) tagSet.add(clean);
            });
          } else if (Array.isArray(val)) {
            val.forEach((t) => {
              if (typeof t === 'string') {
                const clean = t.trim().replace(/^#+/, '');
                if (clean) tagSet.add(clean);
              }
            });
          }
          continue;
        }

        propSet.add(key);
        const lowerKey = key.toLowerCase();

        if (!(lowerKey in propertyTypes)) {
          const assigned = typeManager?.getAssignedType?.(key) ?? typeManager?.getAssignedType?.(lowerKey);
          const mapped = mapObsidianPropType(assigned, key);
          if (mapped) {
            propertyTypes[lowerKey] = mapped;
          } else if (typeof val === 'boolean') {
            propertyTypes[lowerKey] = 'boolean';
          } else if (typeof val === 'number') {
            propertyTypes[lowerKey] = 'number';
          } else if (Array.isArray(val)) {
            propertyTypes[lowerKey] = 'list';
          } else if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val)) {
            propertyTypes[lowerKey] = 'date';
          } else if (typeof val === 'string') {
            propertyTypes[lowerKey] = 'string';
          }
        }

        let valSet = propValueSets.get(key);
        if (!valSet) {
          valSet = new Set<string>();
          propValueSets.set(key, valSet);
        }
        if (Array.isArray(val)) {
          for (const item of val) {
            if (item !== null && item !== undefined && String(item).trim()) {
              valSet.add(String(item).trim());
            }
          }
        } else if (val !== null && val !== undefined && typeof val !== 'object') {
          const str = String(val).trim();
          if (str) valSet.add(str);
        }
      }
    }

    if (cache?.tags) {
      for (const t of cache.tags) {
        const clean = t.tag.replace(/^#+/, '');
        if (clean) tagSet.add(clean);
      }
    }
  }

  const propertyValues: Record<string, string[]> = {};
  for (const [k, set] of propValueSets.entries()) {
    propertyValues[k] = Array.from(set).sort((a, b) => a.localeCompare(b));
  }

  return {
    frontmatterProperties: Array.from(propSet).sort((a, b) => a.localeCompare(b)),
    propertyTypes,
    propertyValues,
    folders: Array.from(folderSet).sort((a, b) => a.localeCompare(b)),
    tags: Array.from(tagSet).sort((a, b) => a.localeCompare(b)),
    basenames: Array.from(basenameSet).sort((a, b) => a.localeCompare(b)),
    paths: Array.from(pathSet).sort((a, b) => a.localeCompare(b)),
  };
}

export interface FilterBuilderOptions {
  containerEl: HTMLElement;
  rootGroup: FilterGroupNode;
  t: Translations;
  suggestions: VaultSuggestions;
  onChange: () => void;
}

export class FilterBuilderRenderer {
  constructor(private readonly opts: FilterBuilderOptions) {}

  render(): void {
    const { containerEl, rootGroup } = this.opts;
    containerEl.empty();
    containerEl.addClass('avr-filter-builder');
    this.renderGroup(containerEl, rootGroup, null, 0);
  }

  private renderGroup(
    parent: HTMLElement,
    group: FilterGroupNode,
    parentGroup: FilterGroupNode | null,
    depth: number
  ): void {
    const { t, onChange } = this.opts;
    const groupEl = parent.createDiv({
      cls: `avr-filter-group ${depth > 0 ? 'avr-filter-group-nested' : 'avr-filter-group-root'}`,
    });

    // Bases-style borderless logic switcher header
    const headerEl = groupEl.createDiv({ cls: 'avr-group-header' });
    const logicSelect = headerEl.createEl('select', { cls: 'avr-logic-ghost-select' });
    (['and', 'or', 'not'] as FilterLogic[]).forEach((logic) => {
      const opt = logicSelect.createEl('option', {
        value: logic,
        text: t.logicLabels[logic],
      });
      if (group.logic === logic) opt.selected = true;
    });
    logicSelect.addEventListener('change', () => {
      group.logic = logicSelect.value as FilterLogic;
      onChange();
    });

    if (parentGroup) {
      const delGroupBtn = headerEl.createEl('button', {
        cls: 'clickable-icon avr-icon-btn avr-danger-btn',
        attr: { 'aria-label': t.deleteGroup, title: t.deleteGroup, type: 'button' },
      });
      setIcon(delGroupBtn, 'x');
      delGroupBtn.addEventListener('click', () => {
        const idx = parentGroup.children.findIndex((c) => c.id === group.id);
        if (idx >= 0) {
          parentGroup.children.splice(idx, 1);
          onChange();
          this.render();
        }
      });
    }

    // Children rows
    const childrenEl = groupEl.createDiv({ cls: 'avr-group-children' });
    group.children.forEach((child) => {
      if (child.type === 'group') {
        this.renderGroup(childrenEl, child, group, depth + 1);
      } else if (child.type === 'condition') {
        this.renderVisualCondition(childrenEl, child, group);
      } else {
        this.renderExpressionCondition(childrenEl, child, group);
      }
    });

    // Bases-style ghost footer buttons (+ 添加筛选器  + 添加筛选器组)
    const footerEl = groupEl.createDiv({ cls: 'avr-group-footer' });

    const addFilterBtn = footerEl.createEl('button', {
      cls: 'avr-ghost-action-btn',
      attr: { type: 'button' },
    });
    setIcon(addFilterBtn.createSpan({ cls: 'avr-btn-icon' }), 'plus');
    addFilterBtn.createSpan({ text: t.addFilter });
    addFilterBtn.addEventListener('click', () => {
      group.children.push(createEmptyCondition('file.folder'));
      onChange();
      this.render();
    });

    const addGroupBtn = footerEl.createEl('button', {
      cls: 'avr-ghost-action-btn',
      attr: { type: 'button' },
    });
    setIcon(addGroupBtn.createSpan({ cls: 'avr-btn-icon' }), 'plus');
    addGroupBtn.createSpan({ text: t.addFilterGroup });
    addGroupBtn.addEventListener('click', () => {
      const sub = createEmptyGroup('and');
      sub.children.push(createEmptyCondition('file.tags'));
      group.children.push(sub);
      onChange();
      this.render();
    });
  }

  private getFieldDisplayLabel(field: string): string {
    const { t } = this.opts;
    if (field in t.builtinFieldLabels) {
      return t.builtinFieldLabels[field];
    }
    return field || t.noValuePlaceholder;
  }

  private getValueSuggestionsForField(field: string): string[] {
    const { suggestions } = this.opts;
    if (field === 'file.folder') return suggestions.folders;
    if (field === 'file.tags') return suggestions.tags;
    if (field === 'file.basename') return suggestions.basenames;
    if (field === 'file.path') return suggestions.paths;
    return suggestions.propertyValues[field] ?? [];
  }

  private renderVisualCondition(
    parent: HTMLElement,
    cond: VisualConditionNode,
    parentGroup: FilterGroupNode
  ): void {
    const { t, suggestions, onChange } = this.opts;
    const rowEl = parent.createDiv({ cls: 'avr-filter-row' });

    // Unified Bases-style segmented pill
    const pillEl = rowEl.createDiv({ cls: 'avr-filter-pill' });

    // 1. Property selector segment
    const fieldBtn = pillEl.createEl('button', {
      cls: 'avr-pill-segment avr-pill-field',
      attr: { type: 'button' },
    });
    const fieldIconEl = fieldBtn.createSpan({ cls: 'avr-pill-icon' });
    setIcon(fieldIconEl, getFieldIcon(cond.field, suggestions.propertyTypes));
    fieldBtn.createSpan({
      cls: 'avr-pill-text',
      text: this.getFieldDisplayLabel(cond.field),
    });
    setIcon(fieldBtn.createSpan({ cls: 'avr-pill-chevron' }), 'chevrons-up-down');

    fieldBtn.addEventListener('click', () => {
      const items: PopoverItem[] = BUILTIN_FIELDS.map((bf) => ({
        value: bf.key,
        label: t.builtinFieldLabels[bf.key] ?? bf.key,
        secondaryText: bf.key,
        icon: bf.icon,
      }));

      suggestions.frontmatterProperties.forEach((prop, i) => {
        items.push({
          value: prop,
          label: prop,
          icon: getFieldIcon(prop, suggestions.propertyTypes),
          dividerBefore: i === 0 && items.length > 0,
        });
      });

      new SearchablePopover({
        anchorEl: fieldBtn,
        items,
        selectedValues: [cond.field],
        placeholder: t.searchPlaceholder,
        noMatchesText: t.noMatches,
        allowCustomValue: true,
        customValueLabel: t.useCustomValue,
        minWidth: 250,
        onSelect: (newField) => {
          if (newField !== cond.field) {
            cond.field = newField;
            const kind = getFieldKind(newField, suggestions.propertyTypes);
            const allowedOps = OPERATORS_BY_KIND[kind];
            if (!allowedOps.includes(cond.operator)) {
              cond.operator = getDefaultOperatorForField(newField, suggestions.propertyTypes);
            }
            cond.value = '';
            cond.values = undefined;
            onChange();
            this.render();
          }
        },
      });
    });

    // 2. Operator selector segment
    const kind = getFieldKind(cond.field, suggestions.propertyTypes);
    const allowedOps = OPERATORS_BY_KIND[kind];
    if (!allowedOps.includes(cond.operator)) {
      cond.operator = allowedOps[0];
    }

    const getOpLabel = (op: FilterOperator): string => {
      if (kind === 'date' && op === 'is') return 'is on';
      return t.operators[op] ?? op;
    };

    const opBtn = pillEl.createEl('button', {
      cls: 'avr-pill-segment avr-pill-operator',
      attr: { type: 'button' },
    });
    opBtn.createSpan({
      cls: 'avr-pill-text',
      text: getOpLabel(cond.operator),
    });
    setIcon(opBtn.createSpan({ cls: 'avr-pill-chevron' }), 'chevrons-up-down');

    opBtn.addEventListener('click', () => {
      const items: PopoverItem[] = allowedOps.map((op) => ({
        value: op,
        label: getOpLabel(op),
      }));

      new SearchablePopover({
        anchorEl: opBtn,
        items,
        selectedValues: [cond.operator],
        placeholder: t.searchPlaceholder,
        noMatchesText: t.noMatches,
        minWidth: 210,
        onSelect: (newOp) => {
          const op = newOp as FilterOperator;
          if (op !== cond.operator) {
            const wasMulti = MULTI_VALUE_OPERATORS.has(cond.operator);
            const isMulti = MULTI_VALUE_OPERATORS.has(op);
            if (!wasMulti && isMulti && cond.value.trim()) {
              cond.values = [cond.value.trim()];
            } else if (wasMulti && !isMulti && cond.values?.length) {
              cond.value = cond.values[0];
              cond.values = undefined;
            }
            cond.operator = op;
            onChange();
            this.render();
          }
        },
      });
    });

    // 3. Value area
    const valueWrap = pillEl.createDiv({ cls: 'avr-pill-value-wrap' });
    const isValueless = VALUELESS_OPERATORS.has(cond.operator);
    const isMulti = MULTI_VALUE_OPERATORS.has(cond.operator);
    const valueSuggestions = this.getValueSuggestionsForField(cond.field);
    const isDirectTextOperator =
      cond.operator === 'matches-regex' ||
      cond.operator === 'within-last-days' ||
      cond.operator === 'before' ||
      cond.operator === 'after' ||
      cond.operator === 'on-or-before' ||
      cond.operator === 'on-or-after' ||
      cond.operator === 'gt' ||
      cond.operator === 'gte' ||
      cond.operator === 'lt' ||
      cond.operator === 'lte';

    if (isValueless) {
      valueWrap.addClass('is-valueless');
    } else if (isMulti) {
      const currentVals = getConditionValues(cond);
      valueWrap.addClass('avr-pill-value-clickable avr-chips-wrap');

      if (currentVals.length === 0) {
        valueWrap.createSpan({ cls: 'avr-pill-placeholder', text: t.noValuePlaceholder });
      } else {
        for (const v of currentVals) {
          const chip = valueWrap.createSpan({ cls: 'avr-value-chip' });
          chip.createSpan({ text: v });
          const removeBtn = chip.createSpan({ cls: 'avr-chip-remove' });
          setIcon(removeBtn, 'x');
          removeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const next = getConditionValues(cond).filter((x) => x !== v);
            cond.values = next;
            cond.value = next[0] ?? '';
            onChange();
            this.render();
          });
        }
      }

      valueWrap.addEventListener('click', () => {
        const current = getConditionValues(cond);
        const allOptions = Array.from(new Set([...valueSuggestions, ...current]));
        const items: PopoverItem[] = allOptions.map((val) => ({
          value: val,
          label: val,
        }));

        new SearchablePopover({
          anchorEl: valueWrap,
          items,
          selectedValues: current,
          placeholder: t.searchPlaceholder,
          noMatchesText: t.noMatches,
          multiSelect: true,
          allowCustomValue: true,
          customValueLabel: t.useCustomValue,
          minWidth: 230,
          onSelect: (picked) => {
            const list = getConditionValues(cond);
            const exists = list.includes(picked);
            const next = exists ? list.filter((x) => x !== picked) : [...list, picked];
            cond.values = next;
            cond.value = next[0] ?? '';
            onChange();
            this.render();
          },
        });
      });
    } else if (!isDirectTextOperator && (valueSuggestions.length > 0 || cond.field === 'file.folder' || cond.field === 'file.tags')) {
      valueWrap.addClass('avr-pill-value-clickable');
      if (cond.value.trim()) {
        valueWrap.createSpan({ cls: 'avr-pill-value-text', text: cond.value });
      } else {
        valueWrap.createSpan({ cls: 'avr-pill-placeholder', text: t.noValuePlaceholder });
      }

      valueWrap.addEventListener('click', () => {
        const allOptions = cond.value.trim()
          ? Array.from(new Set([cond.value.trim(), ...valueSuggestions]))
          : valueSuggestions;
        const items: PopoverItem[] = allOptions.map((val) => ({
          value: val,
          label: val,
        }));

        new SearchablePopover({
          anchorEl: valueWrap,
          items,
          selectedValues: cond.value ? [cond.value] : [],
          placeholder: t.searchPlaceholder,
          noMatchesText: t.noMatches,
          allowCustomValue: true,
          customValueLabel: t.useCustomValue,
          minWidth: 230,
          onSelect: (picked) => {
            cond.value = picked;
            onChange();
            this.render();
          },
        });
      });
    } else {
      const placeholder =
        cond.operator === 'before' ||
        cond.operator === 'after' ||
        cond.operator === 'on-or-before' ||
        cond.operator === 'on-or-after' ||
        (kind === 'date' && cond.operator === 'is')
          ? 'YYYY-MM-DD'
          : cond.operator === 'within-last-days'
            ? '7'
            : t.noValuePlaceholder;
      const input = valueWrap.createEl('input', {
        type: 'text',
        cls: 'avr-pill-inline-input',
        value: cond.value,
        attr: { placeholder },
      });
      input.addEventListener('input', () => {
        cond.value = input.value;
        onChange();
      });
    }

    // 4. Inline right-side icons (</> and ×) inside the SAME unified pill
    const actionsEl = pillEl.createDiv({ cls: 'avr-pill-actions' });

    const toExprBtn = actionsEl.createEl('button', {
      cls: 'clickable-icon avr-pill-action-btn',
      attr: { 'aria-label': t.switchToExpression, title: t.switchToExpression, type: 'button' },
    });
    setIcon(toExprBtn, 'code');
    toExprBtn.addEventListener('click', () => {
      const idx = parentGroup.children.findIndex((c) => c.id === cond.id);
      if (idx >= 0) {
        parentGroup.children[idx] = createEmptyExpression(visualConditionToExpression(cond));
        onChange();
        this.render();
      }
    });

    const delBtn = actionsEl.createEl('button', {
      cls: 'clickable-icon avr-pill-action-btn avr-danger-btn',
      attr: { 'aria-label': t.delete, title: t.delete, type: 'button' },
    });
    setIcon(delBtn, 'x');
    delBtn.addEventListener('click', () => {
      const idx = parentGroup.children.findIndex((c) => c.id === cond.id);
      if (idx >= 0) {
        parentGroup.children.splice(idx, 1);
        onChange();
        this.render();
      }
    });
  }

  private renderExpressionCondition(
    parent: HTMLElement,
    node: ExpressionConditionNode,
    parentGroup: FilterGroupNode
  ): void {
    const { t, onChange } = this.opts;
    const wrapperEl = parent.createDiv({ cls: 'avr-expression-block' });
    const rowEl = wrapperEl.createDiv({ cls: 'avr-filter-row' });

    const pillEl = rowEl.createDiv({ cls: 'avr-filter-pill avr-expression-pill' });

    const textarea = pillEl.createEl('textarea', {
      cls: 'avr-expression-textarea',
      attr: {
        rows: '1',
        spellcheck: 'false',
        placeholder: t.expressionPlaceholder,
      },
    });
    textarea.value = node.expression;

    const autoResize = () => {
      textarea.style.height = 'auto';
      textarea.style.height = `${Math.max(24, textarea.scrollHeight)}px`;
    };

    const actionsEl = pillEl.createDiv({ cls: 'avr-pill-actions' });

    const toVisualBtn = actionsEl.createEl('button', {
      cls: 'clickable-icon avr-pill-action-btn',
      attr: { 'aria-label': t.switchToVisual, title: t.switchToVisual, type: 'button' },
    });
    setIcon(toVisualBtn, 'sparkles');

    const delBtn = actionsEl.createEl('button', {
      cls: 'clickable-icon avr-pill-action-btn avr-danger-btn',
      attr: { 'aria-label': t.delete, title: t.delete, type: 'button' },
    });
    setIcon(delBtn, 'x');

    const statusEl = wrapperEl.createDiv({ cls: 'avr-expression-error' });

    const updateState = () => {
      autoResize();
      const trimmed = node.expression.trim();
      const convertible = Boolean(tryExpressionToVisualCondition(trimmed));
      toVisualBtn.toggleClass('avr-hidden', !convertible);

      if (!trimmed) {
        pillEl.removeClass('avr-pill-error');
        statusEl.setText('');
        return;
      }
      const res = validateExpression(trimmed);
      if (res.valid) {
        pillEl.removeClass('avr-pill-error');
        statusEl.setText('');
      } else {
        pillEl.addClass('avr-pill-error');
        statusEl.setText(res.error ?? 'Syntax error');
      }
    };

    window.setTimeout(updateState, 0);

    textarea.addEventListener('input', () => {
      node.expression = textarea.value;
      updateState();
      onChange();
    });

    toVisualBtn.addEventListener('click', () => {
      const converted = tryExpressionToVisualCondition(node.expression);
      if (!converted) return;
      const idx = parentGroup.children.findIndex((c) => c.id === node.id);
      if (idx >= 0) {
        parentGroup.children[idx] = converted;
        onChange();
        this.render();
      }
    });

    delBtn.addEventListener('click', () => {
      const idx = parentGroup.children.findIndex((c) => c.id === node.id);
      if (idx >= 0) {
        parentGroup.children.splice(idx, 1);
        onChange();
        this.render();
      }
    });
  }
}

export function countLeafConditions(node: FilterNode): number {
  if (node.type !== 'group') return 1;
  return node.children.reduce((acc, child) => acc + countLeafConditions(child), 0);
}
