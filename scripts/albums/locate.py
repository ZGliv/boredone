#!/usr/bin/env python3
"""Fill missing coordinates from Wikidata for listings that name an item.

  python3 -I scripts/albums/locate.py candidates.jsonl coords.json

Sequential, 50 items a request; coords.json is a cache, so a rerun resumes.
"""
import json, os, sys, time, urllib.parse, urllib.request


def main(source, target):
    coords = json.load(open(target)) if os.path.exists(target) else {}
    want = sorted({r["q"] for line in open(source) for r in json.loads(line)["listings"] if "q" in r and "lat" not in r} - coords.keys())
    for start in range(0, len(want), 50):
        ids = want[start:start + 50]
        query = urllib.parse.urlencode({"action": "wbgetentities", "ids": "|".join(ids), "props": "claims", "format": "json", "maxlag": 5})
        request = urllib.request.Request(f"https://www.wikidata.org/w/api.php?{query}", headers={"User-Agent": "city-album-builder/0.1"})
        for attempt in range(5):
            try:
                found = json.load(urllib.request.urlopen(request, timeout=30)).get("entities")
                if found is not None: break
            except OSError: pass
            time.sleep(5 * (attempt + 1))
        else: raise SystemExit("Wikidata is not answering; run again to resume.")
        for item in ids:
            claims = found.get(item, {}).get("claims", {})
            try:
                value = claims["P625"][0]["mainsnak"]["datavalue"]["value"]
                coords[item] = [round(value["latitude"], 6), round(value["longitude"], 6)]
            except (KeyError, IndexError): coords[item] = None
        json.dump(coords, open(target, "w"))
        time.sleep(0.4)
    print(json.dumps({"asked": len(want), "located": sum(v is not None for v in coords.values())}))


if __name__ == "__main__":
    main(*sys.argv[1:3])
