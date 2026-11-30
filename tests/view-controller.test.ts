import { describe, expect, it, vi } from 'vitest';
import type { ViewState } from 'obsidian';
import { MarkdownLeafLike, ViewRuleController } from '../src/controller/view-controller';
import { NoteContext } from '../src/engine/context';
import { ViewRule } from '../src/types';

function makeContext(path: string, folder: string): NoteContext {
  return {
    file: {
      name: path.split('/').pop() ?? path,
      basename: (path.split('/').pop() ?? path).replace(/\.md$/, ''),
      path,
      folder,
      ext: 'md',
      size: 100,
      ctime: 0,
      mtime: 0,
      tags: [],
      links: [],
      embeds: [],
    },
    properties: {},
  };
}

function makeMockLeaf(initialState: ViewState) {
  let state = initialState;
  const setViewState = vi.fn(async (next: ViewState) => {
    state = next;
  });
  const leaf: MarkdownLeafLike = {
    getViewState: () => state,
    setViewState,
  };
  return { leaf, setViewState, getState: () => state };
}

const rules: ViewRule[] = [
  {
    id: 'r1',
    name: 'Archive Reading',
    enabled: true,
    targetMode: 'reading',
    filter: {
      id: 'g1',
      type: 'group',
      logic: 'and',
      children: [{ id: 'c1', type: 'condition', field: 'file.folder', operator: 'in-folder', value: 'Archive' }],
    },
  },
  {
    id: 'r2',
    name: 'Code Source',
    enabled: true,
    targetMode: 'source',
    filter: {
      id: 'g2',
      type: 'group',
      logic: 'and',
      children: [{ id: 'c2', type: 'condition', field: 'file.folder', operator: 'in-folder', value: 'Code' }],
    },
  },
];

describe('ViewRuleController', () => {
  it('switches view mode when opening a matching note and respects manual toggles on the same file', async () => {
    const controller = new ViewRuleController();
    const { leaf, setViewState, getState } = makeMockLeaf({
      type: 'markdown',
      state: { file: 'Archive/a.md', mode: 'source', source: false },
    });

    const ctxA = makeContext('Archive/a.md', 'Archive');
    const res1 = await controller.handleLeafFile(leaf, ctxA, rules);
    expect(res1.switched).toBe(true);
    expect(setViewState).toHaveBeenCalledTimes(1);
    expect((getState().state as Record<string, unknown>).mode).toBe('preview');

    // User manually toggles back to live-preview; active-leaf-change fires again on same file
    await leaf.setViewState({ type: 'markdown', state: { file: 'Archive/a.md', mode: 'source', source: false } });
    setViewState.mockClear();

    const res2 = await controller.handleLeafFile(leaf, ctxA, rules);
    expect(res2.skipped).toBe(true);
    expect(setViewState).not.toHaveBeenCalled();

    // Navigating the same leaf to a different file re-evaluates rules
    const ctxB = makeContext('Code/script.md', 'Code');
    const res3 = await controller.handleLeafFile(leaf, ctxB, rules);
    expect(res3.switched).toBe(true);
    expect((getState().state as Record<string, unknown>).mode).toBe('source');
    expect((getState().state as Record<string, unknown>).source).toBe(true);
  });

  it('does not call setViewState if leaf is already in target mode', async () => {
    const controller = new ViewRuleController();
    const { leaf, setViewState } = makeMockLeaf({
      type: 'markdown',
      state: { file: 'Archive/already.md', mode: 'preview' },
    });

    const res = await controller.handleLeafFile(leaf, makeContext('Archive/already.md', 'Archive'), rules);
    expect(res.matchedRule?.id).toBe('r1');
    expect(res.switched).toBe(false);
    expect(setViewState).not.toHaveBeenCalled();
  });

  it('leaves unmatched notes untouched', async () => {
    const controller = new ViewRuleController();
    const { leaf, setViewState } = makeMockLeaf({
      type: 'markdown',
      state: { file: 'Inbox/note.md', mode: 'source', source: false },
    });

    const res = await controller.handleLeafFile(leaf, makeContext('Inbox/note.md', 'Inbox'), rules);
    expect(res.matchedRule).toBeNull();
    expect(res.switched).toBe(false);
    expect(setViewState).not.toHaveBeenCalled();
  });

  it('re-evaluates rules on the same leaf after reset() (e.g. when settings change)', async () => {
    const controller = new ViewRuleController();
    const { leaf, setViewState } = makeMockLeaf({
      type: 'markdown',
      state: { file: 'Archive/a.md', mode: 'source', source: false },
    });

    const ctxA = makeContext('Archive/a.md', 'Archive');
    await controller.handleLeafFile(leaf, ctxA, [], 'live-preview');
    expect(setViewState).not.toHaveBeenCalled();

    // User adds a rule and saves settings -> controller.resetForRulesChange()
    controller.resetForRulesChange();
    const res = await controller.handleLeafFile(leaf, ctxA, rules, 'live-preview');
    expect(res.switched).toBe(true);
    expect(setViewState).toHaveBeenCalledTimes(1);
  });

  it('restores Obsidian default view mode when navigating away from a matched note or disabling its rule', async () => {
    const controller = new ViewRuleController();
    const { leaf, getState } = makeMockLeaf({
      type: 'markdown',
      state: { file: 'Archive/a.md', mode: 'source', source: false },
    });

    // 1. Open matched note -> switched to Reading View
    const ctxMatched = makeContext('Archive/a.md', 'Archive');
    const r1 = await controller.handleLeafFile(leaf, ctxMatched, rules, 'live-preview');
    expect(r1.switched).toBe(true);
    expect((getState().state as Record<string, unknown>).mode).toBe('preview');

    // 2. Navigate same tab to an unmatched note -> reverts to Obsidian's default (live-preview)
    const ctxUnmatched = makeContext('Inbox/plain.md', 'Inbox');
    const r2 = await controller.handleLeafFile(leaf, ctxUnmatched, rules, 'live-preview');
    expect(r2.restoredDefault).toBe(true);
    expect((getState().state as Record<string, unknown>).mode).toBe('source');
    expect((getState().state as Record<string, unknown>).source).toBe(false);

    // 3. Re-open matched note -> Reading View again, then disable all rules -> reverts to Obsidian default
    await controller.handleLeafFile(leaf, ctxMatched, rules, 'live-preview');
    expect((getState().state as Record<string, unknown>).mode).toBe('preview');

    controller.resetForRulesChange();
    const r3 = await controller.handleLeafFile(leaf, ctxMatched, [], 'live-preview');
    expect(r3.restoredDefault).toBe(true);
    expect((getState().state as Record<string, unknown>).mode).toBe('source');
    expect((getState().state as Record<string, unknown>).source).toBe(false);
  });
});
