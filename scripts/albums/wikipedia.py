#!/usr/bin/env python3
"""Candidates for big cities the travel guide does not cover: Wikipedia
articles with coordinates near the centre, minus what is plainly not a place
to visit. Same rows as extract.py, so curate.mjs treats them alike.

  python3 -I wikipedia.py <cities.json> <out.jsonl>      (resumes)

cities.json: [{id, name, region, country, lat, lng}]. Text is CC BY-SA 4.0.
"""
import json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

API = "https://en.wikipedia.org/w/api.php?"
SKIP = re.compile(r"\b(constituency|district|ward|suburb|village|town|city|municipality|commune|subdistrict|neighbou?rhood|locality|province|region|department|county|division|station|line|route|highway|expressway|road|interchange|school|college|university|institute|institution|academy|seminary|hospital|clinic|company|corporation|manufacturer|airline|airport|air base|attack|bombing|massacre|fire|battle|siege|disaster|crash|accident|earthquake|riots?|protests?|championships?|tournament|games|season|diocese|archdiocese|embassy|consulate|agency|ministry|bank|newspaper|broadcaster|radio|television|channel|football club|sports club|team|organi[sz]ation|association|prison|power plant|refinery|factory|barracks|people|dynasty|office|skyscraper|hotel|shopping (mall|centre|center)|mall|residential|housing|demolished|former|proposed|planned|unbuilt|defunct)\b", re.I)
KEEP = re.compile(r"\b(museum|temple|mosque|church|cathedral|basilica|synagogue|shrine|monastery|pagoda|palace|fort|fortress|castle|citadel|tomb|mausoleum|monument|memorial|park|garden|zoo|aquarium|market|bazaar|square|plaza|theatre|theater|opera|gallery|library|stadium|arena|beach|lake|hill|mountain|island|waterfall|bridge|tower|gate|walls|ruins|archaeological|heritage|historic|landmark|statue|planetarium|botanical|cemetery|lighthouse|promenade|street)\b", re.I)

def get(params):
    """One request at a time; when asked to wait, waits as long as asked."""
    url = API + urllib.parse.urlencode({"action": "query", "format": "json", "formatversion": 2, "maxlag": 5, **params})
    for _ in range(6):
        wait = 5
        try:
            data = json.load(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "city-album-builder/0.1"}), timeout=30))
            if "error" not in data:
                time.sleep(0.4)
                return data
        except urllib.error.HTTPError as error: wait = int(error.headers.get("retry-after") or 30) + 1
        except OSError: pass
        time.sleep(wait)
    raise RuntimeError("no answer")

def pages(params):
    found, more = {}, {}
    for _ in range(20):
        data = get({**params, **more})
        for page in data.get("query", {}).get("pages", []): found.setdefault(page["title"], {}).update(page)
        if "continue" not in data: break
        more = data["continue"]
    return found

def city(c):
    near = pages({"generator": "geosearch", "ggscoord": f"{c['lat']}|{c['lng']}", "ggsradius": 10000, "ggslimit": 500, "prop": "coordinates|description|pageprops", "ppprop": "wikibase_item", "colimit": "max"})
    good = []
    for title, page in near.items():
        text = page.get("description", "")
        if not page.get("coordinates") or re.match(r"(19|20|18)\d\d ", title): continue
        if (SKIP.search(re.sub(r"\b(in|of|near)\b.*", "", text)) and not KEEP.search(text)) or (SKIP.search(title) and not KEEP.search(title + " " + text)): continue
        good.append(page)
    good = good[:160]
    rows = []
    for page in good:
        at = page["coordinates"][0]
        rows.append({"k": "see", "n": re.sub(r"\s*\([^)]*\)$|, " + re.escape(c["name"]) + "$", "", page["title"]), "d": page.get("description", ""), "lat": round(at["lat"], 5), "lng": round(at["lon"], 5), "q": page.get("pageprops", {}).get("wikibase_item"), "w": page["title"]})
    return {"title": f"{c['name']} ({c['id']})", "source": "wikipedia", "spot": c["id"], "lat": c["lat"], "lng": c["lng"], "in": [c["region"]], "listings": rows}

if __name__ == "__main__":
    todo, out = json.load(open(sys.argv[1])), sys.argv[2]
    have = {json.loads(line)["title"] for line in open(out)} if os.path.exists(out) else set()
    todo = [c for c in todo if f"{c['name']} ({c['id']})" not in have][: int(sys.argv[3]) if len(sys.argv) > 3 else None]
    for c in todo:
        row = city(c)
        with open(out, "a") as f: f.write(json.dumps(row, ensure_ascii=False) + "\n")
    rows = [json.loads(line) for line in open(out)]
    print(len(rows), "cities,", sum(len(r["listings"]) >= 8 for r in rows), "with 8 or more")
