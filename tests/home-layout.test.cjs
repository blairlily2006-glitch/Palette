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

test("photo uses the full available width with a viewport-bounded operation area", () => {
  const photoStyles = css.match(/\.home-showcase\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(photoStyles, /width:\s*100%/);
  assert.match(photoStyles, /height:\s*clamp\(250px,42dvh,340px\)/);
  assert.doesNotMatch(photoStyles, /aspect-ratio\s*:/);
  assert.match(css, /\.photo-panel img\s*\{[^}]*object-fit:\s*contain/s);
});

test("recipe grows with its content instead of stretching into unused space", () => {
  const recipeStyles = css.match(/\.home-recipe\s*\{([^}]*)\}/)?.[1] ?? "";
  const switchStyles = css.match(/\.medium-switch\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(recipeStyles, /flex:\s*none/);
  assert.doesNotMatch(recipeStyles, /flex:\s*1|height\s*:|min-height\s*:/);
  assert.match(recipeStyles, /padding:\s*12px 14px 14px/);
  assert.match(switchStyles, /height:\s*38px/);
  assert.match(switchStyles, /margin:\s*8px 0 0/);
  assert.match(css, /\.medium-switch button\s*\{[^}]*height:\s*32px/s);
});

test("photo sampling maps through the uncropped contain image bounds", () => {
  assert.match(html, /const scale=Math\.min\(bounds\.width\/image\.naturalWidth,bounds\.height\/image\.naturalHeight\)/);
  assert.match(html, /const offsetX=\(bounds\.width-image\.naturalWidth\*scale\)\/2,offsetY=\(bounds\.height-image\.naturalHeight\*scale\)\/2/);
});
