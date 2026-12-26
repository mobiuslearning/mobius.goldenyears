/**
 * 全局搜索面板交互（⌘K / Ctrl+K / 导航栏搜索按钮）。
 * 首次打开时懒加载 /search-index.json，支持分类筛选、关键词高亮、键盘上下选择。
 */

interface SearchEntry {
  t: string;
  s: string;
  k: 'year' | 'event' | 'music' | 'book' | 'movie' | 'toy' | 'gallery';
  u: string;
  y?: number;
  q?: string;
}

const KIND_META: Record<SearchEntry['k'], { label: string; tone: string }> = {
  year: { label: '年份', tone: 'text-vermilion border-vermilion/40 bg-vermilion/5' },
  music: { label: '音乐', tone: 'text-jade border-jade/40 bg-jade/5' },
  movie: { label: '影视', tone: 'text-ink border-ink/35 bg-mustard/25' },
  book: { label: '书籍', tone: 'text-jade border-jade/40 bg-paper' },
  toy: { label: '老物件', tone: 'text-vermilion border-vermilion/40 bg-paper' },
  gallery: { label: '影像馆', tone: 'text-sky border-sky/40 bg-sky/10' },
  event: { label: '大事', tone: 'text-ink-soft border-ink/25 bg-paper' },
};

const esc = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function highlight(text: string, query: string): string {
  if (!query) return esc(text);
  const safe = esc(text);
  const terms = query
    .split(/\s+/)
    .filter(Boolean)
    .map((term) => esc(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!terms.length) return safe;
  const regex = new RegExp(`(${terms.join('|')})`, 'gi');
  return safe.replace(regex, '<mark class="bg-mustard/50 text-ink px-0.5">$1</mark>');
}

function initSearch() {
  const modal = document.querySelector<HTMLElement>('[data-search-modal]');
  const dialog = modal?.querySelector<HTMLElement>('[data-search-dialog]');
  const input = modal?.querySelector<HTMLInputElement>('[data-search-modal-input]');
  const closeBtn = modal?.querySelector<HTMLButtonElement>('[data-search-close]');
  const hotEl = modal?.querySelector<HTMLElement>('[data-search-hot]');
  const listEl = modal?.querySelector<HTMLUListElement>('[data-search-results]');
  const emptyEl = modal?.querySelector<HTMLElement>('[data-search-empty]');
  const statusEl = modal?.querySelector<HTMLElement>('[data-search-status]');
  const archiveLink = modal?.querySelector<HTMLAnchorElement>('[data-search-archive-link]');
  const archiveText = modal?.querySelector<HTMLElement>('[data-search-archive-text]');
  const tabs = Array.from(modal?.querySelectorAll<HTMLButtonElement>('[data-search-tab]') ?? []);
  const chips = Array.from(modal?.querySelectorAll<HTMLButtonElement>('[data-search-chip]') ?? []);
  const triggers = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-search-trigger]'));

  if (!modal || !dialog || !input || !listEl || !hotEl || !emptyEl) return;

  let indexData: SearchEntry[] | null = null;
  let loading = false;
  let activeKind = 'all';
  let activeIdx = -1;
  let lastTrigger: HTMLElement | null = null;

  async function ensureIndex(): Promise<SearchEntry[]> {
    if (indexData) return indexData;
    if (loading) return [];
    loading = true;
    if (statusEl) statusEl.textContent = 'LOADING…';
    try {
      const res = await fetch('/search-index.json');
      if (!res.ok) throw new Error('index fetch failed');
      indexData = (await res.json()) as SearchEntry[];
      if (statusEl) statusEl.textContent = `${indexData.length} 条档案`;
      return indexData;
    } catch {
      if (statusEl) statusEl.textContent = '索引加载失败';
      return [];
    } finally {
      loading = false;
    }
  }

  function scoreEntry(entry: SearchEntry, terms: string[]): number {
    const title = entry.t.toLowerCase();
    const sub = entry.s.toLowerCase();
    const extra = (entry.q ?? '').toLowerCase();
    const yearStr = entry.y ? String(entry.y) : '';

    let total = 0;
    for (const term of terms) {
      if (title === term) total += 120;
      else if (title.startsWith(term)) total += 80;
      else if (title.includes(term)) total += 50;
      else if (yearStr === term) total += 45;
      else if (sub.includes(term)) total += 25;
      else if (extra.includes(term)) total += 10;
      else return 0;
    }
    if (entry.k === 'year') total += 8;
    return total;
  }

  function updateActiveRow() {
    if (!listEl) return;
    const links = Array.from(listEl.querySelectorAll<HTMLAnchorElement>('a[data-search-row]'));
    links.forEach((link, idx) => {
      const selected = idx === activeIdx;
      link.classList.toggle('bg-paper', selected);
      link.classList.toggle('border-ink', selected);
      link.classList.toggle('border-transparent', !selected);
      if (selected) {
        link.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  function render() {
    if (!input || !listEl || !hotEl || !emptyEl) return;
    const raw = input.value.trim();
    const query = raw.toLowerCase();

    if (archiveLink && archiveText) {
      if (raw) {
        archiveLink.href = `/archive/?q=${encodeURIComponent(raw)}`;
        archiveText.textContent = `在万卷档案馆（13,643 条）中继续检索「${raw}」`;
        archiveLink.hidden = false;
      } else {
        archiveLink.hidden = true;
      }
    }

    if (!query && activeKind === 'all') {
      hotEl.classList.remove('hidden');
      listEl.classList.add('hidden');
      emptyEl.classList.add('hidden');
      if (statusEl && indexData) statusEl.textContent = `${indexData.length} 条精编档案`;
      activeIdx = -1;
      return;
    }

    if (!indexData) return;

    const terms = query.split(/\s+/).filter(Boolean);
    const filtered = indexData
      .filter((entry) => activeKind === 'all' || entry.k === activeKind)
      .map((entry) => ({
        entry,
        score: terms.length ? scoreEntry(entry, terms) : entry.k === 'year' ? 20 : 10,
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || (b.entry.y ?? 0) - (a.entry.y ?? 0))
      .slice(0, 36);

    hotEl.classList.add('hidden');

    if (!filtered.length) {
      listEl.classList.add('hidden');
      emptyEl.classList.remove('hidden');
      if (statusEl) statusEl.textContent = '0 条匹配';
      activeIdx = -1;
      return;
    }

    emptyEl.classList.add('hidden');
    listEl.classList.remove('hidden');
    if (statusEl) {
      statusEl.textContent = filtered.length >= 36 ? '显示前 36 条' : `${filtered.length} 条匹配`;
    }

    listEl.innerHTML = filtered
      .map(({ entry }, idx) => {
        const meta = KIND_META[entry.k];
        return `
          <li role="option" aria-selected="${idx === 0 ? 'true' : 'false'}">
            <a
              href="${esc(entry.u)}"
              data-search-row
              class="group flex items-center justify-between gap-3 border border-transparent px-3 py-2.5 transition-colors hover:border-ink/30 hover:bg-paper"
            >
              <span class="min-w-0 flex-1">
                <span class="flex items-center gap-2">
                  <span class="shrink-0 border px-1.5 py-0.5 font-mono text-[9px] tracking-[0.12em] ${meta.tone}">${meta.label}</span>
                  <span class="truncate font-display text-[15px] text-ink group-hover:text-vermilion">${highlight(entry.t, raw)}</span>
                </span>
                <span class="mt-0.5 block truncate pl-0.5 text-xs text-ink-faint">${highlight(entry.s, raw)}</span>
              </span>
              <span class="shrink-0 font-mono text-[10px] text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-vermilion">→</span>
            </a>
          </li>
        `;
      })
      .join('');

    activeIdx = 0;
    updateActiveRow();
  }

  async function openModal(initialQuery?: string) {
    if (!modal || !input) return;
    lastTrigger = document.activeElement as HTMLElement | null;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    document.body.style.overflow = 'hidden';
    if (typeof initialQuery === 'string') {
      input.value = initialQuery;
    }
    input.focus();
    input.select();
    await ensureIndex();
    render();
  }

  function closeModal() {
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    document.body.style.overflow = '';
    lastTrigger?.focus();
  }

  triggers.forEach((btn) => btn.addEventListener('click', () => openModal()));
  closeBtn?.addEventListener('click', closeModal);
  modal.addEventListener('click', (event) => {
    if (event.target === modal) closeModal();
  });

  let debounce: number | undefined;
  input.addEventListener('input', () => {
    window.clearTimeout(debounce);
    debounce = window.setTimeout(render, 60);
  });

  tabs.forEach((tab) => {
    tab.addEventListener('click', async () => {
      activeKind = tab.dataset.searchTab ?? 'all';
      tabs.forEach((item) => {
        const isCurrent = item === tab;
        item.setAttribute('aria-pressed', String(isCurrent));
        item.classList.toggle('border-ink', isCurrent);
        item.classList.toggle('bg-ink', isCurrent);
        item.classList.toggle('text-cream', isCurrent);
        item.classList.toggle('border-ink/20', !isCurrent);
        item.classList.toggle('bg-cream', !isCurrent);
        item.classList.toggle('text-ink-soft', !isCurrent);
        item.classList.toggle('hover:text-ink', !isCurrent);
      });
      await ensureIndex();
      render();
      input.focus();
    });
  });

  chips.forEach((chip) => {
    chip.addEventListener('click', async () => {
      input.value = chip.dataset.searchChip ?? '';
      await ensureIndex();
      render();
      input.focus();
    });
  });

  document.addEventListener('keydown', (event) => {
    const isOpen = !modal.classList.contains('hidden');

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (isOpen) closeModal();
      else openModal();
      return;
    }

    if (!isOpen) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
      return;
    }

    const links = Array.from(listEl.querySelectorAll<HTMLAnchorElement>('a[data-search-row]'));
    if (!links.length) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      activeIdx = (activeIdx + 1) % links.length;
      updateActiveRow();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      activeIdx = (activeIdx - 1 + links.length) % links.length;
      updateActiveRow();
    } else if (event.key === 'Enter' && activeIdx >= 0 && links[activeIdx]) {
      event.preventDefault();
      window.location.href = links[activeIdx].href;
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSearch, { once: true });
} else {
  initSearch();
}

export {};
