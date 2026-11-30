import { describe, expect, it } from 'vitest';
import { NoteContext } from '../src/engine/context';
import { evaluateExpression, validateExpression } from '../src/engine/expression';

const sampleCtx: NoteContext = {
  file: {
    name: '2026-11-28.md',
    basename: '2026-11-28',
    path: 'Daily/2026/2026-11-28.md',
    folder: 'Daily/2026',
    ext: 'md',
    size: 1024,
    ctime: new Date('2026-11-20T08:00:00Z').getTime(),
    mtime: new Date('2026-11-28T10:00:00Z').getTime(),
    tags: ['book/fiction', 'review', 'archive'],
    links: ['MOC/Books.md', 'Author Note'],
    embeds: [],
  },
  properties: {
    status: 'done',
    priority: 4,
    published: true,
    'due-date': '2026-11-25',
    状态: '已读',
    aliases: ['Nov Note', 'Reading Log'],
  },
};

const fixedNow = new Date('2026-11-30T12:00:00Z');

describe('Bases-style expression engine', () => {
  it('evaluates file methods (hasTag, inFolder, hasLink)', () => {
    expect(evaluateExpression('file.hasTag("book")', sampleCtx, fixedNow)).toBe(true);
    expect(evaluateExpression('file.hasTag("#BOOK/fiction")', sampleCtx, fixedNow)).toBe(true);
    expect(evaluateExpression('file.hasTag("essay")', sampleCtx, fixedNow)).toBe(false);

    expect(evaluateExpression('file.inFolder("Daily")', sampleCtx, fixedNow)).toBe(true);
    expect(evaluateExpression('file.inFolder("Daily/2026")', sampleCtx, fixedNow)).toBe(true);
    expect(evaluateExpression('file.inFolder("Projects")', sampleCtx, fixedNow)).toBe(false);

    expect(evaluateExpression('file.hasLink("Books")', sampleCtx, fixedNow)).toBe(true);
    expect(evaluateExpression('file.hasLink("Author Note")', sampleCtx, fixedNow)).toBe(true);
    expect(evaluateExpression('file.hasLink("Nonexistent")', sampleCtx, fixedNow)).toBe(false);
  });

  it('evaluates frontmatter properties, Chinese identifiers, and bracket access', () => {
    expect(evaluateExpression('status == "done" && priority >= 3', sampleCtx, fixedNow)).toBe(true);
    expect(evaluateExpression('note.status == "done" && published == true', sampleCtx, fixedNow)).toBe(true);
    expect(evaluateExpression('状态 == "已读"', sampleCtx, fixedNow)).toBe(true);
    expect(evaluateExpression('note["due-date"] == "2026-11-25"', sampleCtx, fixedNow)).toBe(true);
    expect(evaluateExpression('aliases.contains("Reading Log")', sampleCtx, fixedNow)).toBe(true);
  });

  it('evaluates regex literals and string methods', () => {
    expect(evaluateExpression('/^\\d{4}-\\d{2}-\\d{2}$/.matches(file.basename)', sampleCtx, fixedNow)).toBe(true);
    expect(evaluateExpression('file.name.endsWith(".md") && file.path.startsWith("Daily")', sampleCtx, fixedNow)).toBe(true);
    expect(evaluateExpression('!status.isEmpty()', sampleCtx, fixedNow)).toBe(true);
  });

  it('evaluates date and duration arithmetic', () => {
    expect(evaluateExpression('(now() - file.mtime).days <= 3', sampleCtx, fixedNow)).toBe(true);
    expect(evaluateExpression('(now() - file.ctime).days >= 9', sampleCtx, fixedNow)).toBe(true);
    expect(evaluateExpression('date(note["due-date"]) < today()', sampleCtx, fixedNow)).toBe(true);
  });

  it('respects operator precedence and parentheses', () => {
    expect(evaluateExpression('false && false || true', sampleCtx, fixedNow)).toBe(true);
    expect(evaluateExpression('false && (false || true)', sampleCtx, fixedNow)).toBe(false);
    expect(evaluateExpression('!(status == "draft")', sampleCtx, fixedNow)).toBe(true);
  });

  it('validates syntax and catches errors safely', () => {
    expect(validateExpression('file.hasTag("book") && status == "done"').valid).toBe(true);
    expect(validateExpression('').valid).toBe(false);
    expect(validateExpression('status == "unclosed').valid).toBe(false);
    expect(validateExpression('file.hasTag("book"').valid).toBe(false);
    expect(evaluateExpression('status == "unclosed', sampleCtx, fixedNow)).toBe(false);
  });
});
