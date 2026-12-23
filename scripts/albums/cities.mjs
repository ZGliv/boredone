// Every city's file at once. Opening thousands of files one by one can take an
// hour on a busy Mac, so those that stand as git has them come out in one go,
// and only the changed ones are opened, many at a time. -> read(path) gives a file's text, or
// null; keep(path, text) writes it if that is news.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const DIR = new URL("../../public/albums/", import.meta.url);
export async function cityFiles() {
  const git = (args, input) => execFileSync("git", args, { cwd: fileURLToPath(DIR), input, maxBuffer: 1e9 });
  const changed = new Set(git(["diff-files", "-z", "--name-only", "--relative", "."]).toString().split("\0").filter(Boolean));
  const kept = git(["ls-files", "-z", "--stage", "."]).toString().split("\0").filter(Boolean).map((row) => { const [about, path] = row.split("\t"); return [path, about.split(" ")[1]]; }).filter(([path]) => !changed.has(path));
  const all = git(["cat-file", "--batch"], kept.map(([, id]) => id).join("\n")), texts = new Map();
  let at = 0;
  for (const [path] of kept) {
    const start = all.indexOf(10, at) + 1, size = Number(all.subarray(at, start).toString().split(" ")[2]);
    texts.set(path, all.subarray(start, start + size).toString()); at = start + size + 1;
  }
  const fresh = git(["ls-files", "-z", "--others", "."]).toString().split("\0").filter(Boolean);
  await Promise.all([...changed, ...fresh].map(async (path) => texts.set(path, await readFile(new URL(path, DIR), "utf8").catch(() => null))));
  const read = (path) => texts.get(path) ?? null;
  const keep = (path, text) => { if (read(path) === text) return false; writeFileSync(new URL(path, DIR), text); texts.set(path, text); return true; };
  return { read, keep };
}
