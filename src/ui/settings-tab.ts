import { App, PluginSettingTab, setIcon } from 'obsidian';
import type AutoViewRulesPlugin from '../main';
import { getTranslations, Translations } from '../i18n';
import {
  createDefaultRule,
  createId,
  FilterGroupNode,
  FilterNode,
  TargetViewMode,
  ViewRule,
} from '../types';
import {
  collectVaultSuggestions,
  countLeafConditions,
  FilterBuilderRenderer,
  VaultSuggestions,
} from './filter-builder';
import { closeActivePopover } from './searchable-popover';
import { ImportExportModal } from './import-export-modal';

function cloneFilterNode(node: FilterNode): FilterNode {
  if (node.type === 'group') {
    return {
      ...node,
      id: createId('grp'),
      children: node.children.map(cloneFilterNode),
    };
  }
  if (node.type === 'condition') {
    return {
      ...node,
      id: createId('cond'),
      values: node.values ? [...node.values] : undefined,
    };
  }
  return { ...node, id: createId('expr') };
}

export class AutoViewRulesSettingTab extends PluginSettingTab {
  private readonly expandedRuleIds = new Set<string>();
  private draggingIndex: number | null = null;
  private suggestions: VaultSuggestions = {
    frontmatterProperties: [],
    propertyTypes: {},
    propertyValues: {},
    folders: [],
    tags: [],
    basenames: [],
    paths: [],
  };

  constructor(app: App, private readonly plugin: AutoViewRulesPlugin) {
    super(app, plugin);
  }

  hide(): void {
    closeActivePopover();
  }

  display(): void {
    closeActivePopover();
    const t = getTranslations();
    this.suggestions = collectVaultSuggestions(this.app);

    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass('avr-settings-root');

    // Header
    const headerEl = containerEl.createDiv({ cls: 'avr-settings-header' });
    const titleWrap = headerEl.createDiv({ cls: 'avr-settings-title-wrap' });
    titleWrap.createEl('h2', { text: t.settingsTitle });
    titleWrap.createEl('p', { text: t.settingsSubtitle, cls: 'avr-settings-subtitle' });

    const toolbarEl = headerEl.createDiv({ cls: 'avr-settings-toolbar' });

    const ioBtn = toolbarEl.createEl('button', {
      text: t.importExport,
      attr: { type: 'button' },
    });
    ioBtn.addEventListener('click', () => {
      new ImportExportModal({
        app: this.app,
        t,
        rules: this.plugin.settings.rules,
        onImport: async (imported, mode) => {
          if (mode === 'replace') {
            this.plugin.settings.rules = imported;
            this.expandedRuleIds.clear();
          } else {
            this.plugin.settings.rules.push(...imported);
          }
          await this.plugin.saveSettings();
          this.display();
        },
      }).open();
    });

    const addRuleBtn = toolbarEl.createEl('button', {
      text: `+ ${t.addRule}`,
      cls: 'mod-cta',
      attr: { type: 'button' },
    });
    addRuleBtn.addEventListener('click', async () => {
      const rule = createDefaultRule(`${t.newRuleName} ${this.plugin.settings.rules.length + 1}`);
      this.plugin.settings.rules.push(rule);
      this.expandedRuleIds.add(rule.id);
      await this.plugin.saveSettings();
      this.display();
    });

    // Rules list
    const listEl = containerEl.createDiv({ cls: 'avr-rules-list' });
    if (this.plugin.settings.rules.length === 0) {
      listEl.createDiv({ cls: 'avr-empty-state', text: t.noRulesHint });
      return;
    }

    this.plugin.settings.rules.forEach((rule, index) => {
      this.renderRuleCard(listEl, rule, index, t);
    });
  }

  private renderRuleCard(
    container: HTMLElement,
    rule: ViewRule,
    index: number,
    t: Translations
  ): void {
    const isExpanded = this.expandedRuleIds.has(rule.id);
    const cardEl = container.createDiv({
      cls: `avr-rule-card ${rule.enabled ? '' : 'is-disabled'} ${isExpanded ? 'is-expanded' : ''}`,
    });

    const headerEl = cardEl.createDiv({ cls: 'avr-rule-card-header' });

    // Drag handle (enables dragging the card to reorder)
    const dragHandleEl = headerEl.createDiv({
      cls: 'avr-drag-handle',
      attr: { title: t.dragToReorder },
    });
    setIcon(dragHandleEl, 'grip-vertical');

    dragHandleEl.addEventListener('mousedown', () => {
      cardEl.setAttr('draggable', 'true');
    });
    dragHandleEl.addEventListener('mouseup', () => {
      cardEl.removeAttribute('draggable');
    });

    cardEl.addEventListener('dragstart', (e) => {
      this.draggingIndex = index;
      cardEl.addClass('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(index));
      }
    });

    cardEl.addEventListener('dragend', () => {
      this.draggingIndex = null;
      cardEl.removeClass('is-dragging');
      cardEl.removeAttribute('draggable');
      container.querySelectorAll('.avr-rule-card').forEach((el) => {
        el.removeClass('avr-drop-before', 'avr-drop-after');
      });
    });

    cardEl.addEventListener('dragover', (e) => {
      if (this.draggingIndex === null || this.draggingIndex === index) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'move';
      }
      const rect = cardEl.getBoundingClientRect();
      const isAfter = e.clientY > rect.top + rect.height / 2;
      cardEl.toggleClass('avr-drop-before', !isAfter);
      cardEl.toggleClass('avr-drop-after', isAfter);
    });

    cardEl.addEventListener('dragleave', (e) => {
      const related = e.relatedTarget as Node | null;
      if (!related || !cardEl.contains(related)) {
        cardEl.removeClass('avr-drop-before', 'avr-drop-after');
      }
    });

    cardEl.addEventListener('drop', async (e) => {
      e.preventDefault();
      const fromIndex = this.draggingIndex;
      const isAfter = cardEl.hasClass('avr-drop-after');
      cardEl.removeClass('avr-drop-before', 'avr-drop-after');
      if (fromIndex === null || fromIndex === index) return;

      const rules = this.plugin.settings.rules;
      const [moved] = rules.splice(fromIndex, 1);
      let targetIndex = isAfter ? index + 1 : index;
      if (fromIndex < targetIndex) {
        targetIndex -= 1;
      }
      rules.splice(targetIndex, 0, moved);
      this.draggingIndex = null;
      await this.plugin.saveSettings();
      this.display();
    });

    // Reorder buttons
    const orderEl = headerEl.createDiv({ cls: 'avr-rule-order' });
    const upBtn = orderEl.createEl('button', {
      cls: 'clickable-icon avr-icon-btn',
      attr: {
        'aria-label': t.moveUp,
        title: t.moveUp,
        type: 'button',
        ...(index === 0 ? { disabled: 'true' } : {}),
      },
    });
    setIcon(upBtn, 'chevron-up');
    upBtn.addEventListener('click', async () => {
      if (index <= 0) return;
      const rules = this.plugin.settings.rules;
      [rules[index - 1], rules[index]] = [rules[index], rules[index - 1]];
      await this.plugin.saveSettings();
      this.display();
    });

    const downBtn = orderEl.createEl('button', {
      cls: 'clickable-icon avr-icon-btn',
      attr: {
        'aria-label': t.moveDown,
        title: t.moveDown,
        type: 'button',
        ...(index === this.plugin.settings.rules.length - 1 ? { disabled: 'true' } : {}),
      },
    });
    setIcon(downBtn, 'chevron-down');
    downBtn.addEventListener('click', async () => {
      const rules = this.plugin.settings.rules;
      if (index >= rules.length - 1) return;
      [rules[index], rules[index + 1]] = [rules[index + 1], rules[index]];
      await this.plugin.saveSettings();
      this.display();
    });

    // Main info clickable to expand/collapse
    const infoEl = headerEl.createDiv({ cls: 'avr-rule-info' });
    const topLine = infoEl.createDiv({ cls: 'avr-rule-top-line' });
    topLine.createSpan({ cls: 'avr-rule-priority-num', text: `#${index + 1}` });
    const nameSpan = topLine.createSpan({ cls: 'avr-rule-name', text: rule.name });
    const modeBadge = topLine.createSpan({
      cls: `avr-mode-badge avr-mode-${rule.targetMode}`,
      text: t.viewModes[rule.targetMode],
    });
    const count = countLeafConditions(rule.filter);
    const countPill = topLine.createSpan({
      cls: 'avr-count-pill',
      text: String(count),
      attr: { title: count === 0 ? t.conditionsSummaryEmpty : t.conditionsSummaryCount(count) },
    });

    infoEl.addEventListener('click', () => {
      if (this.expandedRuleIds.has(rule.id)) {
        this.expandedRuleIds.delete(rule.id);
      } else {
        this.expandedRuleIds.add(rule.id);
      }
      this.display();
    });

    // Right controls
    const actionsEl = headerEl.createDiv({ cls: 'avr-rule-actions' });

    const toggleWrap = actionsEl.createEl('label', {
      cls: 'checkbox-container avr-toggle',
      attr: { title: rule.enabled ? t.enabled : t.disabled },
    });
    toggleWrap.toggleClass('is-enabled', rule.enabled);
    const toggleInput = toggleWrap.createEl('input', { type: 'checkbox' });
    toggleInput.checked = rule.enabled;
    toggleInput.addEventListener('change', async () => {
      rule.enabled = toggleInput.checked;
      toggleWrap.toggleClass('is-enabled', rule.enabled);
      cardEl.toggleClass('is-disabled', !rule.enabled);
      await this.plugin.saveSettings();
    });

    const expandBtn = actionsEl.createEl('button', {
      cls: 'clickable-icon avr-icon-btn',
      attr: {
        'aria-label': isExpanded ? t.collapse : t.edit,
        title: isExpanded ? t.collapse : t.edit,
        type: 'button',
      },
    });
    setIcon(expandBtn, isExpanded ? 'chevron-up' : 'chevron-down');
    expandBtn.addEventListener('click', () => {
      if (this.expandedRuleIds.has(rule.id)) {
        this.expandedRuleIds.delete(rule.id);
      } else {
        this.expandedRuleIds.add(rule.id);
      }
      this.display();
    });

    const dupBtn = actionsEl.createEl('button', {
      cls: 'clickable-icon avr-icon-btn',
      attr: { 'aria-label': t.duplicate, title: t.duplicate, type: 'button' },
    });
    setIcon(dupBtn, 'copy');
    dupBtn.addEventListener('click', async () => {
      const cloned: ViewRule = {
        ...rule,
        id: createId('rule'),
        name: `${rule.name}${t.copySuffix}`,
        filter: cloneFilterNode(rule.filter) as FilterGroupNode,
      };
      this.plugin.settings.rules.splice(index + 1, 0, cloned);
      this.expandedRuleIds.add(cloned.id);
      await this.plugin.saveSettings();
      this.display();
    });

    const delBtn = actionsEl.createEl('button', {
      cls: 'clickable-icon avr-icon-btn avr-danger-btn',
      attr: { 'aria-label': t.delete, title: t.delete, type: 'button' },
    });
    setIcon(delBtn, 'trash-2');
    delBtn.addEventListener('click', async () => {
      this.plugin.settings.rules.splice(index, 1);
      this.expandedRuleIds.delete(rule.id);
      await this.plugin.saveSettings();
      this.display();
    });

    // Expanded body
    if (isExpanded) {
      const bodyEl = cardEl.createDiv({ cls: 'avr-rule-card-body' });

      const metaRow = bodyEl.createDiv({ cls: 'avr-rule-meta-row' });

      const nameInput = metaRow.createEl('input', {
        type: 'text',
        cls: 'avr-rule-name-input',
        value: rule.name,
        attr: { placeholder: t.ruleNamePlaceholder },
      });
      nameInput.addEventListener('input', async () => {
        rule.name = nameInput.value;
        nameSpan.setText(rule.name || t.ruleNamePlaceholder);
        await this.plugin.saveSettings();
      });

      const modeWrap = metaRow.createDiv({ cls: 'avr-rule-mode-wrap' });
      modeWrap.createSpan({ text: t.targetViewLabel, cls: 'avr-inline-label' });
      const modeSelect = modeWrap.createEl('select', { cls: 'dropdown' });
      (['reading', 'live-preview', 'source'] as TargetViewMode[]).forEach((m) => {
        const opt = modeSelect.createEl('option', { value: m, text: t.viewModes[m] });
        if (rule.targetMode === m) opt.selected = true;
      });
      modeSelect.addEventListener('change', async () => {
        rule.targetMode = modeSelect.value as TargetViewMode;
        modeBadge.setText(t.viewModes[rule.targetMode]);
        modeBadge.className = `avr-mode-badge avr-mode-${rule.targetMode}`;
        await this.plugin.saveSettings();
      });

      const filterContainer = bodyEl.createDiv({ cls: 'avr-rule-filter-container' });
      const builder = new FilterBuilderRenderer({
        containerEl: filterContainer,
        rootGroup: rule.filter,
        t,
        suggestions: this.suggestions,
        onChange: () => {
          const newCount = countLeafConditions(rule.filter);
          countPill.setText(String(newCount));
          void this.plugin.saveSettings();
        },
      });
      builder.render();
    }
  }
}
