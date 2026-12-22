#!/usr/bin/env python3
"""Wikivoyage dump -> candidate places per city (JSON lines).

  python3 -I scripts/albums/extract.py enwikivoyage-latest-pages-articles.xml.bz2 candidates.jsonl

One line per city: {title, lat, lng, in: [region, ..., country, ...], listings}.
District pages ("Tokyo/Shibuya", "Manhattan/Midtown") roll up into the nearest
city above them. No network, no AI.
"""
import bz2, json, re, sys
import xml.etree.ElementTree as ET
from collections import defaultdict

KINDS = ("see", "do", "eat", "drink")
CITY = re.compile(r"\{\{\s*(outline|usable|guide|star)(huge)?city\s*(\||\}\})", re.I)
DISTRICT = re.compile(r"\{\{\s*(outline|usable|guide|star)district\s*(\||\}\})", re.I)
COUNTRY = re.compile(r"\{\{\s*(outline|usable|guide|star)country\s*(\||\}\})", re.I)
LISTING = re.compile(r"\{\{\s*(see|do|eat|drink|listing)\s*(?=\||\n)", re.I)
GEO = re.compile(r"\{\{\s*geo\s*\|\s*(-?[\d.]+)\s*\|\s*(-?[\d.]+)", re.I)
PART = re.compile(r"\{\{\s*(?:ispartof|isin)\s*\|\s*([^}|]+)", re.I)
CLOSED = re.compile(r"permanently closed|has closed|now closed|closed down|defunct|no longer (?:open|exists)|demolished|temporarily closed|closed for renovation", re.I)
MIN_LISTINGS = 12


def plain(text):
    text = re.sub(r"<!--.*?-->|<ref\b[^>]*>.*?</ref>|<ref[^>]*/>|<[^>]*>", "", text or "", flags=re.S)
    text = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]+)\]\]", r"\1", text)
    text = re.sub(r"\[https?://\S+\s+([^\]]+)\]", r"\1", text)
    for _ in range(3):
        text = re.sub(r"\{\{[^{}]*\}\}", "", text)
    text = text.replace("&nbsp;", " ").replace("&amp;", "&").replace("&ndash;", "–").replace("&mdash;", "—")
    return re.sub(r"\s+", " ", re.sub(r"'{2,}", "", text)).strip()


def body_end(text, start):
    """Index of the '}}' closing the template opened at start, or -1."""
    depth, i = 1, start
    while i < len(text) - 1:
        pair = text[i:i + 2]
        if pair == "{{": depth += 1; i += 2
        elif pair == "}}":
            depth -= 1
            if not depth: return i
            i += 2
        else: i += 1
    return -1


def fields(body):
    out, depth, links, start, parts, i = {}, 0, 0, 0, [], 0
    while i < len(body):
        pair = body[i:i + 2]
        if pair == "{{": depth += 1; i += 2; continue
        if pair == "}}": depth -= 1; i += 2; continue
        if pair == "[[": links += 1; i += 2; continue
        if pair == "]]": links -= 1; i += 2; continue
        if body[i] == "|" and depth <= 0 and links <= 0: parts.append(body[start:i]); start = i + 1
        i += 1
    parts.append(body[start:])
    for part in parts:
        key, eq, value = part.partition("=")
        if eq: out[key.strip().lower()] = value.strip()
    return out


def number(value, limit):
    try: n = float(value)
    except (TypeError, ValueError): return None
    return round(n, 6) if abs(n) <= limit else None


def listings(text):
    rows = []
    for match in LISTING.finditer(text):
        end = body_end(text, match.end())
        if end < 0: continue
        f = fields(text[match.end():end])
        kind = (f.get("type") or "").lower() if match[1].lower() == "listing" else match[1].lower()
        name, about = plain(f.get("name")), plain(f.get("content") or f.get("description"))
        if kind not in KINDS or not name or len(name) > 120 or CLOSED.search(about + " " + name): continue
        row = {"k": kind, "n": name, "d": about[:300]}
        lat, lng = number(f.get("lat"), 85), number(f.get("long") or f.get("lon"), 180)
        if lat is not None and lng is not None and (lat or lng): row.update(lat=lat, lng=lng)
        address, url = plain(f.get("address"))[:160], (f.get("url") or "").strip()
        if address: row["a"] = address
        if re.match(r"https?://\S+$", url) and len(url) < 300: row["u"] = url
        if re.match(r"Q\d+$", f.get("wikidata") or ""): row["q"] = f["wikidata"]
        image = plain(f.get("image"))
        if image: row["i"] = re.sub(r"^(File|Image):", "", image)[:200]
        rows.append(row)
    return rows


def middle(values):
    return sorted(values)[len(values) // 2]


def main(source, target):
    cities, others, districts, parents = {}, {}, {}, {}
    with bz2.open(source, "rb") as stream:
        context = ET.iterparse(stream, events=("start", "end"))
        _, root = next(context)
        for event, node in context:
            if event != "end" or not node.tag.endswith("}page"): continue
            ns = node.tag[:-4]
            if node.findtext(ns + "ns") == "0" and node.find(ns + "redirect") is None:
                title = node.findtext(ns + "title")
                revision = node.find(ns + "revision")
                text = revision.findtext(ns + "text") or ""
                part, geo = PART.search(text), GEO.search(text)
                if part: parents[title] = part[1].strip().replace("_", " ")
                page = {"title": title, "rev": revision.findtext(ns + "id"), "lat": number(geo[1], 85) if geo else None, "lng": number(geo[2], 180) if geo else None, "listings": listings(text)}
                if "/" in title or DISTRICT.search(text): districts[title] = page
                elif CITY.search(text): cities[title] = page
                elif COUNTRY.search(text): others[title] = page
            root.clear()
    # City-states (Singapore, Hong Kong) are country pages with district pages.
    for title in {t.split("/")[0] for t in districts if "/" in t}:
        if title not in cities and title in others: cities[title] = others[title]
    rolled = defaultdict(list)
    for title, page in districts.items():
        at, hops = title, 0
        while at not in cities and at in parents and hops < 6: at, hops = parents[at], hops + 1
        if at not in cities: at = title.split("/")[0]
        rolled[at] += page["listings"]
    # A borough with its own city page (Manhattan) belongs to its city.
    boroughs = {t for t in cities if parents.get(t) in cities}
    for title in boroughs:
        rolled[parents[title]] += cities[title]["listings"] + rolled[title]
    kept = 0
    with open(target, "w") as out:
        for title, city in sorted(cities.items()):
            if title in boroughs: continue
            seen, rows = set(), []
            for row in city["listings"] + rolled.get(title, []):
                key = re.sub(r"\W", "", row["n"].lower())
                if key and key not in seen: seen.add(key); rows.append(row)
            located = [r for r in rows if "lat" in r]
            # The article's own point can sit far from the sights (Rio's is 28 km
            # out), so the centre is the middle of the places themselves.
            if len(located) >= 5: city["lat"], city["lng"] = middle([r["lat"] for r in located]), middle([r["lng"] for r in located])
            if len(rows) < MIN_LISTINGS or city["lat"] is None: continue
            chain, at = [], title
            while at in parents and len(chain) < 8 and parents[at] not in chain: at = parents[at]; chain.append(at)
            out.write(json.dumps({**city, "in": chain, "listings": rows}, ensure_ascii=False) + "\n")
            kept += 1
    print(json.dumps({"cityArticles": len(cities), "kept": kept}))


if __name__ == "__main__":
    main(*sys.argv[1:3])
