/**
 * 拾光印章（localStorage 收藏）：
 * 记录用户盖章的歌曲、书籍、影视与老物件，并在详情页与时光机页同步展示。
 */

export interface StampRecord {
  id: string;
  kind: 'music' | 'book' | 'movie' | 'toy';
  title: string;
  year: number;
  href: string;
  ts: number;
}

const STORAGE_KEY = 'gy-stamps-v1';

export function readStamps(): StampRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StampRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeStamps(records: StampRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    /* ignore quota / private mode errors */
  }
}

export function toggleStamp(record: Omit<StampRecord, 'ts'>): { stamped: boolean; records: StampRecord[] } {
  const current = readStamps();
  const exists = current.some((item) => item.id === record.id);
  const next = exists
    ? current.filter((item) => item.id !== record.id)
    : [{ ...record, ts: Date.now() }, ...current];
  writeStamps(next);
  return { stamped: !exists, records: next };
}

function paintButton(button: HTMLButtonElement, stamped: boolean, total: number) {
  const isDark = button.dataset.tone !== 'light';
  const textEl = button.querySelector<HTMLElement>('[data-stamp-text]');
  const sealEl = button.querySelector<HTMLElement>('[data-stamp-seal]');
  const wrap = button.closest<HTMLElement>('[data-memory-stamp-wrap]');
  const summaryEl = wrap?.querySelector<HTMLAnchorElement>('[data-stamp-summary]');
  const totalEl = wrap?.querySelector<HTMLElement>('[data-stamp-total]');

  button.setAttribute('aria-pressed', String(stamped));
  if (textEl) {
    textEl.textContent = stamped
      ? (button.dataset.labelActive ?? '已盖章')
      : (button.dataset.labelIdle ?? '盖章收藏');
  }

  if (stamped) {
    button.classList.remove(
      'border-cream/35',
      'bg-night-soft/80',
      'text-cream',
      'border-ink',
      'bg-cream',
      'text-ink',
    );
    button.classList.add('border-vermilion', 'bg-vermilion', 'text-cream');
    if (sealEl) {
      sealEl.textContent = '✓';
      sealEl.classList.remove('border-cream/40', 'text-cream/80', 'border-ink/40', 'text-ink/70');
      sealEl.classList.add('border-cream/80', 'text-cream', '-rotate-6');
    }
  } else {
    button.classList.remove('border-vermilion', 'bg-vermilion');
    if (isDark) {
      button.classList.add('border-cream/35', 'bg-night-soft/80', 'text-cream');
    } else {
      button.classList.remove('text-cream');
      button.classList.add('border-ink', 'bg-cream', 'text-ink');
    }
    if (sealEl) {
      sealEl.textContent = '印';
      sealEl.classList.remove('border-cream/80', 'text-cream', '-rotate-6');
      if (isDark) {
        sealEl.classList.add('border-cream/40', 'text-cream/80');
      } else {
        sealEl.classList.add('border-ink/40', 'text-ink/70');
      }
    }
  }

  if (summaryEl && totalEl) {
    totalEl.textContent = String(total);
    summaryEl.hidden = total === 0;
  }
}

function initMemoryStamps() {
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-memory-stamp]'));
  if (!buttons.length) return;

  const syncAll = () => {
    const records = readStamps();
    const ids = new Set(records.map((item) => item.id));
    buttons.forEach((button) => {
      const id = button.dataset.stampId ?? '';
      paintButton(button, ids.has(id), records.length);
    });
  };

  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      const id = button.dataset.stampId ?? '';
      const kind = (button.dataset.stampKind ?? 'music') as StampRecord['kind'];
      const title = button.dataset.stampTitle ?? '';
      const year = Number(button.dataset.stampYear ?? 0);
      const href = button.dataset.stampHref ?? window.location.pathname;
      if (!id || !title) return;

      const { stamped, records } = toggleStamp({ id, kind, title, year, href });
      paintButton(button, stamped, records.length);

      if (stamped) {
        button.classList.remove('stamp-pop');
        void button.offsetWidth;
        button.classList.add('stamp-pop');
      }
    });
  });

  syncAll();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMemoryStamps, { once: true });
} else {
  initMemoryStamps();
}
