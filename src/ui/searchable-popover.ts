import { setIcon } from 'obsidian';

export interface PopoverItem {
  value: string;
  label: string;
  secondaryText?: string;
  icon?: string;
  dividerBefore?: boolean;
}

export interface SearchablePopoverOptions {
  anchorEl: HTMLElement;
  items: PopoverItem[];
  selectedValues: string[];
  placeholder: string;
  noMatchesText: string;
  multiSelect?: boolean;
  allowCustomValue?: boolean;
  customValueLabel?: (val: string) => string;
  minWidth?: number;
  onSelect: (value: string) => void;
  onClose?: () => void;
}

let activePopover: SearchablePopover | null = null;

export function closeActivePopover(): void {
  if (activePopover) {
    activePopover.close();
  }
}

export class SearchablePopover {
  private readonly doc: Document;
  private readonly win: Window;
  private readonly popoverEl: HTMLElement;
  private readonly searchInput: HTMLInputElement;
  private readonly listEl: HTMLElement;
  private readonly selectedSet: Set<string>;
  private filteredItems: PopoverItem[] = [];
  private activeIndex = 0;
  private closed = false;

  private readonly onDocPointerDown: (e: MouseEvent) => void;
  private readonly onDocKeyDown: (e: KeyboardEvent) => void;
  private readonly onDocScroll: (e: Event) => void;
  private readonly onWindowResize: () => void;

  constructor(private readonly opts: SearchablePopoverOptions) {
    closeActivePopover();
    activePopover = this;

    // Always mount inside the same document/window as anchorEl (supports pop-out windows)
    this.doc = opts.anchorEl.ownerDocument;
    this.win = this.doc.defaultView ?? window;

    this.selectedSet = new Set(opts.selectedValues);

    this.popoverEl = this.doc.body.createDiv({ cls: 'avr-popover' });
    if (opts.minWidth) {
      this.popoverEl.style.minWidth = `${opts.minWidth}px`;
    }

    // Search header
    const searchWrap = this.popoverEl.createDiv({ cls: 'avr-popover-search-wrap' });
    const iconSpan = searchWrap.createSpan({ cls: 'avr-popover-search-icon' });
    setIcon(iconSpan, 'search');

    this.searchInput = searchWrap.createEl('input', {
      type: 'text',
      cls: 'avr-popover-search-input',
      attr: { placeholder: opts.placeholder },
    });

    this.listEl = this.popoverEl.createDiv({ cls: 'avr-popover-list' });

    this.searchInput.addEventListener('input', () => {
      this.activeIndex = 0;
      this.renderList();
      this.position();
    });

    this.searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (this.filteredItems.length > 0) {
          this.activeIndex = (this.activeIndex + 1) % this.filteredItems.length;
          this.updateHighlight();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (this.filteredItems.length > 0) {
          this.activeIndex =
            (this.activeIndex - 1 + this.filteredItems.length) % this.filteredItems.length;
          this.updateHighlight();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const item = this.filteredItems[this.activeIndex];
        if (item) {
          this.handlePick(item.value);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.close();
      }
    });

    this.onDocPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !this.popoverEl.contains(target) &&
        !opts.anchorEl.contains(target)
      ) {
        this.close();
      }
    };

    this.onDocKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        this.close();
      }
    };

    this.onDocScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && this.popoverEl.contains(target)) {
        return;
      }
      this.close();
    };

    this.onWindowResize = () => {
      this.position();
    };

    this.renderList();
    this.position();

    this.win.setTimeout(() => {
      if (!this.closed) {
        this.doc.addEventListener('mousedown', this.onDocPointerDown, true);
        this.doc.addEventListener('keydown', this.onDocKeyDown, true);
        this.doc.addEventListener('scroll', this.onDocScroll, true);
        this.win.addEventListener('resize', this.onWindowResize);
        this.searchInput.focus();
      }
    }, 0);
  }

  private position(): void {
    const margin = 12;
    const gap = 4;
    const maxDesiredHeight = 320;
    const rect = this.opts.anchorEl.getBoundingClientRect();
    const popRect = this.popoverEl.getBoundingClientRect();
    const popWidth = Math.max(popRect.width || 240, this.opts.minWidth ?? 220);

    let left = rect.left;
    if (left + popWidth > this.win.innerWidth - margin) {
      left = Math.max(margin, this.win.innerWidth - popWidth - margin);
    }

    const spaceBelow = Math.max(0, this.win.innerHeight - rect.bottom - margin - gap);
    const spaceAbove = Math.max(0, rect.top - margin - gap);
    const placeAbove = spaceBelow < 200 && spaceAbove > spaceBelow;
    const availableHeight = Math.min(maxDesiredHeight, placeAbove ? spaceAbove : spaceBelow);
    const constrainedHeight = Math.max(120, Math.floor(availableHeight));

    this.popoverEl.style.left = `${Math.round(left)}px`;
    this.popoverEl.style.maxHeight = `${constrainedHeight}px`;

    if (placeAbove) {
      this.popoverEl.style.top = 'auto';
      this.popoverEl.style.bottom = `${Math.round(this.win.innerHeight - rect.top + gap)}px`;
    } else {
      this.popoverEl.style.bottom = 'auto';
      this.popoverEl.style.top = `${Math.round(rect.bottom + gap)}px`;
    }
  }

  private renderList(): void {
    const query = this.searchInput.value.trim().toLowerCase();
    const rawQuery = this.searchInput.value.trim();

    this.filteredItems = this.opts.items.filter((item) => {
      if (!query) return true;
      return (
        item.label.toLowerCase().includes(query) ||
        item.value.toLowerCase().includes(query) ||
        (item.secondaryText?.toLowerCase().includes(query) ?? false)
      );
    });

    if (
      this.opts.allowCustomValue &&
      rawQuery.length > 0 &&
      !this.filteredItems.some((it) => it.value.toLowerCase() === query)
    ) {
      this.filteredItems.push({
        value: rawQuery,
        label: this.opts.customValueLabel ? this.opts.customValueLabel(rawQuery) : rawQuery,
        icon: 'plus',
        dividerBefore: this.filteredItems.length > 0,
      });
    }

    this.listEl.empty();

    if (this.filteredItems.length === 0) {
      this.listEl.createDiv({
        cls: 'avr-popover-empty',
        text: this.opts.noMatchesText,
      });
      return;
    }

    if (this.activeIndex >= this.filteredItems.length) {
      this.activeIndex = 0;
    }

    this.filteredItems.forEach((item, idx) => {
      if (item.dividerBefore) {
        this.listEl.createDiv({ cls: 'avr-popover-divider' });
      }
      const isSelected = this.selectedSet.has(item.value);
      const row = this.listEl.createDiv({
        cls: `avr-popover-item ${idx === this.activeIndex ? 'is-active' : ''} ${isSelected ? 'is-selected' : ''}`,
      });

      const leftGroup = row.createDiv({ cls: 'avr-popover-item-left' });
      if (item.icon) {
        const iconEl = leftGroup.createSpan({ cls: 'avr-popover-item-icon' });
        setIcon(iconEl, item.icon);
      }
      leftGroup.createSpan({ cls: 'avr-popover-item-label', text: item.label });

      const rightGroup = row.createDiv({ cls: 'avr-popover-item-right' });
      if (item.secondaryText) {
        rightGroup.createSpan({ cls: 'avr-popover-item-secondary', text: item.secondaryText });
      }
      if (isSelected) {
        const checkEl = rightGroup.createSpan({ cls: 'avr-popover-item-check' });
        setIcon(checkEl, 'check');
      }

      row.addEventListener('mouseenter', () => {
        this.activeIndex = idx;
        this.updateHighlight();
      });

      row.addEventListener('mousedown', (e) => {
        e.preventDefault();
        this.handlePick(item.value);
      });
    });
  }

  private updateHighlight(): void {
    const rows = this.listEl.querySelectorAll('.avr-popover-item');
    rows.forEach((el, idx) => {
      el.toggleClass('is-active', idx === this.activeIndex);
      if (idx === this.activeIndex) {
        el.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  private handlePick(value: string): void {
    if (this.opts.multiSelect) {
      if (this.selectedSet.has(value)) {
        this.selectedSet.delete(value);
      } else {
        this.selectedSet.add(value);
      }
      this.opts.onSelect(value);
      this.searchInput.value = '';
      this.renderList();
      this.searchInput.focus();
      return;
    }

    this.opts.onSelect(value);
    this.close();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.doc.removeEventListener('mousedown', this.onDocPointerDown, true);
    this.doc.removeEventListener('keydown', this.onDocKeyDown, true);
    this.doc.removeEventListener('scroll', this.onDocScroll, true);
    this.win.removeEventListener('resize', this.onWindowResize);
    this.popoverEl.remove();
    if (activePopover === this) {
      activePopover = null;
    }
    this.opts.onClose?.();
  }
}
