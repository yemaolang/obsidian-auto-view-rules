import type { ViewState } from 'obsidian';
import { findMatchingRule } from '../engine/evaluator';
import { NoteContext } from '../engine/context';
import { TargetViewMode, ViewRule } from '../types';

export interface MarkdownLeafLike {
  getViewState(): ViewState;
  setViewState(viewState: ViewState, eState?: Record<string, unknown>): Promise<void> | void;
}

interface LeafTrackingState {
  lastPath: string | null;
  managedByPlugin: boolean;
}

export function isAlreadyInTargetMode(viewState: ViewState, targetMode: TargetViewMode): boolean {
  const state = (viewState.state ?? {}) as Record<string, unknown>;
  const mode = state.mode;
  const source = Boolean(state.source);

  if (targetMode === 'reading') {
    return mode === 'preview';
  }
  if (targetMode === 'live-preview') {
    return mode === 'source' && !source;
  }
  return mode === 'source' && source;
}

export function buildTargetViewState(viewState: ViewState, targetMode: TargetViewMode): ViewState {
  const nextState: Record<string, unknown> = { ...(viewState.state ?? {}) };
  if (targetMode === 'reading') {
    nextState.mode = 'preview';
  } else if (targetMode === 'live-preview') {
    nextState.mode = 'source';
    nextState.source = false;
  } else {
    nextState.mode = 'source';
    nextState.source = true;
  }

  return {
    ...viewState,
    state: nextState,
  };
}

/**
 * Manages automatic view mode switching per WorkspaceLeaf while:
 * 1. Preserving manual view toggles on the currently opened file in that leaf.
 * 2. Restoring Obsidian's native default view mode when a plugin-managed leaf
 *    navigates to an unmatched note or when a previously matching rule is disabled/edited.
 */
export class ViewRuleController {
  private readonly leafStates = new Map<object, LeafTrackingState>();

  /**
   * Call when rules change in Settings: clears lastPath so open tabs re-evaluate,
   * while preserving managedByPlugin so tabs whose rule was disabled revert to Obsidian's default.
   */
  resetForRulesChange(): void {
    for (const state of this.leafStates.values()) {
      state.lastPath = null;
    }
  }

  /**
   * Completely clears all tracked leaf states (e.g. on plugin unload).
   */
  reset(): void {
    this.leafStates.clear();
  }

  /**
   * Call when a leaf is no longer showing a Markdown note (e.g. empty tab, canvas, etc.)
   * so that opening a note in that leaf later will re-evaluate rules.
   */
  clearLeaf(leaf: object | null | undefined): void {
    if (!leaf) return;
    this.leafStates.delete(leaf);
  }

  /**
   * Evaluate rules for a leaf displaying a Markdown note.
   * If a rule matches, switches to rule.targetMode and marks the leaf as plugin-managed.
   * If no rule matches and the leaf was previously managed by this plugin, restores
   * Obsidian's native default view mode (when provided).
   */
  async handleLeafFile(
    leaf: MarkdownLeafLike,
    ctx: NoteContext,
    rules: ViewRule[],
    defaultViewMode?: TargetViewMode,
    now = new Date()
  ): Promise<{
    matchedRule: ViewRule | null;
    switched: boolean;
    restoredDefault: boolean;
    skipped: boolean;
  }> {
    const filePath = ctx.file.path;
    const prev = this.leafStates.get(leaf);
    if (prev && prev.lastPath === filePath) {
      return { matchedRule: null, switched: false, restoredDefault: false, skipped: true };
    }

    const wasManagedByPlugin = prev?.managedByPlugin ?? false;
    const matchedRule = findMatchingRule(rules, ctx, now);

    // Record immediately so rapid duplicate events do not re-trigger on the same navigation.
    this.leafStates.set(leaf, {
      lastPath: filePath,
      managedByPlugin: Boolean(matchedRule),
    });

    const currentViewState = leaf.getViewState();
    if (currentViewState.type !== 'markdown') {
      return { matchedRule, switched: false, restoredDefault: false, skipped: false };
    }

    if (matchedRule) {
      if (isAlreadyInTargetMode(currentViewState, matchedRule.targetMode)) {
        return { matchedRule, switched: false, restoredDefault: false, skipped: false };
      }
      const nextViewState = buildTargetViewState(currentViewState, matchedRule.targetMode);
      await leaf.setViewState(nextViewState);
      return { matchedRule, switched: true, restoredDefault: false, skipped: false };
    }

    // No rule matched: if this leaf was previously set by a rule, restore Obsidian's default view mode
    if (wasManagedByPlugin && defaultViewMode) {
      if (!isAlreadyInTargetMode(currentViewState, defaultViewMode)) {
        const nextViewState = buildTargetViewState(currentViewState, defaultViewMode);
        await leaf.setViewState(nextViewState);
        return { matchedRule: null, switched: true, restoredDefault: true, skipped: false };
      }
    }

    return { matchedRule: null, switched: false, restoredDefault: false, skipped: false };
  }
}
