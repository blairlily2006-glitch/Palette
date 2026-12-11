const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = readFileSync(path.join(root, "index.html"), "utf8");
const css = readFileSync(path.join(root, "app.css"), "utf8");

test("bottom navigation follows the main content in normal app layout", () => {
  assert.match(html, /<\/main>\s*<nav class="bottom-nav"/);
  const navStyles = css.match(/\.bottom-nav\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.doesNotMatch(navStyles, /position\s*:\s*(?:fixed|absolute)/);
  assert.match(navStyles, /flex\s*:\s*none/);
  assert.match(navStyles, /var\(--safe-bottom\)/);
});

test("home layout reserves no overlay spacer for bottom navigation", () => {
  const homeStyles = css.match(/\.home\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(homeStyles, /padding:\s*0 14px 12px/);
  assert.doesNotMatch(homeStyles, /112px/);
});

test("photo keeps its portrait ratio while shrinking responsively to viewport height", () => {
  const photoStyles = css.match(/\.home-showcase\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(photoStyles, /aspect-ratio:\s*3\s*\/\s*4/);
  assert.match(photoStyles, /width:\s*min\(100%,\s*calc\(75dvh\s*-\s*316px\)\)/);
});

test("recipe spacing is compact enough to share the first screen with the photo", () => {
  const recipeStyles = css.match(/\.home-recipe\s*\{([^}]*)\}/)?.[1] ?? "";
  const switchStyles = css.match(/\.medium-switch\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(recipeStyles, /min-height:\s*150px/);
  assert.match(recipeStyles, /padding:\s*12px 14px 14px/);
  assert.match(switchStyles, /height:\s*38px/);
  assert.match(switchStyles, /margin:\s*8px 0 0/);
  assert.match(css, /\.medium-switch button\s*\{[^}]*height:\s*32px/s);
});
