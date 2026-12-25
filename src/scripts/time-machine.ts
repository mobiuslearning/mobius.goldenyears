/**
 * 时光机：根据出生年份，在浏览器端生成一张「年代记忆卡」。
 * 数据由页面通过 <script type="application/json" data-tm-data> 注入。
 * 支持：全站条目直达链接、书籍档案、高清复古记忆卡 PNG 导出、本地拾光印章簿。
 */

import { readStamps, writeStamps, type StampRecord } from './memory-stamp';

interface TmEvent {
  y: number;
  s: 'china' | 'global';
  c: string;
  t: string;
  d: string;
}
interface TmSong {
  id: string;
  y: number;
  t: string;
  a: string;
  r: string;
  l?: string;
  d: string;
}
interface TmBook {
  id: string;
  y: number;
  t: string;
  a: string;
  c: string;
  q?: string;
  d: string;
}
interface TmMovie {
  id: string;
  y: number;
  t: string;
  ty: string;
  r: string;
  q?: string;
  d: string;
}
interface TmToy {
  id: string;
  y: number;
  e?: number;
  n: string;
  c: string;
  d: string;
  m?: string;
}
interface TmEra {
  id: string;
  label: string;
  years: string;
  name: string;
  mood: string;
}

interface TmData {
  minYear: number;
  maxYear: number;
  events: TmEvent[];
  songs: TmSong[];
  books?: TmBook[];
  movies: TmMovie[];
  toys: TmToy[];
  eras: TmEra[];
}

interface CardSnapshot {
  year: number;
  age: number;
  eraLabel: string;
  eraName: string;
  eraMood: string;
  childhoodSpan: string;
  teenSpan: string;
  birthEvent?: string;
  bgm?: string;
  book?: string;
  movie?: string;
  toys: string[];
}

const $ = <T extends HTMLElement>(selector: string, root: ParentNode = document) =>
  root.querySelector<T>(selector);

const esc = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

function nearest<T extends { y: number }>(items: T[], year: number, tolerance = 3): T[] {
  return items
    .filter((item) => Math.abs(item.y - year) <= tolerance)
    .sort((a, b) => Math.abs(a.y - year) - Math.abs(b.y - year));
}

function nearestAfter<T extends { y: number }>(items: T[], year: number, tolerance = 3): T[] {
  return items
    .filter((item) => Math.abs(item.y - year) <= tolerance)
    .sort((a, b) => {
      const aAfter = a.y >= year ? 0 : 1;
      const bAfter = b.y >= year ? 0 : 1;
      return aAfter - bAfter || Math.abs(a.y - year) - Math.abs(b.y - year);
    });
}

function yearSpan(birth: number, fromAge: number, toAge: number, min: number, max: number) {
  const start = clamp(birth + fromAge, min, max);
  const end = clamp(birth + toAge, min, max);
  return start <= end ? `${start}—${end}` : `${end}`;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 3,
): number {
  const chars = Array.from(text);
  let line = '';
  let drawn = 0;
  let cursorY = y;

  for (let i = 0; i < chars.length; i++) {
    const testLine = line + chars[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      drawn += 1;
      if (drawn >= maxLines) {
        ctx.fillText(`${line.slice(0, -1)}…`, x, cursorY);
        return cursorY + lineHeight;
      }
      ctx.fillText(line, x, cursorY);
      line = chars[i];
      cursorY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, cursorY);
    cursorY += lineHeight;
  }
  return cursorY;
}

function downloadMemoryPoster(snap: CardSnapshot): boolean {
  const W = 840;
  const H = 1140;
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.scale(scale, scale);

  const serif = '"Songti SC", "Noto Serif SC", "Source Han Serif SC", Georgia, serif';
  const sans = '"PingFang SC", "Noto Sans SC", "Microsoft YaHei", sans-serif';
  const mono = '"JetBrains Mono", "SF Mono", ui-monospace, monospace';

  // 外层旧纸底色
  ctx.fillStyle = '#f4ecdc';
  ctx.fillRect(0, 0, W, H);

  // 细点网纹
  ctx.fillStyle = 'rgba(34, 28, 22, 0.08)';
  for (let gx = 20; gx < W; gx += 18) {
    for (let gy = 20; gy < H; gy += 18) {
      ctx.fillRect(gx, gy, 1.2, 1.2);
    }
  }

  // 主卡片硬投影 + 奶油底 + 墨线框
  const pad = 42;
  const cardW = W - pad * 2;
  const cardH = H - pad * 2;
  ctx.fillStyle = '#221c16';
  ctx.fillRect(pad + 8, pad + 8, cardW, cardH);
  ctx.fillStyle = '#fbf7ec';
  ctx.fillRect(pad, pad, cardW, cardH);
  ctx.strokeStyle = '#221c16';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(pad, pad, cardW, cardH);

  // 大水印年份
  ctx.save();
  ctx.fillStyle = 'rgba(34, 28, 22, 0.045)';
  ctx.font = `700 180px ${serif}`;
  ctx.textAlign = 'right';
  ctx.fillText(String(snap.year), W - pad - 24, pad + 185);
  ctx.restore();

  const innerX = pad + 44;
  const innerW = cardW - 88;
  let y = pad + 56;

  // 顶部栏
  ctx.fillStyle = '#c23b2a';
  ctx.font = `700 13px ${mono}`;
  ctx.fillText('MEMORY CARD · 流金岁月 · 时光机', innerX, y);

  // 右上角印章
  ctx.save();
  ctx.translate(W - pad - 96, y - 6);
  ctx.rotate(-0.04);
  ctx.strokeStyle = '#2f6a5c';
  ctx.lineWidth = 2;
  ctx.strokeRect(-48, -16, 96, 28);
  ctx.fillStyle = '#2f6a5c';
  ctx.font = `700 12px ${mono}`;
  ctx.textAlign = 'center';
  ctx.fillText(snap.eraLabel, 0, 3);
  ctx.restore();

  y += 32;
  ctx.strokeStyle = 'rgba(34, 28, 22, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(innerX, y);
  ctx.lineTo(innerX + innerW, y);
  ctx.stroke();

  // 核心数字区
  y += 42;
  ctx.fillStyle = '#7b6c5b';
  ctx.font = `700 12px ${mono}`;
  ctx.fillText('出生年份', innerX, y);
  ctx.fillText('今年', innerX + 260, y);
  ctx.fillText('童年', innerX + 380, y);
  ctx.fillText('青春期', innerX + 540, y);

  y += 66;
  ctx.fillStyle = '#221c16';
  ctx.font = `700 84px ${serif}`;
  ctx.fillText(String(snap.year), innerX, y);

  ctx.fillStyle = '#c23b2a';
  ctx.font = `700 36px ${serif}`;
  ctx.fillText(`${snap.age} 岁`, innerX + 260, y - 8);

  ctx.fillStyle = '#221c16';
  ctx.font = `700 26px ${serif}`;
  ctx.fillText(snap.childhoodSpan, innerX + 380, y - 10);
  ctx.fillText(snap.teenSpan, innerX + 540, y - 10);

  // 年代寄语
  y += 46;
  ctx.fillStyle = '#4a3f34';
  ctx.font = `400 19px ${sans}`;
  const moodLine = snap.eraName
    ? `你出生在「${snap.eraName}」的年代。${snap.eraMood}`
    : '你的出生年份不在 1980—2009 之间，但记忆没有边界。';
  y = wrapText(ctx, moodLine, innerX, y, innerW, 32, 2);

  y += 22;
  const rows: Array<{ tag: string; color: string; value: string }> = [
    { tag: '那一年发生的大事', color: '#c23b2a', value: snap.birthEvent ?? '档案整理中' },
    { tag: '童年 / 青春 BGM', color: '#2f6a5c', value: snap.bgm ?? '档案整理中' },
    { tag: '那几年看过的影视', color: '#d19c37', value: snap.movie ?? '档案整理中' },
    { tag: '课桌下翻过的书', color: '#2f6a5c', value: snap.book ?? '档案整理中' },
    {
      tag: '手上留着温度的老物件',
      color: '#c23b2a',
      value: snap.toys.length ? snap.toys.join(' · ') : '打陀螺 · 溜溜球 · 小霸王',
    },
  ];

  for (const row of rows) {
    const boxH = 88;
    ctx.fillStyle = '#f4ecdc';
    ctx.fillRect(innerX, y, innerW, boxH);
    ctx.strokeStyle = 'rgba(34, 28, 22, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(innerX, y, innerW, boxH);

    // 左侧色条
    ctx.fillStyle = row.color;
    ctx.fillRect(innerX, y, 5, boxH);

    ctx.fillStyle = row.color;
    ctx.font = `700 12px ${mono}`;
    ctx.fillText(row.tag, innerX + 20, y + 28);

    ctx.fillStyle = '#221c16';
    ctx.font = `700 21px ${serif}`;
    wrapText(ctx, row.value, innerX + 20, y + 60, innerW - 38, 28, 1);

    y += boxH + 16;
  }

  // 底部条形码与编号
  const footerY = pad + cardH - 72;
  ctx.strokeStyle = 'rgba(34, 28, 22, 0.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(innerX, footerY - 18);
  ctx.lineTo(innerX + innerW, footerY - 18);
  ctx.stroke();

  ctx.fillStyle = '#7b6c5b';
  ctx.font = `700 12px ${mono}`;
  ctx.fillText(
    `GY · TIME MACHINE / Nº ${String(snap.year).slice(-2)}${String(snap.age).padStart(2, '0')}`,
    innerX,
    footerY + 10,
  );
  ctx.font = `400 13px ${sans}`;
  ctx.fillText('把 1980—2009 装进一台机器，按下播放键。', innerX, footerY + 34);

  // 条形码
  const barX = W - pad - 44 - 160;
  for (let i = 0; i < 36; i++) {
    const bw = (i * 5 + snap.year) % 3 === 0 ? 3 : 1.5;
    const bh = 22 + ((i * 7 + snap.year) % 16);
    ctx.fillStyle = 'rgba(34, 28, 22, 0.72)';
    ctx.fillRect(barX + i * 4.5, footerY + 36 - bh, bw, bh);
  }

  const link = document.createElement('a');
  link.download = `流金岁月-${snap.year}-记忆卡.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
  return true;
}

const STAMP_KIND_LABEL: Record<StampRecord['kind'], { label: string; tone: string }> = {
  music: { label: '听过', tone: 'text-jade border-jade/40' },
  book: { label: '读过', tone: 'text-jade border-jade/40' },
  movie: { label: '看过', tone: 'text-vermilion border-vermilion/40' },
  toy: { label: '玩过', tone: 'text-vermilion border-vermilion/40' },
};

function initStampBook() {
  const listEl = $<HTMLUListElement>('[data-stamps-list]');
  const emptyEl = $<HTMLElement>('[data-stamps-empty]');
  const countEl = $<HTMLElement>('[data-stamps-count]');
  const clearBtn = $<HTMLButtonElement>('[data-stamps-clear]');
  if (!listEl || !emptyEl) return;

  const paint = () => {
    const records = readStamps();
    if (countEl) countEl.textContent = `${records.length} 枚印章`;
    if (clearBtn) clearBtn.hidden = records.length === 0;

    if (!records.length) {
      emptyEl.hidden = false;
      listEl.hidden = true;
      listEl.innerHTML = '';
      return;
    }

    emptyEl.hidden = true;
    listEl.hidden = false;
    listEl.innerHTML = records
      .map((item) => {
        const meta = STAMP_KIND_LABEL[item.kind];
        return `
          <li>
            <a
              href="${esc(item.href)}"
              class="paper-card paper-card-hover group flex items-center justify-between gap-3 px-4 py-3.5"
            >
              <span class="min-w-0">
                <span class="flex items-center gap-2">
                  <span class="border px-1.5 py-0.5 font-mono text-[9px] tracking-[0.14em] ${meta.tone}">我${meta.label}</span>
                  ${item.year ? `<span class="font-mono text-[10px] text-ink-faint">${item.year}</span>` : ''}
                </span>
                <span class="mt-1.5 block truncate font-display text-base text-ink group-hover:text-vermilion">${esc(item.title)}</span>
              </span>
              <span class="shrink-0 font-mono text-[10px] text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-vermilion">→</span>
            </a>
          </li>
        `;
      })
      .join('');
  };

  clearBtn?.addEventListener('click', () => {
    if (!window.confirm('确定清空本机保存的所有拾光印章吗？')) return;
    writeStamps([]);
    paint();
  });

  paint();
}

function init() {
  initStampBook();

  const dataEl = $<HTMLScriptElement>('[data-tm-data]');
  const form = $<HTMLFormElement>('[data-tm-form]');
  const input = $<HTMLInputElement>('[data-tm-input]');
  const results = $<HTMLElement>('[data-tm-results]');
  const placeholder = $<HTMLElement>('[data-tm-placeholder]');
  if (!dataEl || !form || !input || !results) return;

  let data: TmData;
  try {
    data = JSON.parse(dataEl.textContent ?? '{}') as TmData;
  } catch {
    return;
  }
  if (!data.events?.length) return;

  const currentYear = new Date().getFullYear();
  const MIN = data.minYear;
  const MAX = data.maxYear;
  const allBooks = data.books ?? [];

  const summaryEl = $<HTMLElement>('[data-tm-summary]');
  const milestonesEl = $<HTMLElement>('[data-tm-milestones]');
  const songsEl = $<HTMLElement>('[data-tm-songs]');
  const booksEl = $<HTMLElement>('[data-tm-books]');
  const moviesEl = $<HTMLElement>('[data-tm-movies]');
  const toysEl = $<HTMLElement>('[data-tm-toys]');
  const eventsEl = $<HTMLElement>('[data-tm-events]');
  const noteEl = $<HTMLElement>('[data-tm-note]');
  const copyButton = $<HTMLButtonElement>('[data-tm-copy]');
  const downloadButton = $<HTMLButtonElement>('[data-tm-download]');
  const copyStatus = $<HTMLElement>('[data-tm-copy-status]');

  let latestSnapshot: CardSnapshot | null = null;

  function showStatus(message: string) {
    if (!copyStatus) return;
    copyStatus.textContent = message;
    window.setTimeout(() => {
      if (copyStatus.textContent === message) copyStatus.textContent = '';
    }, 3200);
  }

  function render(year: number, isDemo: boolean) {
    if (!results) return;
    const age = currentYear - year;
    const era = data.eras.find((item) => {
      const start = Number(item.years.slice(0, 4));
      const end = Number(item.years.slice(5));
      return year >= start && year <= end;
    });

    /* ---------------- 记忆卡 ---------------- */
    const birthEvents = data.events.filter((event) => event.y === year);
    const birthEvent =
      birthEvents.find((event) => event.s === 'china') ?? birthEvents[0] ?? nearest(data.events, year, 4)[0];
    const childhoodSongs = data.songs
      .filter((song) => song.y >= year + 6 && song.y <= year + 16)
      .sort((a, b) => a.y - b.y);
    const teenSongs = data.songs
      .filter((song) => song.y >= year + 12 && song.y <= year + 22)
      .sort((a, b) => a.y - b.y);
    const eraToys = data.toys.filter((toy) => toy.y <= year + 13 && (toy.e ?? toy.y + 18) >= year + 2);
    const movieList = data.movies
      .filter((movie) => movie.y >= year && movie.y <= year + 20)
      .sort((a, b) => a.y - b.y)
      .slice(0, 6);
    const bookList = allBooks
      .filter((book) => book.y >= year - 4 && book.y <= year + 22)
      .sort((a, b) => Math.abs(a.y - (year + 14)) - Math.abs(b.y - (year + 14)))
      .slice(0, 6);

    const childhoodSpan = yearSpan(year, 5, 12, MIN, MAX);
    const teenSpan = yearSpan(year, 13, 18, MIN, MAX);

    latestSnapshot = {
      year,
      age,
      eraLabel: era?.label ?? 'CUSTOM',
      eraName: era?.name ?? '',
      eraMood: era?.mood ?? '',
      childhoodSpan,
      teenSpan,
      birthEvent: birthEvent?.t,
      bgm: childhoodSongs[0] ? `《${childhoodSongs[0].t}》— ${childhoodSongs[0].a}` : undefined,
      book: bookList[0] ? `《${bookList[0].t}》— ${bookList[0].a}` : undefined,
      movie: movieList[0] ? `《${movieList[0].t}》（${movieList[0].y}）` : undefined,
      toys: eraToys.slice(0, 4).map((toy) => toy.n),
    };

    const summary = `
      <div class="relative overflow-hidden border-[1.5px] border-ink bg-cream p-6 shadow-print sm:p-9">
        <div class="pointer-events-none absolute -right-6 -top-10 select-none font-display text-[10rem] leading-none text-ink/[0.04]">${year}</div>
        <div class="pointer-events-none absolute inset-0 dot-grid opacity-20"></div>
        <div class="relative">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <span class="label-mono text-vermilion">Memory Card · 记忆卡</span>
            <div class="flex items-center gap-3">
              <a href="/timeline/${year}/" class="font-mono text-[10px] tracking-[0.16em] text-ink-faint underline underline-offset-4 transition-colors hover:text-vermilion">打开 ${year} 年度页 →</a>
              <span class="stamp text-jade">${esc(era?.label ?? 'CUSTOM')}</span>
            </div>
          </div>
          <div class="mt-6 flex flex-wrap items-end gap-x-6 gap-y-3">
            <div>
              <p class="font-mono text-[10px] tracking-[0.24em] text-ink-faint">出生年份</p>
              <p class="mt-1 font-display text-6xl leading-none text-ink sm:text-7xl">${year}</p>
            </div>
            <div class="pb-1">
              <p class="font-mono text-[10px] tracking-[0.24em] text-ink-faint">今年</p>
              <p class="mt-1 font-display text-3xl leading-none text-vermilion">${age} 岁</p>
            </div>
            <div class="pb-1">
              <p class="font-mono text-[10px] tracking-[0.24em] text-ink-faint">童年</p>
              <p class="mt-1 font-display text-3xl leading-none text-ink">${childhoodSpan}</p>
            </div>
            <div class="pb-1">
              <p class="font-mono text-[10px] tracking-[0.24em] text-ink-faint">青春期</p>
              <p class="mt-1 font-display text-3xl leading-none text-ink">${teenSpan}</p>
            </div>
          </div>

          <p class="mt-6 max-w-2xl text-[15px] leading-8 text-ink-soft">${
            era
              ? `你出生在「${esc(era.name)}」的年代。${esc(era.mood)}`
              : '你的出生年份不在 1980—2009 之间，但记忆没有边界。'
          }</p>

          <div class="mt-6 grid gap-2 border-t border-ink/15 pt-5 sm:grid-cols-2">
            <p class="text-sm leading-7 text-ink-soft">
              <span class="font-mono text-[10px] tracking-[0.18em] text-ink-faint">那一年 · </span>
              ${birthEvent ? `<a href="/timeline/${birthEvent.y}/" class="underline decoration-ink/30 underline-offset-4 hover:text-vermilion">${esc(birthEvent.t)}</a>` : '资料暂缺'}
            </p>
            <p class="text-sm leading-7 text-ink-soft">
              <span class="font-mono text-[10px] tracking-[0.18em] text-ink-faint">童年 BGM · </span>
              ${childhoodSongs[0] ? `<a href="/music/${esc(childhoodSongs[0].id)}/" class="underline decoration-ink/30 underline-offset-4 hover:text-vermilion">《${esc(childhoodSongs[0].t)}》— ${esc(childhoodSongs[0].a)}</a>` : '资料暂缺'}
            </p>
          </div>

          <div class="mt-6 flex flex-wrap gap-2">
            ${Array.from(new Set(eraToys.slice(0, 5).map((toy) => toy.c)))
              .map((category) => `<span class="border border-ink/20 bg-paper px-2 py-1 font-mono text-[10px] tracking-[0.14em] text-ink-soft">${esc(category)}</span>`)
              .join('')}
            <span class="border border-ink/20 bg-paper px-2 py-1 font-mono text-[10px] tracking-[0.14em] text-ink-soft">${esc(era?.years ?? '')}</span>
          </div>
        </div>
        <div class="relative mt-6 flex items-center justify-between border-t border-ink/15 pt-4">
          <span class="font-mono text-[9px] tracking-[0.24em] text-ink-faint">GY · TIME MACHINE / Nº ${String(year).slice(-2)}${String(age).padStart(2, '0')}</span>
          <span class="flex h-6 items-end gap-[3px]" aria-hidden="true">
            ${Array.from({ length: 26 })
              .map((_, index) => `<i class="w-[2px] bg-ink/60" style="height:${4 + ((index * 7 + year) % 20)}px"></i>`)
              .join('')}
          </span>
        </div>
      </div>
    `;
    if (summaryEl) summaryEl.innerHTML = summary;

    /* ---------------- 关键年份 ---------------- */
    const milestones = [
      { age: 0, label: '你出生那年' },
      { age: 7, label: '你上小学那年' },
      { age: 13, label: '你上初中那年' },
      { age: 18, label: '你 18 岁那年' },
    ];

    const milestoneHtml = milestones
      .map(({ age: milestoneAge, label }) => {
        const targetYear = year + milestoneAge;
        if (targetYear > MAX) return '';
        const rowEvents = data.events.filter((event) => event.y === targetYear);
        const event =
          rowEvents.find((item) => item.s === 'china') ?? rowEvents[0] ?? nearest(data.events, targetYear, 2)[0];
        const song = nearestAfter(data.songs, targetYear, 3)[0];
        const movie = nearestAfter(data.movies, targetYear, 3)[0];
        const toyCandidates = data.toys
          .filter((item) => item.y <= targetYear && (item.e ?? item.y + 18) >= targetYear)
          .sort((a, b) => Math.abs(a.y - targetYear) - Math.abs(b.y - targetYear));
        const toy = toyCandidates[Math.min(toyCandidates.length - 1, Math.floor(milestoneAge / 5))] ?? nearest(data.toys, targetYear, 6)[0];
        if (!event && !song && !movie) return '';
        return `
          <article class="relative border-l-[2px] border-ink/20 pl-6 sm:pl-8">
            <span class="absolute -left-[7px] top-1.5 h-3 w-3 rotate-45 border-[1.5px] border-ink bg-vermilion"></span>
            <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <a href="/timeline/${targetYear}/" class="font-display text-4xl leading-none text-ink transition-colors hover:text-vermilion">${targetYear}</a>
              <span class="font-mono text-[10px] tracking-[0.2em] text-ink-faint">${milestoneAge === 0 ? '0 岁' : `${milestoneAge} 岁`} · ${label}</span>
            </div>
            <div class="mt-4 grid gap-3 sm:grid-cols-3">
              ${
                event
                  ? `<a href="/timeline/${event.y}/" class="group block border border-ink/15 bg-cream/70 p-3 transition-colors hover:border-ink hover:bg-cream">
                      <p class="font-mono text-[9px] tracking-[0.2em] ${event.s === 'china' ? 'text-vermilion' : 'text-sky'}">${event.s === 'china' ? '中国' : '世界'} · ${esc(event.c)}</p>
                      <p class="mt-1.5 font-display text-base leading-snug text-ink group-hover:text-vermilion">${esc(event.t)}</p>
                      <p class="mt-1.5 line-clamp-3 text-[12px] leading-6 text-ink-soft">${esc(event.d)}</p>
                    </a>`
                  : ''
              }
              ${
                song
                  ? `<a href="/music/${esc(song.id)}/" class="group block border border-ink/15 bg-cream/70 p-3 transition-colors hover:border-ink hover:bg-cream">
                      <p class="font-mono text-[9px] tracking-[0.2em] text-jade">那年的歌</p>
                      <p class="mt-1.5 font-display text-base leading-snug text-ink group-hover:text-vermilion">《${esc(song.t)}》</p>
                      <p class="mt-1 text-[12px] leading-6 text-ink-soft">${esc(song.a)} · ${song.y}</p>
                      ${song.l ? `<p class="mt-1 line-clamp-2 text-[12px] leading-6 text-ink-faint">「${esc(song.l)}」</p>` : ''}
                    </a>`
                  : ''
              }
              ${
                movie
                  ? `<a href="/movies/${esc(movie.id)}/" class="group block border border-ink/15 bg-cream/70 p-3 transition-colors hover:border-ink hover:bg-cream">
                      <p class="font-mono text-[9px] tracking-[0.2em] text-mustard">那年看的</p>
                      <p class="mt-1.5 font-display text-base leading-snug text-ink group-hover:text-vermilion">《${esc(movie.t)}》</p>
                      <p class="mt-1 text-[12px] leading-6 text-ink-soft">${esc(movie.ty)} · ${movie.y}</p>
                      ${movie.q ? `<p class="mt-1 line-clamp-2 text-[12px] leading-6 text-ink-faint">「${esc(movie.q)}」</p>` : ''}
                    </a>`
                  : ''
              }
            </div>
            ${
              toy
                ? `<p class="mt-3 text-[12px] leading-6 text-ink-faint">那时候在玩：<a href="/toys/${esc(toy.id)}/" class="font-medium text-ink-soft underline decoration-ink/30 underline-offset-4 hover:text-vermilion">${esc(toy.n)}</a>（${esc(toy.c)}）${toy.m ? ` · 「${esc(toy.m)}」` : ''}</p>`
                : ''
            }
          </article>
        `;
      })
      .filter(Boolean)
      .join('');

    if (milestonesEl) {
      milestonesEl.innerHTML =
        milestoneHtml ||
        `<p class="border border-dashed border-ink/30 p-6 text-sm text-ink-faint">收录范围是 ${MIN}—${MAX} 年，再往后就是另一段人生了。</p>`;
    }

    /* ---------------- 歌单 ---------------- */
    const songList = [...teenSongs, ...childhoodSongs].slice(0, 8);
    if (songsEl) {
      songsEl.innerHTML = songList.length
        ? songList
            .map(
              (song) => `
              <li class="border-b border-ink/10 last:border-0">
                <a href="/music/${esc(song.id)}/" class="group flex items-center gap-3 py-3 transition-colors">
                  <span class="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-ink/25 bg-ink text-cream transition-transform duration-300 group-hover:rotate-45">
                    <span class="h-4 w-4 rounded-full bg-vermilion"></span>
                  </span>
                  <span class="min-w-0 flex-1">
                    <span class="flex items-baseline justify-between gap-2">
                      <span class="truncate font-display text-base text-ink group-hover:text-vermilion">《${esc(song.t)}》</span>
                      <span class="shrink-0 font-mono text-[10px] text-ink-faint">${song.y}</span>
                    </span>
                    <span class="mt-0.5 block truncate text-[12px] text-ink-soft">${esc(song.a)} · ${esc(song.r)}</span>
                    ${song.l ? `<span class="mt-0.5 block truncate text-[11px] text-ink-faint">「${esc(song.l)}」</span>` : ''}
                  </span>
                </a>
              </li>`,
            )
            .join('')
        : `<li class="text-sm text-ink-faint">资料暂缺。</li>`;
    }

    /* ---------------- 影视 ---------------- */
    if (moviesEl) {
      moviesEl.innerHTML = movieList.length
        ? movieList
            .map(
              (movie) => `
              <li class="border-b border-ink/10 last:border-0">
                <a href="/movies/${esc(movie.id)}/" class="group flex items-baseline justify-between gap-3 py-3">
                  <span class="min-w-0">
                    <span class="block truncate font-display text-base text-ink group-hover:text-vermilion">《${esc(movie.t)}》</span>
                    <span class="mt-0.5 block font-mono text-[10px] tracking-[0.12em] text-ink-faint">${movie.y} · ${esc(movie.ty)} · ${esc(movie.r)}</span>
                  </span>
                  <span class="shrink-0 font-mono text-[10px] text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-vermilion">→</span>
                </a>
              </li>`,
            )
            .join('')
        : `<li class="text-sm text-ink-faint">资料暂缺。</li>`;
    }

    /* ---------------- 书籍 ---------------- */
    if (booksEl) {
      booksEl.innerHTML = bookList.length
        ? bookList
            .map(
              (book) => `
              <li class="border-b border-ink/10 last:border-0">
                <a href="/books/${esc(book.id)}/" class="group flex items-baseline justify-between gap-3 py-3">
                  <span class="min-w-0">
                    <span class="block truncate font-display text-base text-ink group-hover:text-jade">《${esc(book.t)}》</span>
                    <span class="mt-0.5 block font-mono text-[10px] tracking-[0.12em] text-ink-faint">${book.y} · ${esc(book.a)} · ${esc(book.c)}</span>
                  </span>
                  <span class="shrink-0 font-mono text-[10px] text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-jade">→</span>
                </a>
              </li>`,
            )
            .join('')
        : `<li class="text-sm text-ink-faint">资料暂缺。</li>`;
    }

    /* ---------------- 玩具 ---------------- */
    const toyList = eraToys.slice(0, 8);
    if (toysEl) {
      toysEl.innerHTML = toyList.length
        ? toyList
            .map(
              (toy) => `
              <li>
                <a href="/toys/${esc(toy.id)}/" class="group block h-full border border-ink/15 bg-cream/70 p-3 transition-colors hover:border-ink hover:bg-cream">
                  <span class="flex items-center justify-between gap-2">
                    <span class="font-display text-base text-ink group-hover:text-vermilion">${esc(toy.n)}</span>
                    <span class="font-mono text-[9px] tracking-[0.16em] text-ink-faint">${esc(toy.c)}</span>
                  </span>
                  <span class="mt-1 block line-clamp-2 text-[12px] leading-6 text-ink-soft">${esc(toy.d)}</span>
                  ${toy.m ? `<span class="mt-1 block line-clamp-2 text-[11px] leading-5 text-ink-faint">「${esc(toy.m)}」</span>` : ''}
                </a>
              </li>`,
            )
            .join('')
        : `<li class="text-sm text-ink-faint">资料暂缺。</li>`;
    }

    /* ---------------- 大事 ---------------- */
    const eventList = data.events
      .filter((event) => event.y >= year && event.y <= year + 15)
      .sort((a, b) => a.y - b.y)
      .slice(0, 10);
    if (eventsEl) {
      eventsEl.innerHTML = eventList
        .map(
          (event) => `
          <li class="border-b border-ink/10 last:border-0">
            <a href="/timeline/${event.y}/" class="group flex gap-4 py-3">
              <span class="w-12 shrink-0 font-mono text-[11px] tracking-[0.1em] text-ink-faint group-hover:text-vermilion">${event.y}</span>
              <span class="min-w-0">
                <span class="block font-display text-base leading-snug text-ink group-hover:text-vermilion">${esc(event.t)}</span>
                <span class="mt-0.5 block text-[12px] leading-6 text-ink-soft">${esc(event.d)}</span>
                <span class="mt-1 inline-block font-mono text-[9px] tracking-[0.18em] ${event.s === 'china' ? 'text-vermilion' : 'text-sky'}">${event.s === 'china' ? '中国' : '世界'} · ${esc(event.c)}</span>
              </span>
            </a>
          </li>`,
        )
        .join('');
    }

    if (noteEl) {
      noteEl.textContent = isDemo
        ? `当前展示的是示例：${year} 年出生。输入你的出生年份，重新生成。`
        : `已为你生成 ${year} 年出生的记忆卡。`;
    }

    results.hidden = false;
    if (placeholder) placeholder.hidden = true;
    results.classList.remove('tm-card');
    void results.offsetWidth;
    results.classList.add('tm-card');
    if (input) input.value = String(year);
    if (copyButton) copyButton.dataset.year = String(year);
  }

  function readYear(): number {
    const fromUrl = Number(new URLSearchParams(window.location.search).get('birth'));
    if (fromUrl >= MIN && fromUrl <= MAX) return fromUrl;
    return 1990;
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const raw = Number(input.value.replace(/[^\d]/g, ''));
    const normalized = raw > 0 && raw < 100 ? (raw <= 9 ? 2000 + raw : 1900 + raw) : raw;
    const year = clamp(normalized || 1990, MIN, MAX);
    const url = new URL(window.location.href);
    url.searchParams.set('birth', String(year));
    window.history.replaceState(null, '', url);
    render(year, false);
    results.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  downloadButton?.addEventListener('click', () => {
    if (!latestSnapshot) return;
    const ok = downloadMemoryPoster(latestSnapshot);
    showStatus(ok ? '记忆卡图片已生成并开始下载。' : '当前浏览器暂不支持导出图片。');
  });

  copyButton?.addEventListener('click', async () => {
    if (!latestSnapshot) return;
    const text = [
      '我的流金岁月 · 时光机记忆卡',
      `出生：${latestSnapshot.year} 年｜今年 ${latestSnapshot.age} 岁`,
      latestSnapshot.birthEvent ? `那一年：${latestSnapshot.birthEvent}` : '',
      latestSnapshot.bgm ? `童年 BGM：${latestSnapshot.bgm}` : '',
      latestSnapshot.book ? `青春书单：${latestSnapshot.book}` : '',
      latestSnapshot.movie ? `难忘影视：${latestSnapshot.movie}` : '',
      latestSnapshot.toys.length ? `玩过：${latestSnapshot.toys.slice(0, 3).join(' / ')}` : '',
      '你的呢？#流金岁月时光机',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(text);
      showStatus('已复制，去发给同年代的人吧。');
    } catch {
      showStatus('复制失败，可以手动选中文字。');
    }
  });

  const initial = readYear();
  render(initial, !new URLSearchParams(window.location.search).get('birth'));
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}

export {};
