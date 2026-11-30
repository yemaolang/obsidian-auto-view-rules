# Auto View Rules (Obsidian Plugin)

Automatically set Obsidian Markdown note view modes (**Reading View**, **Live Preview**, or **Source Mode**) when opening notes that match visual **Obsidian Bases-style** filter rules — directly inside plugin settings, without creating `.base` files.

为符合条件的 Obsidian Markdown 笔记自动设置打开时的视图模式（**阅读视图 / 实时预览 / 源码模式**），采用与 Obsidian Bases 一致的可视化筛选器与高级表达式，无需创建 `.base` 文件即可在插件设置中统一管理规则。

## Features

- **Bases-Style Visual Filter Builder**:
  - Unified segmented filter rows (`[Property ↕ | Operator ↕ | Value </> ×]`) with searchable popovers (works cleanly in both main window and Pop-out Settings windows).
  - Curated Markdown-relevant built-in fields (`file.folder`, `file.tags`, `file.basename`, `file.path`, `file.mtime`) + dynamic Frontmatter properties with Obsidian type icons, strict per-type operators, and vault value autocomplete.
  - Multi-value chip selection for `contains any of` and `contains all of`.
  - Recursive nested condition groups (`All` / `Any` / `None`).
  - Per-condition **Advanced Expression Mode (`</>`)** supporting Bases-compatible filter syntax with real-time syntax validation and zero `eval` (safe on both Desktop & Mobile).
- **Respects Manual View Toggles & Native Defaults**:
  - Rules apply when opening or navigating a tab to a note. Manually toggling the view mode while staying on that note in the same tab is preserved.
  - When navigating away from a rule-managed note to an unmatched note (or when a rule is disabled/edited), the tab cleanly restores Obsidian's own default view mode (`Settings → Editor`).
- **Priority Ordering**:
  - Top-to-bottom priority with drag-and-drop reordering and up/down controls; first matching enabled rule wins.
- **Import & Export**:
  - Export and import rules as **JSON** or human-readable **Bases-style YAML**.

## Installation

### From GitHub Releases (Manual)
1. Download `main.js`, `manifest.json`, and `styles.css` from the latest [GitHub Release](https://github.com/yemaolang/obsidian-auto-view-rules/releases).
2. Place all three files into `<your-vault>/.obsidian/plugins/auto-view-rules/`.
3. Reload Obsidian and enable **Auto View Rules** in **Settings → Community plugins**.

### Via BRAT
1. Install the **BRAT** community plugin in Obsidian.
2. Open BRAT settings → **Add Beta plugin** and enter:
   `https://github.com/yemaolang/obsidian-auto-view-rules`

## Development & Build

```bash
npm install
npm test
npm run build
```

Production build outputs a clean, standalone plugin folder at `release/auto-view-rules/` containing only `main.js`, `manifest.json`, and `styles.css`.

## License

[MIT](./LICENSE) © 2026 yemaolang
