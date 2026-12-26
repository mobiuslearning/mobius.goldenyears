/**
 * 万卷档案馆 (/archive/) 交互控制器：
 * 按分类或年份按需拉取静态 JSON 分片（public/data/archive/），
 * 支持实时关键词检索、年代/年份过滤、48 条/页高性能分页与 URL 状态同步。
 */

type ArchiveCat = 'event' | 'movie' | 'tv' | 'music' | 'anime' | 'game' | 'book';

interface ArchiveRow {
  t: string; // title / event text
  y: number; // year
  c: ArchiveCat; // category
  d: string; // sub-tag or date
  w?: string; // wiki article title (if different from t)
}

const ALL_CATS: ArchiveCat[] = ['music', 'game', 'event', 'movie', 'book', 'tv', 'anime'];
const PAGE_SIZE = 48;

const CAT_META: Record<ArchiveCat, { label: string; tone: string }> = {
  event: { label: '大事', tone: 'border-vermilion/40 bg-vermilion/5 text-vermilion' },
  movie: { label: '电影', tone: 'border-ink/35 bg-mustard/25 text-ink' },
  tv: { label: '剧集', tone: 'border-sky/45 bg-sky/10 text-sky' },
  music: { label: '音乐', tone: 'border-jade/40 bg-jade/5 text-jade' },
  anime: { label: '动画', tone: 'border-vermilion/40 bg-paper text-vermilion' },
  game: { label: '游戏', tone: 'border-ink/30 bg-paper text-ink' },
  book: { label: '书籍', tone: 'border-jade/40 bg-paper text-jade' },
};

const esc = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function highlight(text: string, query: string): string {
  const safe = esc(text);
  if (!query) return safe;
  const terms = query
    .split(/\s+/)
    .filter(Boolean)
    .map((term) => esc(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!terms.length) return safe;
  return safe.replace(new RegExp(`(${terms.join('|')})`, 'gi'), '<mark class="bg-mustard/55 px-0.5 text-ink">$1</mark>');
}

function initArchive() {
  const root = document.querySelector<HTMLElement>('[data-archive-root]');
  if (!root) return;

  const searchInput = root.querySelector<HTMLInputElement>('[data-archive-search]');
  const yearSelect = root.querySelector<HTMLSelectElement>('[data-archive-year]');
  const resetBtn = root.querySelector<HTMLButtonElement>('[data-archive-reset]');
  const catButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-archive-cat]'));
  const hotButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-archive-hot]'));
  const statusEl = root.querySelector<HTMLElement>('[data-archive-status]');
  const loadingEl = root.querySelector<HTMLElement>('[data-archive-loading]');
  const listEl = root.querySelector<HTMLUListElement>('[data-archive-list]');
  const emptyEl = root.querySelector<HTMLElement>('[data-archive-empty]');
  const pagerTop = root.querySelector<HTMLElement>('[data-archive-pager-top]');
  const pagerBottom = root.querySelector<HTMLElement>('[data-archive-pager-bottom]');

  if (!searchInput || !yearSelect || !listEl || !loadingEl || !emptyEl) return;

  const catCache = new Map<ArchiveCat, ArchiveRow[]>();
  const yearCache = new Map<string, ArchiveRow[]>();

  const params = new URLSearchParams(window.location.search);
  let activeCat: 'all' | ArchiveCat = (ALL_CATS.includes(params.get('cat') as ArchiveCat)
    ? (params.get('cat') as ArchiveCat)
    : 'all');
  let activeYear = params.get('year') || 'all';
  let query = params.get('q') || '';
  let page = Math.max(1, Number(params.get('page')) || 1);

  searchInput.value = query;
  if ([...yearSelect.options].some((opt) => opt.value === activeYear)) {
    yearSelect.value = activeYear;
  } else {
    activeYear = 'all';
  }

  function paintCatButtons() {
    catButtons.forEach((btn) => {
      const current = btn.dataset.archiveCat === activeCat;
      btn.setAttribute('aria-pressed', String(current));
      btn.classList.toggle('border-ink', current);
      btn.classList.toggle('bg-ink', current);
      btn.classList.toggle('text-cream', current);
      btn.classList.toggle('border-ink/25', !current);
      btn.classList.toggle('bg-cream', !current);
      btn.classList.toggle('text-ink-soft', !current);
      btn.classList.toggle('hover:text-ink', !current);
    });
  }

  function syncUrl() {
    const url = new URL(window.location.href);
    if (activeCat !== 'all') url.searchParams.set('cat', activeCat);
    else url.searchParams.delete('cat');
    if (activeYear !== 'all') url.searchParams.set('year', activeYear);
    else url.searchParams.delete('year');
    if (query.trim()) url.searchParams.set('q', query.trim());
    else url.searchParams.delete('q');
    if (page > 1) url.searchParams.set('page', String(page));
    else url.searchParams.delete('page');
    window.history.replaceState(null, '', url);
  }

  async function loadCatShard(cat: ArchiveCat): Promise<ArchiveRow[]> {
    const cached = catCache.get(cat);
    if (cached) return cached;
    const res = await fetch(`/data/archive/by-cat/${cat}.json`);
    if (!res.ok) return [];
    const raw = (await res.json()) as Array<{ t: string; y: number; d: string; w?: string }>;
    const rows: ArchiveRow[] = raw.map((item) => ({ ...item, c: cat }));
    catCache.set(cat, rows);
    return rows;
  }

  async function loadYearShard(year: string): Promise<ArchiveRow[]> {
    const cached = yearCache.get(year);
    if (cached) return cached;
    const res = await fetch(`/data/archive/by-year/${year}.json`);
    if (!res.ok) return [];
    const raw = (await res.json()) as Array<{ t: string; c: ArchiveCat; d: string; w?: string }>;
    const yNum = Number(year);
    const rows: ArchiveRow[] = raw.map((item) => ({ ...item, y: yNum }));
    yearCache.set(year, rows);
    return rows;
  }

  async function getPool(): Promise<ArchiveRow[]> {
    // 单一年份优先走 by-year/<year>.json（极小分片，秒开）
    if (/^\d{4}$/.test(activeYear)) {
      const yearRows = await loadYearShard(activeYear);
      return activeCat === 'all' ? yearRows : yearRows.filter((r) => r.c === activeCat);
    }

    // 单一分类走 by-cat/<cat>.json
    let rows: ArchiveRow[];
    if (activeCat !== 'all') {
      rows = await loadCatShard(activeCat);
    } else {
      const chunks = await Promise.all(ALL_CATS.map(loadCatShard));
      rows = chunks.flat();
    }

    if (activeYear === '1980s') return rows.filter((r) => r.y >= 1980 && r.y <= 1989);
    if (activeYear === '1990s') return rows.filter((r) => r.y >= 1990 && r.y <= 1999);
    if (activeYear === '2000s') return rows.filter((r) => r.y >= 2000 && r.y <= 2009);
    return rows;
  }

  function renderPager(container: HTMLElement | null, currentPage: number, totalPages: number) {
    if (!container) return;
    if (totalPages <= 1) {
      container.innerHTML = '';
      return;
    }

    const pages: Array<number | '…'> = [];
    const add = (p: number | '…') => {
      if (pages[pages.length - 1] !== p) pages.push(p);
    };
    add(1);
    if (currentPage > 3) add('…');
    for (let p = Math.max(2, currentPage - 1); p <= Math.min(totalPages - 1, currentPage + 1); p++) {
      add(p);
    }
    if (currentPage < totalPages - 2) add('…');
    add(totalPages);

    const btnBase = 'border-[1.5px] px-2.5 py-1 font-mono text-[11px] transition-colors';
    const html = [
      `<button type="button" data-page="${currentPage - 1}" ${currentPage <= 1 ? 'disabled' : ''} class="${btnBase} border-ink/30 bg-cream text-ink disabled:opacity-35 hover:border-ink hover:bg-mustard">← 上一页</button>`,
      ...pages.map((p) =>
        p === '…'
          ? '<span class="px-1 font-mono text-xs text-ink-faint">…</span>'
          : `<button type="button" data-page="${p}" class="${btnBase} ${
              p === currentPage
                ? 'border-ink bg-ink text-cream'
                : 'border-ink/25 bg-cream text-ink-soft hover:border-ink hover:text-ink'
            }">${p}</button>`,
      ),
      `<button type="button" data-page="${currentPage + 1}" ${currentPage >= totalPages ? 'disabled' : ''} class="${btnBase} border-ink/30 bg-cream text-ink disabled:opacity-35 hover:border-ink hover:bg-mustard">下一页 →</button>`,
    ].join('');

    container.innerHTML = html;
    container.querySelectorAll<HTMLButtonElement>('button[data-page]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = Number(btn.dataset.page);
        if (!Number.isFinite(next) || next < 1 || next > totalPages || next === page) return;
        page = next;
        render(true);
      });
    });
  }

  let renderToken = 0;

  async function render(scrollToTop = false) {
    if (!listEl || !loadingEl || !emptyEl) return;
    const token = ++renderToken;
    syncUrl();
    paintCatButtons();

    loadingEl.hidden = false;
    listEl.hidden = true;
    emptyEl.hidden = true;

    const pool = await getPool();
    if (token !== renderToken) return;

    const rawQuery = query.trim();
    const terms = rawQuery.toLowerCase().split(/\s+/).filter(Boolean);
    const filtered = terms.length
      ? pool.filter((item) => {
          const hay = `${item.t} ${item.d} ${item.y}`.toLowerCase();
          return terms.every((term) => hay.includes(term));
        })
      : pool;

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (page > totalPages) page = totalPages;

    loadingEl.hidden = true;

    if (statusEl) {
      statusEl.textContent =
        total === 0
          ? '匹配 0 条档案'
          : `共 ${total.toLocaleString('zh-CN')} 条档案 · 第 ${page} / ${totalPages} 页`;
    }

    if (!total) {
      emptyEl.hidden = false;
      renderPager(pagerTop, 1, 1);
      renderPager(pagerBottom, 1, 1);
      return;
    }

    const start = (page - 1) * PAGE_SIZE;
    const slice = filtered.slice(start, start + PAGE_SIZE);

    listEl.innerHTML = slice
      .map((item) => {
        const meta = CAT_META[item.c];
        const wikiTitle = item.w ?? item.t;
        const wikiHref = `https://zh.wikipedia.org/zh-cn/${encodeURIComponent(wikiTitle)}`;
        const isEvent = item.c === 'event';
        return `
          <li class="paper-card flex flex-col justify-between p-4 transition-transform duration-200 hover:-translate-y-0.5">
            <div>
              <div class="flex items-center justify-between gap-2">
                <span class="border px-1.5 py-0.5 font-mono text-[9px] tracking-[0.14em] ${meta.tone}">${meta.label}</span>
                <a href="/timeline/${item.y}/" class="font-mono text-[10px] tracking-[0.14em] text-ink-faint transition-colors hover:text-vermilion">${item.y} 年</a>
              </div>
              <p class="mt-2.5 ${isEvent ? 'text-[13px] leading-6 text-ink' : 'font-display text-base leading-snug text-ink'}">
                ${highlight(item.t, rawQuery)}
              </p>
            </div>
            <div class="mt-3 flex items-center justify-between gap-2 border-t border-ink/10 pt-2.5 font-mono text-[10px] text-ink-faint">
              <span class="truncate">${esc(item.d)}</span>
              <a
                href="${wikiHref}"
                target="_blank"
                rel="noopener noreferrer"
                class="shrink-0 tracking-[0.1em] text-ink-soft transition-colors hover:text-vermilion"
              >
                维基百科 ↗
              </a>
            </div>
          </li>
        `;
      })
      .join('');

    listEl.hidden = false;
    renderPager(pagerTop, page, totalPages);
    renderPager(pagerBottom, page, totalPages);

    if (scrollToTop) {
      root?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  let debounce: number | undefined;
  searchInput.addEventListener('input', () => {
    query = searchInput.value;
    page = 1;
    window.clearTimeout(debounce);
    debounce = window.setTimeout(() => render(false), 160);
  });

  yearSelect.addEventListener('change', () => {
    activeYear = yearSelect.value;
    page = 1;
    render(false);
  });

  catButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextCat = btn.dataset.archiveCat as 'all' | ArchiveCat;
      if (!nextCat || nextCat === activeCat) return;
      activeCat = nextCat;
      page = 1;
      render(false);
    });
  });

  hotButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      query = btn.dataset.archiveHot ?? '';
      searchInput.value = query;
      page = 1;
      render(false);
    });
  });

  resetBtn?.addEventListener('click', () => {
    activeCat = 'all';
    activeYear = 'all';
    query = '';
    page = 1;
    searchInput.value = '';
    yearSelect.value = 'all';
    render(false);
  });

  render(false);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initArchive, { once: true });
} else {
  initArchive();
}

export {};
