import { App, Modal, Notice } from 'obsidian';
import { Translations } from '../i18n';
import {
  exportRulesToJson,
  exportRulesToYaml,
  importRulesAuto,
} from '../io/serializer';
import { ViewRule } from '../types';

export interface ImportExportModalOptions {
  app: App;
  t: Translations;
  rules: ViewRule[];
  onImport: (imported: ViewRule[], mode: 'append' | 'replace') => void;
}

export class ImportExportModal extends Modal {
  private activeTab: 'export' | 'import' = 'export';
  private exportFormat: 'json' | 'yaml' = 'yaml';
  private importMode: 'append' | 'replace' = 'append';

  constructor(private readonly opts: ImportExportModalOptions) {
    super(opts.app);
  }

  onOpen(): void {
    this.render();
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private render(): void {
    const { contentEl } = this;
    const { t } = this.opts;
    contentEl.empty();
    contentEl.addClass('avr-io-modal');

    contentEl.createEl('h2', { text: t.modalTitle });

    // Tabs
    const tabsEl = contentEl.createDiv({ cls: 'avr-modal-tabs' });
    const exportTabBtn = tabsEl.createEl('button', {
      text: t.tabExport,
      cls: `avr-tab-btn ${this.activeTab === 'export' ? 'is-active' : ''}`,
      attr: { type: 'button' },
    });
    const importTabBtn = tabsEl.createEl('button', {
      text: t.tabImport,
      cls: `avr-tab-btn ${this.activeTab === 'import' ? 'is-active' : ''}`,
      attr: { type: 'button' },
    });

    exportTabBtn.addEventListener('click', () => {
      this.activeTab = 'export';
      this.render();
    });
    importTabBtn.addEventListener('click', () => {
      this.activeTab = 'import';
      this.render();
    });

    const bodyEl = contentEl.createDiv({ cls: 'avr-modal-body' });
    if (this.activeTab === 'export') {
      this.renderExportTab(bodyEl);
    } else {
      this.renderImportTab(bodyEl);
    }
  }

  private renderExportTab(container: HTMLElement): void {
    const { t, rules } = this.opts;

    const controlRow = container.createDiv({ cls: 'avr-modal-controls' });
    controlRow.createSpan({ text: t.formatLabel, cls: 'avr-modal-label' });
    const formatSelect = controlRow.createEl('select', { cls: 'dropdown' });
    formatSelect.createEl('option', { value: 'yaml', text: t.formatYaml }).selected =
      this.exportFormat === 'yaml';
    formatSelect.createEl('option', { value: 'json', text: t.formatJson }).selected =
      this.exportFormat === 'json';

    const textarea = container.createEl('textarea', {
      cls: 'avr-code-textarea',
      attr: { readonly: 'true', spellcheck: 'false' },
    });

    const updateExportContent = () => {
      textarea.value =
        this.exportFormat === 'json'
          ? exportRulesToJson(rules)
          : exportRulesToYaml(rules);
    };
    updateExportContent();

    formatSelect.addEventListener('change', () => {
      this.exportFormat = formatSelect.value as 'json' | 'yaml';
      updateExportContent();
    });

    const actionsRow = container.createDiv({ cls: 'avr-modal-actions' });

    const copyBtn = actionsRow.createEl('button', {
      text: t.copyClipboard,
      cls: 'mod-cta',
      attr: { type: 'button' },
    });
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(textarea.value);
        new Notice(t.copiedNotice);
      } catch {
        textarea.select();
        document.execCommand('copy');
        new Notice(t.copiedNotice);
      }
    });

    const downloadBtn = actionsRow.createEl('button', {
      text: t.downloadFile,
      attr: { type: 'button' },
    });
    downloadBtn.addEventListener('click', () => {
      const ext = this.exportFormat === 'json' ? 'json' : 'yaml';
      const mime = this.exportFormat === 'json' ? 'application/json' : 'text/yaml';
      const blob = new Blob([textarea.value], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `auto-view-rules.${ext}`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  private renderImportTab(container: HTMLElement): void {
    const { t, onImport } = this.opts;

    const controlRow = container.createDiv({ cls: 'avr-modal-controls' });
    controlRow.createSpan({ text: t.importModeLabel, cls: 'avr-modal-label' });
    const modeSelect = controlRow.createEl('select', { cls: 'dropdown' });
    modeSelect.createEl('option', { value: 'append', text: t.importModeAppend }).selected =
      this.importMode === 'append';
    modeSelect.createEl('option', { value: 'replace', text: t.importModeReplace }).selected =
      this.importMode === 'replace';
    modeSelect.addEventListener('change', () => {
      this.importMode = modeSelect.value as 'append' | 'replace';
    });

    const textarea = container.createEl('textarea', {
      cls: 'avr-code-textarea',
      attr: { placeholder: t.importPlaceholder, spellcheck: 'false' },
    });

    const errorEl = container.createDiv({ cls: 'avr-import-error' });

    const fileInput = container.createEl('input', {
      type: 'file',
      cls: 'avr-hidden',
      attr: { accept: '.json,.yaml,.yml,.txt' },
    });
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      textarea.value = await file.text();
      errorEl.setText('');
    });

    const actionsRow = container.createDiv({ cls: 'avr-modal-actions' });

    const loadFileBtn = actionsRow.createEl('button', {
      text: t.loadFromFile,
      attr: { type: 'button' },
    });
    loadFileBtn.addEventListener('click', () => fileInput.click());

    const importBtn = actionsRow.createEl('button', {
      text: t.importButton,
      cls: 'mod-cta',
      attr: { type: 'button' },
    });
    importBtn.addEventListener('click', () => {
      try {
        const imported = importRulesAuto(textarea.value);
        onImport(imported, this.importMode);
        new Notice(t.importSuccessNotice(imported.length));
        this.close();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errorEl.setText(`${t.importErrorPrefix}${msg}`);
      }
    });
  }
}
