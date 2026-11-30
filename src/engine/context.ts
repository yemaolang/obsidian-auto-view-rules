import type { App, CachedMetadata, TFile } from 'obsidian';

export interface NoteFileMeta {
  name: string;
  basename: string;
  path: string;
  folder: string;
  ext: string;
  size: number;
  ctime: number;
  mtime: number;
  tags: string[];
  links: string[];
  embeds: string[];
}

export interface NoteContext {
  file: NoteFileMeta;
  properties: Record<string, unknown>;
}

export function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').toLowerCase();
}

export function normalizeFolder(raw: string): string {
  const cleaned = raw.trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
  return cleaned === '.' ? '' : cleaned;
}

export function noteHasTag(tags: string[], queryTag: string): boolean {
  const target = normalizeTag(queryTag);
  if (!target) return false;
  return tags.some((tag) => {
    const norm = normalizeTag(tag);
    return norm === target || norm.startsWith(`${target}/`);
  });
}

export function noteInFolder(fileFolder: string, targetFolder: string): boolean {
  const actual = normalizeFolder(fileFolder);
  const expected = normalizeFolder(targetFolder);
  if (expected === '') {
    return true;
  }
  return actual === expected || actual.startsWith(`${expected}/`);
}

export function noteHasLink(links: string[], targetLink: string): boolean {
  const cleaned = targetLink.trim().replace(/^\[\[/, '').replace(/\]\]$/, '').split('|')[0].split('#')[0].trim().toLowerCase();
  if (!cleaned) return false;
  const withoutMd = cleaned.endsWith('.md') ? cleaned.slice(0, -3) : cleaned;
  return links.some((link) => {
    const l = link.trim().toLowerCase();
    const lNoMd = l.endsWith('.md') ? l.slice(0, -3) : l;
    const lBase = lNoMd.includes('/') ? lNoMd.slice(lNoMd.lastIndexOf('/') + 1) : lNoMd;
    return l === cleaned || lNoMd === withoutMd || lBase === withoutMd;
  });
}

export function extractTagsFromMetadata(cache?: CachedMetadata | null): string[] {
  const set = new Set<string>();
  if (!cache) return [];

  if (Array.isArray(cache.tags)) {
    for (const t of cache.tags) {
      if (t?.tag) {
        const norm = normalizeTag(t.tag);
        if (norm) set.add(norm);
      }
    }
  }

  const fmTags = cache.frontmatter?.tags ?? cache.frontmatter?.tag;
  if (typeof fmTags === 'string') {
    for (const part of fmTags.split(/[,\s]+/)) {
      const norm = normalizeTag(part);
      if (norm) set.add(norm);
    }
  } else if (Array.isArray(fmTags)) {
    for (const item of fmTags) {
      if (typeof item === 'string') {
        const norm = normalizeTag(item);
        if (norm) set.add(norm);
      }
    }
  }

  return Array.from(set);
}

export function extractPropertiesFromMetadata(cache?: CachedMetadata | null): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  const fm = cache?.frontmatter;
  if (!fm) return props;
  for (const [key, value] of Object.entries(fm)) {
    if (key === 'position') continue;
    props[key] = value;
  }
  return props;
}

export function buildNoteContext(app: App, file: TFile): NoteContext {
  const cache = app.metadataCache.getFileCache(file);
  const folder = file.parent ? normalizeFolder(file.parent.path) : '';
  const tags = extractTagsFromMetadata(cache);
  const links = (cache?.links ?? []).map((l) => l.link).filter(Boolean);
  const embeds = (cache?.embeds ?? []).map((e) => e.link).filter(Boolean);
  const properties = extractPropertiesFromMetadata(cache);

  return {
    file: {
      name: file.name,
      basename: file.basename,
      path: file.path,
      folder,
      ext: file.extension,
      size: file.stat?.size ?? 0,
      ctime: file.stat?.ctime ?? 0,
      mtime: file.stat?.mtime ?? 0,
      tags,
      links,
      embeds,
    },
    properties,
  };
}

export function resolveFieldValue(ctx: NoteContext, field: string): unknown {
  const trimmed = field.trim();
  if (trimmed.startsWith('file.')) {
    const sub = trimmed.slice(5);
    switch (sub) {
      case 'name':
        return ctx.file.name;
      case 'basename':
        return ctx.file.basename;
      case 'path':
        return ctx.file.path;
      case 'folder':
        return ctx.file.folder;
      case 'ext':
        return ctx.file.ext;
      case 'size':
        return ctx.file.size;
      case 'ctime':
        return new Date(ctx.file.ctime);
      case 'mtime':
        return new Date(ctx.file.mtime);
      case 'tags':
        return ctx.file.tags;
      case 'links':
        return ctx.file.links;
      case 'embeds':
        return ctx.file.embeds;
      case 'properties':
        return ctx.properties;
      default:
        return undefined;
    }
  }

  const propName = trimmed.startsWith('note.') ? trimmed.slice(5) : trimmed;
  if (propName in ctx.properties) {
    return ctx.properties[propName];
  }
  const lower = propName.toLowerCase();
  for (const [k, v] of Object.entries(ctx.properties)) {
    if (k.toLowerCase() === lower) {
      return v;
    }
  }
  return undefined;
}
