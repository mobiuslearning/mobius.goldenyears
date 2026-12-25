import type { APIRoute } from 'astro';
import { allEvents, eventYearList } from '../data/events';
import { songs } from '../data/culture/music';
import { books } from '../data/culture/books';
import { movies } from '../data/culture/movies';
import { toys } from '../data/nostalgia/toys';
import { imageGalleryIps } from '../data/imageGallery';

export interface SearchEntry {
  t: string; // title
  s: string; // subtitle / meta
  k: 'year' | 'event' | 'music' | 'book' | 'movie' | 'toy' | 'gallery';
  u: string; // url
  y?: number; // year
  q?: string; // extra searchable keywords (aliases, lyrics, quotes, characters)
}

export const GET: APIRoute = () => {
  const entries: SearchEntry[] = [];

  for (const year of eventYearList) {
    const yearEvents = allEvents.filter((e) => e.year === year);
    const top = yearEvents.find((e) => e.highlight) ?? yearEvents[0];
    entries.push({
      t: `${year} 年`,
      s: top ? `年度档案 · ${top.title}` : '年度档案',
      k: 'year',
      u: `/timeline/${year}/`,
      y: year,
      q: `${year}年 ${yearEvents.map((e) => e.title).join(' ')}`,
    });
  }

  for (const song of songs) {
    entries.push({
      t: song.title,
      s: `${song.artist} · ${song.year} · ${song.region}`,
      k: 'music',
      u: `/music/${song.id}/`,
      y: song.year,
      q: [song.album, song.genre, song.lyric].filter(Boolean).join(' '),
    });
  }

  for (const book of books) {
    entries.push({
      t: book.title,
      s: `${book.author} · ${book.year} · ${book.category}`,
      k: 'book',
      u: `/books/${book.id}/`,
      y: book.year,
      q: [book.country, book.quote].filter(Boolean).join(' '),
    });
  }

  for (const movie of movies) {
    entries.push({
      t: movie.title,
      s: `${movie.year} · ${movie.type} · ${movie.region}`,
      k: 'movie',
      u: `/movies/${movie.id}/`,
      y: movie.year,
      q: [movie.director, movie.quote, movie.themeSong].filter(Boolean).join(' '),
    });
  }

  for (const toy of toys) {
    entries.push({
      t: toy.name,
      s: `${toy.yearStart} 年前后 · ${toy.category}`,
      k: 'toy',
      u: `/toys/${toy.id}/`,
      y: toy.yearStart,
      q: [...(toy.aliases ?? []), toy.memory].filter(Boolean).join(' '),
    });
  }

  for (const ip of imageGalleryIps) {
    const chars = ip.images
      .slice(0, 4)
      .map((img) => img.alt)
      .join(' ');
    entries.push({
      t: ip.ip,
      s: `影像馆 · ${ip.category} · ${ip.count} 张角色影像`,
      k: 'gallery',
      u: `/gallery/${ip.id}/`,
      y: ip.years[0] ? Number(ip.years[0]) || undefined : undefined,
      q: `${ip.years.join(' ')} ${chars}`.trim(),
    });
  }

  for (const event of allEvents) {
    entries.push({
      t: event.title,
      s: `${event.year} · ${event.scope === 'china' ? '中国' : '世界'} · ${event.category}`,
      k: 'event',
      u: `/timeline/${event.year}/`,
      y: event.year,
      q: event.description.slice(0, 80),
    });
  }

  return new Response(JSON.stringify(entries), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
