#!/usr/bin/env node
// Render component proposals and check text contrast, small thin text on vivid fills, horizontal
// overflow and mobile button height. Saves a screenshot of every page at every width.
//
// Run it in a project that has Playwright (`@playwright/test` or `playwright`):
//   node <skill>/scripts/check-render.mjs <output-dir> <url-or-html-file>...
//   WIDTHS=360,390,1200  widths to check (default 390,1200)
//   CHANNEL=chrome       use an installed browser instead of Playwright's own Chromium
//
// Exit codes: 0 no findings, 1 findings, 2 wrong usage or no Playwright. Text on gradients or images is listed
// for manual review and does not fail. Overlapping text and motion are not judged: look at the screenshots.

import { existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [out, ...targets] = process.argv.slice(2);
if (!out || targets.length === 0) {
  console.error("Usage: check-render.mjs <output-dir> <url-or-html-file>...");
  process.exit(2);
}
const load = createRequire(resolve("package.json"));
const playwright = ["@playwright/test", "playwright"].reduce((found, name) => {
  if (found) return found;
  try {
    return load(name);
  } catch {
    return null;
  }
}, null);
if (!playwright) {
  console.error("Playwright not found. Run this in a project that has it installed.");
  process.exit(2);
}
const widths = (process.env.WIDTHS ?? "390,1200").split(",").map(Number);
mkdirSync(out, { recursive: true });

function inspect() {
  const problems = new Set();
  const manual = new Set();
  const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (css) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = css;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (top, bottom) => [0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3]));
  const luminance = (c) => {
    const [r, g, b] = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const background = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.backgroundImage !== "none") return null;
      const c = rgba(s.backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] === 1) break;
    }
    return layers.reverse().reduce((base, layer) => over(layer, base), [255, 255, 255]);
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return false;
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.visibility === "hidden" || Number(s.opacity) < 0.05) return false;
    }
    return true;
  };

  if (document.documentElement.scrollWidth > innerWidth) {
    problems.add(`horizontal overflow: ${document.documentElement.scrollWidth} > ${innerWidth}`);
  }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let count = 0;
  while (walker.nextNode()) {
    const text = walker.currentNode.textContent.trim();
    const el = walker.currentNode.parentElement;
    if (!text || el.closest("script,style,svg") || !visible(el)) continue;
    count += 1;
    const label = `"${text.slice(0, 24)}"`;
    const style = getComputedStyle(el);
    const size = parseFloat(style.fontSize);
    const weight = Number(style.fontWeight);
    const bg = background(el);
    if (!bg) {
      manual.add(`${label} is on a gradient or an image`);
      continue;
    }
    const [a, b] = [luminance(over(rgba(style.color), bg)), luminance(bg)].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05);
    const need = size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5;
    if (ratio < need) problems.add(`${label} contrast ${ratio.toFixed(2)}, needs ${need}`);
    // On a vivid fill, small thin text is hard to read even when the ratio passes.
    if (Math.max(...bg) - Math.min(...bg) > 90 && size < 16 && weight < 600) {
      problems.add(`${label} is only ${size}px at weight ${weight} on a vivid fill; make it larger or heavier`);
    }
  }
  if (count === 0) problems.add("no text found; the page may not have rendered");
  if (innerWidth < 768) {
    const small = [...document.querySelectorAll("button")].filter(
      (el) => visible(el) && el.getBoundingClientRect().height < 43.5,
    );
    if (small.length) {
      const names = small.slice(0, 5).map((el) => (el.ariaLabel || el.innerText || "").trim().replace(/\s+/g, " ").slice(0, 24));
      problems.add(`${small.length} button(s) shorter than 44px: ${names.join(", ")}${small.length > 5 ? ", ..." : ""}`);
    }
  }
  return { problems: [...problems], manual: [...manual] };
}

const browser = await playwright.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
let failed = false;
const jobs = targets.flatMap((target) => widths.map((width) => ({ target, width })));
async function work() {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const { target, width } = job;
    const url = existsSync(target) ? pathToFileURL(resolve(target)).href : target;
    const name = basename(new URL(url).pathname).replace(/(\.dc)?\.html$/, "") || "index";
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(`page error: ${error.message}`));
    try {
      await page.goto(url);
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(900);
      const { problems, manual } = await page.evaluate(inspect);
      problems.push(...errors);
      await page.screenshot({ path: resolve(out, `${name}-${width}.png`), fullPage: true });
      failed ||= problems.length > 0;
      console.log(`${problems.length ? "FAIL" : "ok  "} ${name} ${width}`);
      for (const p of problems) console.log(`    ${p}`);
      for (const m of manual) console.log(`    look at: ${m}`);
    } catch (error) {
      failed = true;
      console.log(`FAIL ${name} ${width}\n    ${error.message.split("\n")[0]}`);
    } finally {
      await page.close();
    }
  }
}
await Promise.all(Array.from({ length: 4 }, work));
await browser.close();
process.exit(failed ? 1 : 0);
