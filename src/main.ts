import { App, MarkdownView, Plugin, TFile, WorkspaceLeaf } from 'obsidian';
import { DEFAULT_SETTINGS, PluginSettings, TargetViewMode } from './types';
import { buildNoteContext } from './engine/context';
import { ViewRuleController } from './controller/view-controller';
import { AutoViewRulesSettingTab } from './ui/settings-tab';

const SETTLE_DELAY_MS = 50;

/**
 * Reads Obsidian's own built-in "Default view for new tabs" & "Default editing mode"
 * from vault configuration so we never conflict with Obsidian's native settings.
 */
function getObsidianDefaultViewMode(app: App): TargetViewMode {
  const vaultWithConfig = app.vault as unknown as {
    getConfig?: (key: string) => unknown;
  };
  const defaultView = vaultWithConfig.getConfig?.('defaultViewMode');
  if (defaultView === 'preview') {
    return 'reading';
  }
  const livePreview = vaultWithConfig.getConfig?.('livePreview');
  if (livePreview === false) {
    return 'source';
  }
  return 'live-preview';
}

export default class AutoViewRulesPlugin extends Plugin {
  settings: PluginSettings = { ...DEFAULT_SETTINGS, rules: [] };
  private readonly controller = new ViewRuleController();
  private layoutReady = false;
  private sweepTimer: number | null = null;
  private readonly leafTimers = new Map<WorkspaceLeaf, number>();
  private readonly fileTimers = new Set<number>();

  async onload(): Promise<void> {
    await this.loadSettings();

    this.addSettingTab(new AutoViewRulesSettingTab(this.app, this));

    this.app.workspace.onLayoutReady(() => {
      this.layoutReady = true;
      this.scheduleMarkdownLeavesSweep();
    });

    this.registerEvent(
      this.app.workspace.on('file-open', (file: TFile | null) => {
        if (!this.layoutReady) return;
        if (!file) {
          const recent = this.app.workspace.getMostRecentLeaf();
          if (recent) this.controller.clearLeaf(recent);
          return;
        }
        this.scheduleFileEvaluation(file);
      })
    );

    this.registerEvent(
      this.app.workspace.on('active-leaf-change', (leaf: WorkspaceLeaf | null) => {
        if (!this.layoutReady || !leaf) return;
        this.scheduleLeafEvaluation(leaf);
      })
    );

    this.registerEvent(
      this.app.workspace.on('layout-change', () => {
        if (!this.layoutReady) return;
        this.scheduleMarkdownLeavesSweep();
      })
    );
  }

  onunload(): void {
    if (this.sweepTimer !== null) {
      window.clearTimeout(this.sweepTimer);
      this.sweepTimer = null;
    }
    for (const timer of this.leafTimers.values()) {
      window.clearTimeout(timer);
    }
    this.leafTimers.clear();
    for (const timer of this.fileTimers) {
      window.clearTimeout(timer);
    }
    this.fileTimers.clear();
    this.controller.reset();
  }

  private scheduleFileEvaluation(file: TFile): void {
    const filePath = file.path;
    const timer = window.setTimeout(() => {
      this.fileTimers.delete(timer);
      const mdLeaves = this.app.workspace.getLeavesOfType('markdown');
      for (const leaf of mdLeaves) {
        if (leaf.view instanceof MarkdownView && leaf.view.file?.path === filePath) {
          void this.processLeaf(leaf);
        }
      }
    }, SETTLE_DELAY_MS);
    this.fileTimers.add(timer);
  }

  private scheduleLeafEvaluation(leaf: WorkspaceLeaf): void {
    const prev = this.leafTimers.get(leaf);
    if (prev !== undefined) {
      window.clearTimeout(prev);
    }
    const timer = window.setTimeout(() => {
      this.leafTimers.delete(leaf);
      void this.processLeaf(leaf);
    }, SETTLE_DELAY_MS);
    this.leafTimers.set(leaf, timer);
  }

  private scheduleMarkdownLeavesSweep(): void {
    if (this.sweepTimer !== null) {
      window.clearTimeout(this.sweepTimer);
    }
    this.sweepTimer = window.setTimeout(() => {
      this.sweepTimer = null;
      const mdLeaves = this.app.workspace.getLeavesOfType('markdown');
      for (const leaf of mdLeaves) {
        if (leaf.view instanceof MarkdownView && leaf.view.file) {
          void this.processLeaf(leaf);
        }
      }
    }, SETTLE_DELAY_MS);
  }

  private async processLeaf(leaf: WorkspaceLeaf): Promise<void> {
    const view = leaf.view;
    if (!(view instanceof MarkdownView)) {
      this.controller.clearLeaf(leaf);
      return;
    }

    const file = view.file;
    if (!file) {
      this.controller.clearLeaf(leaf);
      return;
    }

    const ctx = buildNoteContext(this.app, file);
    const defaultViewMode = getObsidianDefaultViewMode(this.app);
    await this.controller.handleLeafFile(leaf, ctx, this.settings.rules, defaultViewMode);
  }

  async loadSettings(): Promise<void> {
    const data = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
    if (!Array.isArray(this.settings.rules)) {
      this.settings.rules = [];
    }
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.controller.resetForRulesChange();
    if (this.layoutReady) {
      this.scheduleMarkdownLeavesSweep();
    }
  }
}
