#!/usr/bin/env python3
"""
从中文维基百科（CC BY-SA 4.0）采集 1980–2009 年真实年代档案，
清洗并转换为简体中文后，生成按分类与按年份分片的静态 JSON，供「万卷档案馆」分页与检索使用。

输出：
  - public/data/archive/meta.json
  - public/data/archive/by-cat/<cat>.json
  - public/data/archive/by-year/<year>.json
  - src/data/archiveStats.ts
"""

from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

import zhconv

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "data" / "archive"
STATS_TS = ROOT / "src" / "data" / "archiveStats.ts"

YEARS = list(range(1980, 2010))
UA = "GoldenYearsTimeMachine/1.0 (https://github.com/mobiuslearning/mobius.goldenyears)"

# (category_key, wiki_category_template, sub_tag)
CATEGORY_SPECS: list[tuple[str, str, str]] = [
    ("movie", "Category:{y}年電影作品", "电影"),
    ("tv", "Category:{y}年電視劇集", "剧集"),
    ("music", "Category:{y}年音樂專輯", "专辑"),
    ("music", "Category:{y}年单曲", "单曲"),
    ("music", "Category:{y}年歌曲", "歌曲"),
    ("anime", "Category:{y}年動畫作品", "动画"),
    ("anime", "Category:{y}年漫画", "漫画"),
    ("game", "Category:{y}年电子游戏", "游戏"),
    ("book", "Category:{y}年小說", "小说"),
    ("book", "Category:{y}年書籍", "书籍"),
]

SKIP_TITLE_RE = re.compile(
    r"(列表$|奖项$|奖$|提名$|票房$|目录$|模板:|分类:|Category:|Wikipedia:|第\d+届|奥斯卡|金像奖|金马奖|金曲奖|艾美奖)"
)
DISAMBIG_RE = re.compile(r"\s*[（(][^()（）]{1,24}[)）]\s*$")


def wiki_api(params: dict[str, str | int], retries: int = 4) -> dict:
    params = dict(params)
    params["format"] = "json"
    url = "https://zh.wikipedia.org/w/api.php?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as err:
            if err.code in (429, 500, 502, 503, 504):
                wait = 1.5 * (attempt + 1)
                time.sleep(wait)
                continue
            raise
        except Exception:
            if attempt < retries - 1:
                time.sleep(1.5 * (attempt + 1))
                continue
            raise
    return {}


def fetch_category_members(cmtitle: str, limit: int = 500) -> list[str]:
    titles: list[str] = []
    cmcontinue: str | None = None
    while len(titles) < limit:
        params: dict[str, str | int] = {
            "action": "query",
            "list": "categorymembers",
            "cmtitle": cmtitle,
            "cmnamespace": 0,
            "cmlimit": min(500, limit - len(titles)),
        }
        if cmcontinue:
            params["cmcontinue"] = cmcontinue
        data = wiki_api(params)
        members = data.get("query", {}).get("categorymembers", [])
        for m in members:
            titles.append(m["title"])
        cmcontinue = data.get("continue", {}).get("cmcontinue")
        if not cmcontinue:
            break
        time.sleep(0.2)
    return titles


def clean_wikitext_line(text: str) -> str:
    # Remove <ref>...</ref> and self-closing <ref .../>
    text = re.sub(r"<ref[^>]*>.*?</ref>", "", text, flags=re.S)
    text = re.sub(r"<ref[^/>]*/>", "", text)
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    # Replace [[link|label]] -> label, [[link]] -> link
    text = re.sub(r"\[\[[^\]|]+\|([^\]]+)\]\]", r"\1", text)
    text = re.sub(r"\[\[([^\]]+)\]\]", r"\1", text)
    # Remove templates {{...}} (up to 2 nested levels)
    for _ in range(3):
        text = re.sub(r"\{\{[^{}]*\}\}", "", text)
    text = re.sub(r"<[^>]+>", "", text)
    text = text.replace("'''", "").replace("''", "")
    text = re.sub(r"\s+", " ", text).strip(" *—–-:：;；")
    return zhconv.convert(text, "zh-cn")


def parse_year_events(wikitext: str, year: int, scope_tag: str) -> list[dict]:
    events: list[dict] = []
    in_events = False
    current_month = ""

    for raw_line in wikitext.splitlines():
        line = raw_line.strip()
        # Detect top-level section headers
        h2 = re.match(r"^==\s*([^=]+?)\s*==$", line)
        if h2:
            sec = zhconv.convert(h2.group(1), "zh-cn")
            if any(k in sec for k in ("大事记", "大事記", "主要事件", "时间线")):
                in_events = True
                current_month = ""
            else:
                in_events = False
            continue

        if not in_events:
            continue

        h3 = re.match(r"^===\s*([^=]+?)\s*===$", line)
        if h3:
            m = re.search(r"(\d{1,2})月", h3.group(1))
            if m:
                current_month = f"{int(m.group(1)):02d}月"
            continue

        if not line.startswith("*"):
            continue

        # Extract date if present at start like * [[1月1日]]：... or * 1月1日：...
        cleaned = clean_wikitext_line(line)
        if len(cleaned) < 12 or len(cleaned) > 180:
            continue
        if cleaned.startswith(("参见", "详见", "注：", "参考")):
            continue

        date_str = current_month
        dm = re.match(r"^(\d{1,2})月(\d{1,2})日[：:、，,\s\-—]*(.+)$", cleaned)
        if dm:
            date_str = f"{int(dm.group(1)):02d}-{int(dm.group(2)):02d}"
            cleaned = dm.group(3).lstrip("，,、：:。；;—–- ").strip()
        else:
            dm2 = re.match(r"^(\d{1,2})月[：:、，,\s\-—]*(.+)$", cleaned)
            if dm2:
                date_str = f"{int(dm2.group(1)):02d}月"
                cleaned = dm2.group(2).lstrip("，,、：:。；;—–- ").strip()

        if len(cleaned) < 10:
            continue

        tag = f"{scope_tag} · {date_str}" if date_str else scope_tag
        events.append({
            "t": cleaned,
            "y": year,
            "c": "event",
            "d": tag,
            "w": f"{year}年" if scope_tag == "世界" else f"{year}年中国大陆",
        })
    return events


def fetch_all_events() -> list[dict]:
    all_events: list[dict] = []
    # Batch fetch 1980年..2009年 and 1980年中国大陆..2009年中国大陆
    page_specs = [(f"{y}年", y, "世界") for y in YEARS] + [
        (f"{y}年中国大陆", y, "中国") for y in YEARS
    ]
    batch_size = 15
    for i in range(0, len(page_specs), batch_size):
        batch = page_specs[i : i + batch_size]
        titles_param = "|".join(p[0] for p in batch)
        data = wiki_api({
            "action": "query",
            "prop": "revisions",
            "rvprop": "content",
            "rvslots": "main",
            "redirects": 1,
            "titles": titles_param,
        })
        pages = data.get("query", {}).get("pages", {})
        # Map normalized/redirected titles back
        redirects = {
            r["to"]: r["from"] for r in data.get("query", {}).get("redirects", [])
        }
        norm = {
            n["to"]: n["from"] for n in data.get("query", {}).get("normalized", [])
        }
        spec_map = {p[0]: (p[1], p[2]) for p in batch}

        for page in pages.values():
            if "missing" in page:
                continue
            title = page.get("title", "")
            orig = redirects.get(title, title)
            orig = norm.get(orig, orig)
            if orig not in spec_map:
                # Try matching year by regex
                ym = re.match(r"^(\d{4})年(.*)", zhconv.convert(title, "zh-cn"))
                if not ym:
                    continue
                y = int(ym.group(1))
                scope = "中国" if "中国" in ym.group(2) else "世界"
            else:
                y, scope = spec_map[orig]
            revs = page.get("revisions", [])
            if not revs:
                continue
            wt = revs[0].get("slots", {}).get("main", {}).get("*", "")
            if wt:
                all_events.extend(parse_year_events(wt, y, scope))
        time.sleep(0.25)
    return all_events


def main() -> None:
    print("1/3 采集 1980–2009 年度历史大事件…", flush=True)
    records: list[dict] = []
    seen: set[tuple[str, int, str]] = set()

    events = fetch_all_events()
    for ev in events:
        key = ("event", ev["y"], ev["t"][:28])
        if key in seen:
            continue
        seen.add(key)
        records.append(ev)
    print(f"   -> 历史大事件：{len(records)} 条", flush=True)

    print("2/3 采集 1980–2009 电影 / 剧集 / 音乐 / 动画漫画 / 游戏 / 书籍…", flush=True)
    cat_counts: dict[str, int] = defaultdict(int)
    cat_counts["event"] = len(records)

    for idx, (cat_key, tpl, sub_tag) in enumerate(CATEGORY_SPECS, 1):
        added = 0
        for y in YEARS:
            cmtitle = tpl.format(y=y)
            try:
                raw_titles = fetch_category_members(cmtitle, limit=500)
            except Exception as exc:
                print(f"   [warn] {cmtitle} failed: {exc}", flush=True)
                time.sleep(1.0)
                continue

            for raw in raw_titles:
                if SKIP_TITLE_RE.search(raw):
                    continue
                simp_full = zhconv.convert(raw, "zh-cn").strip()
                display = DISAMBIG_RE.sub("", simp_full).strip()
                if not display or len(display) > 80:
                    continue
                dedupe_key = (cat_key, y, display.lower())
                if dedupe_key in seen:
                    continue
                seen.add(dedupe_key)
                rec: dict = {
                    "t": display,
                    "y": y,
                    "c": cat_key,
                    "d": sub_tag,
                }
                if raw != display:
                    rec["w"] = raw
                records.append(rec)
                cat_counts[cat_key] += 1
                added += 1
            time.sleep(0.18)
        print(f"   [{idx}/{len(CATEGORY_SPECS)}] {cat_key} ({sub_tag}): +{added} 条", flush=True)

    print(f"3/3 写入分片 JSON（总计 {len(records)} 条）…", flush=True)
    by_cat_dir = OUT_DIR / "by-cat"
    by_year_dir = OUT_DIR / "by-year"
    by_cat_dir.mkdir(parents=True, exist_ok=True)
    by_year_dir.mkdir(parents=True, exist_ok=True)

    by_cat: dict[str, list[dict]] = defaultdict(list)
    by_year: dict[int, list[dict]] = defaultdict(list)

    for rec in records:
        cat_item: dict = {"t": rec["t"], "y": rec["y"], "d": rec["d"]}
        if "w" in rec:
            cat_item["w"] = rec["w"]
        by_cat[rec["c"]].append(cat_item)

        year_item: dict = {"t": rec["t"], "c": rec["c"], "d": rec["d"]}
        if "w" in rec:
            year_item["w"] = rec["w"]
        by_year[rec["y"]].append(year_item)

    for cat_key, items in by_cat.items():
        items.sort(key=lambda x: (x["y"], x["t"]))
        (by_cat_dir / f"{cat_key}.json").write_text(
            json.dumps(items, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )

    year_counts: dict[str, int] = {}
    for y in YEARS:
        items = by_year.get(y, [])
        items.sort(key=lambda x: (x["c"], x["t"]))
        year_counts[str(y)] = len(items)
        (by_year_dir / f"{y}.json").write_text(
            json.dumps(items, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )

    meta = {
        "total": len(records),
        "years": [YEARS[0], YEARS[-1]],
        "categories": dict(cat_counts),
        "yearCounts": year_counts,
        "source": "中文维基百科（CC BY-SA 4.0）",
    }
    (OUT_DIR / "meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    ts_content = (
        "/** 由 scripts/fetch-wiki-archive.py 自动生成的万卷档案馆统计 */\n"
        f"export const archiveStats = {json.dumps(meta, ensure_ascii=False, indent=2)} as const;\n"
    )
    STATS_TS.write_text(ts_content, encoding="utf-8")

    print("完成！统计：", json.dumps(meta["categories"], ensure_ascii=False))
    print(f"总计：{meta['total']} 条真实中文 1980–2009 档案")


if __name__ == "__main__":
    main()
