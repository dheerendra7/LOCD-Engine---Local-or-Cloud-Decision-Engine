import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("public platform cards expose matching accessible walkthrough routes", async () => {
  const html = await readFile(path.join(root, "index.html"), "utf8");
  const script = await readFile(path.join(root, "home-demos.js"), "utf8");
  const cardIds = [...html.matchAll(/data-demo-open="([a-z-]+)"/g)].map(match => match[1]);
  const demoIds = [...script.matchAll(/\bid:\s*"([a-z-]+)"/g)].map(match => match[1]);
  assert.equal(cardIds.length, 5);
  assert.equal(new Set(cardIds).size, 5);
  for (const id of cardIds) {
    assert.ok(demoIds.includes(id), "walkthrough definition missing for " + id);
    assert.ok(html.includes('aria-label="Open ' + id.replace(/-/g, " ") + ' walkthrough"'));
  }
});

test("walkthrough page has a modal shell, history navigation and keyboard support", async () => {
  const html = await readFile(path.join(root, "index.html"), "utf8");
  const script = await readFile(path.join(root, "home-demos.js"), "utf8");
  assert.match(html, /id="home-demo-page"[^>]*role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /id="home-demo-content"/);
  assert.match(script, /addEventListener\("popstate", syncFromUrl\)/);
  assert.match(script, /event\.key === "Escape"/);
  assert.match(script, /event\.key !== "Tab"/);
  assert.match(script, /data-demo-console/);
});

test("mac-style preview controls are real buttons with close, minimize and maximize behaviour", async () => {
  const html = await readFile(path.join(root, "index.html"), "utf8");
  const script = await readFile(path.join(root, "home-demos.js"), "utf8");
  const css = await readFile(path.join(root, "home-demos.css"), "utf8");
  for (const action of ["close", "minimize", "maximize"]) {
    assert.ok(html.includes('data-preview-window-action="' + action + '"'));
    assert.ok(script.includes('action === "' + action + '"'), "missing action handler: " + action);
  }
  assert.match(html, /id="lm-preview-reopen"/);
  assert.match(css, /\.lm-window-controls\s+\.lm-window-close\s*\{\s*background:#ff6058/);
  assert.match(css, /\.lm-window-controls\s+\.lm-window-minimize\s*\{\s*background:#ffbd2e/);
  assert.match(css, /\.lm-window-controls\s+\.lm-window-maximize\s*\{\s*background:#28c840/);
});

test("examples are labelled and are never automatically submitted", async () => {
  const script = await readFile(path.join(root, "home-demos.js"), "utf8");
  assert.match(script, /Example request only/);
  assert.match(script, /public walkthrough never sends a workload/);
  assert.match(script, /Copy example request/);
  assert.doesNotMatch(script, /fetch\(["']\/v1\/(decide|hybrid-plan)/);
});

test("walkthrough navigation sits above the guide and does not pin over its content", async () => {
  const css = await readFile(path.join(root, "home-demos.css"), "utf8");
  assert.match(css, /\.lm-demo-layout\s*\{\s*display:\s*block/);
  assert.match(css, /\.lm-demo-sidebar\s*\{[^}]*position:\s*relative/);
  assert.match(css, /\.lm-demo-sidebar\s*\{[^}]*border-bottom:/);
  assert.match(css, /\.lm-demo-header\s*\{[^}]*position:\s*relative/);
  assert.match(css, /\.lm-demo-side-column\s*\{\s*position:\s*static/);
  assert.match(css, /lm-demo-page-enter/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test("console sidebar uses the homepage warm-light palette instead of a dark panel", async () => {
  const css = await readFile(path.join(root, "workspace-home.css"), "utf8");
  assert.match(css, /body\.app-mode \.sidebar\s*\{[^}]*background:\s*rgba\(247,246,239/);
  assert.match(css, /body\.app-mode \.nav-link\.active\s*\{[^}]*rgba\(165,42,52/);
  assert.doesNotMatch(css, /background:\s*#252520/);
});


test("console Decision Studio workflow steps are stacked, readable cards on desktop", async () => {
  const css = await readFile(path.join(root, "workspace-home.css"), "utf8");
  assert.match(css, /body\.app-mode \.decision-flow\s*\{[^}]*display:\s*grid/);
  assert.match(css, /body\.app-mode \.decision-flow\s*\{[^}]*grid-template-columns:\s*repeat\(3/);
  assert.match(css, /body\.app-mode \.decision-flow-step\s*\{[^}]*display:\s*grid/);
  assert.match(css, /body\.app-mode \.decision-flow-step > div\s*\{[^}]*display:\s*grid/);
  assert.match(css, /body\.app-mode \.decision-flow-step strong\s*\{[^}]*display:\s*block/);
  assert.match(css, /body\.app-mode \.decision-flow-step small\s*\{[^}]*display:\s*block/);
  assert.match(css, /@media \(max-width:\s*1050px\)/);
});

test("console navigation rail carries the same restrained grid surface as the workspace", async () => {
  const css = await readFile(path.join(root, "workspace-home.css"), "utf8");
  assert.match(css, /body\.app-mode \.sidebar\s*\{[^}]*background-image:/);
  assert.match(css, /linear-gradient\(rgba\(112,108,93,.035\) 1px, transparent 1px\)/);
  assert.match(css, /body\.app-mode \.sidebar \.nav-link\.active\s*\{[^}]*background:\s*rgba\(255,253,248/);
});


test("console API-scope notice has a clear icon, message and responsive action layout", async () => {
  const css = await readFile(path.join(root, "workspace-home.css"), "utf8");
  assert.match(css, /body\.app-mode \.decision-access-note\s*\{[^}]*display:\s*grid/);
  assert.match(css, /body\.app-mode \.decision-access-note\s*\{[^}]*grid-template-columns:\s*30px minmax\(0, 1fr\) auto/);
  assert.match(css, /body\.app-mode \.decision-access-note > div\s*\{[^}]*min-width:\s*0/);
  assert.match(css, /body\.app-mode \.decision-access-note a\s*\{[^}]*white-space:\s*nowrap/);
  assert.match(css, /@media \(max-width:\s*760px\)/);
});


test("console page heading keeps strong contrast on the light workspace theme", async () => {
  const css = await readFile(path.join(root, "workspace-home.css"), "utf8");
  assert.match(css, /body\.app-mode \.decision-page-heading h1\s*\{[^}]*color:\s*#282922/);
  assert.match(css, /body\.app-mode \.decision-page-heading p\s*\{[^}]*color:\s*#5c5b53/);
});
