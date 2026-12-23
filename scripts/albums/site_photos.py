#!/usr/bin/env python3
"""Which of the pictures sites.mjs found are photographs worth showing.

Opens each candidate in memory, in the order the site offers them, and keeps
the first that is a photograph: not a logo, a drawing, a banner or a small one.
Nothing is saved but its address. Needs writing.swift built (macOS). Carries on where a stopped run left off.
    python3 scripts/albums/site_photos.py [seconds] [again: also those that did not answer]
node_modules/.cache/site-pages.jsonl -> site-photos.jsonl
"""
import base64, http.client, io, ipaddress, json, pathlib, re, socket, ssl, subprocess, sys, threading, time, urllib.parse, warnings
from concurrent.futures import ThreadPoolExecutor, as_completed
from PIL import Image, ImageChops, ImageStat

CACHE = pathlib.Path(__file__).resolve().parents[2] / "node_modules" / ".cache"
PAGES, OUT = CACHE / "site-pages.jsonl", CACHE / "site-photos.jsonl"
AGENT, MOST = "city-album-builder/0.1", 5_000_000
TEXT = 0.028  # the most of a photo that writing may cover
Image.MAX_IMAGE_PIXELS = 60_000_000
warnings.simplefilter("error", Image.DecompressionBombWarning)
TLS = ssl.create_default_context()


class Pinned(http.client.HTTPSConnection):
    """Connects only to a public address, the one it checked."""
    def connect(self):
        found = socket.getaddrinfo(self.host, 443, type=socket.SOCK_STREAM)
        if not found or not all(ipaddress.ip_address(row[4][0]).is_global for row in found):
            raise ValueError("not a public address")
        self.sock = TLS.wrap_socket(socket.create_connection(found[0][4][:2], self.timeout), server_hostname=self.host)


def fetch(address, turns=3):
    url = urllib.parse.urlsplit(address)
    if url.scheme != "https" or url.username or url.port not in (None, 443) or not url.hostname:
        raise ValueError("not a plain https address")
    link = Pinned(url.hostname, timeout=12)
    try:
        path = urllib.parse.quote(url.path or "/", safe="/%:@!$&'()*+,;=~-._") + (f"?{urllib.parse.quote(url.query, safe='/%:@!$&()*+,;=~-._?')}" if url.query else "")
        link.request("GET", path, headers={"User-Agent": AGENT, "Accept": "image/webp,image/jpeg,image/png"})
        answer = link.getresponse()
        if answer.status in (301, 302, 303, 307, 308) and turns:
            return fetch(urllib.parse.urljoin(address, answer.headers.get("Location", "")), turns - 1)
        if answer.status != 200:
            raise ValueError(f"HTTP {answer.status}")
        # A page may only be shown elsewhere if its server allows that.
        if answer.headers.get("Cross-Origin-Resource-Policy", "").strip().lower() in ("same-origin", "same-site"):
            raise ValueError("kept to its own site")
        data, end = b"", time.monotonic() + 20
        while part := answer.read(65536):
            data += part
            if len(data) > MOST:
                raise ValueError("too heavy")
            if time.monotonic() > end:
                raise ValueError("too slow")
        return data, answer.headers.get("Access-Control-Allow-Origin", "").strip() == "*"
    finally:
        link.close()


def lighter(address, size):
    """The middling copy a WordPress site keeps of a big picture, if it is there."""
    url = urllib.parse.urlsplit(address)
    stem, dot, kind = url.path.rpartition(".")
    if "/wp-content/uploads/" not in url.path or size[0] <= 1024:
        return None
    for width in (1024, 768):
        copy = url._replace(path=f"{stem.removesuffix('-scaled')}-{width}x{round(width * size[1] / size[0])}.{kind}").geturl()
        try:
            data, shared = fetch(copy)
            if Image.open(io.BytesIO(data)).size[0] == width:
                return copy, data, shared
        except Exception:
            pass
    return None


class Stopped(Exception):
    pass


class Reader:
    """writing.swift, kept open: how much of a picture is text."""
    def __init__(self):
        self.lock, self.run = threading.Lock(), subprocess.Popen([CACHE / "writing"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

    def __call__(self, image):
        data = io.BytesIO()
        image.save(data, "JPEG", quality=85)
        with self.lock:
            try:
                self.run.stdin.write(base64.b64encode(data.getvalue()).decode() + "\n")
                self.run.stdin.flush()
                return float(self.run.stdout.readline())
            except (OSError, ValueError) as error:
                raise Stopped("writing.swift stopped") from error


def judge(data, writing):
    """What is wrong with it as a photo of a place ("" when nothing is), and its look."""
    image = Image.open(io.BytesIO(data))
    if image.format not in ("JPEG", "PNG", "WEBP"):
        return "format", ""
    width, height = image.size
    if width < 400 or height < 220 or not 0.55 <= width / height <= 2.8:
        return "size", ""
    image.draft("RGB", (900, 900))
    if image.mode in ("RGBA", "LA", "PA") or "transparency" in image.info:
        if ImageStat.Stat(image.convert("RGBA").getchannel("A").resize((64, 64))).mean[0] < 250:
            return "see-through", ""
    image = image.convert("RGB")
    small = image.resize((160, 120))
    grey = small.convert("L")
    # Logos and drawings: few tones, one colour over much of it, or areas where nothing changes.
    if grey.entropy() < 6.4:
        return "few tones", ""
    if max(n for n, _ in small.quantize(64, dither=Image.Dither.NONE).convert("RGB").getcolors(19200)) / 19200 > 0.24:
        return "flat", ""
    if sum(ImageChops.difference(grey.crop((0, 0, 159, 120)), grey.crop((1, 0, 160, 120))).histogram()[:2]) / (159 * 120) > 0.58:
        return "drawn", ""
    # An advert is a photo with words over it.
    image.thumbnail((900, 900))
    if writing(image) > TEXT:
        return "words", ""
    tiny = grey.resize((9, 8)).tobytes()
    look = sum((tiny[r * 9 + c] > tiny[r * 9 + c + 1]) << (r * 8 + c) for r in range(8) for c in range(8))
    return "", f"{look:016x}"


def check(row, writing):
    why = []
    for address in row["from"][:4]:
        try:
            data, shared = fetch(address)
            wrong, look = judge(data, writing)
            if not wrong and len(data) > 250_000 and (copy := lighter(address, Image.open(io.BytesIO(data)).size)):
                address, data, shared = copy
        except Stopped:
            raise
        except Exception as error:  # Whatever it is, this picture is not one to use.
            wrong, look = str(error)[:40] or type(error).__name__, ""
        if not wrong:
            return {"u": row["u"], "n": row["n"], "k": row["k"], "photo": [address, 1] if shared else [address], "look": look, "bytes": len(data)}
        why.append(wrong)
    return {"u": row["u"], "n": row["n"], "k": row["k"], "no": why}


def main():
    again, seconds = "again" in sys.argv, [a for a in sys.argv[1:] if a != "again"]
    end = time.monotonic() + (float(seconds[0]) if seconds else 1e9)
    late = lambda row: any(re.search(r"timed out|too slow|reset|HTTP (429|5\d\d)|nodename|unreachable", why) for why in row.get("no", []))
    done = {row["u"] for row in map(json.loads, OUT.open()) if not (again and late(row))} if OUT.exists() else set()
    rows = [row for row in map(json.loads, PAGES.open()) if row.get("from") and row["u"] not in done]
    print(len(rows), "to look at", flush=True)
    kept = seen = 0
    writing = Reader()
    with OUT.open("a") as out, ThreadPoolExecutor(40) as pool:
        for job in as_completed([pool.submit(check, row, writing) for row in rows]):
            if job.cancelled():
                continue
            result = job.result()
            out.write(json.dumps(result, ensure_ascii=False) + "\n")
            seen += 1
            kept += "photo" in result
            if seen % 250 == 0:
                out.flush()
                print(seen, "looked at,", kept, "photos", flush=True)
            if time.monotonic() > end:
                pool.shutdown(wait=False, cancel_futures=True)
    print("done:", seen, "looked at,", kept, "photos")


if __name__ == "__main__":
    main()
