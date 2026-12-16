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
  assert.match(homeStyles, /display:\s*grid/);
  assert.match(homeStyles, /grid-template-rows:\s*minmax\(220px,min\(53cqh,470px\)\)\s+38px\s+minmax\(160px,auto\)/);
  assert.doesNotMatch(homeStyles, /112px/);
});

test("photo uses the full available width with a viewport-bounded operation area", () => {
  const photoStyles = css.match(/\.home-showcase\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(photoStyles, /width:\s*100%/);
  assert.match(photoStyles, /height:\s*100%/);
  assert.match(photoStyles, /max-height:\s*min\(53cqh,470px\)/);
  assert.match(css, /\.photo-panel img\s*\{[^}]*object-fit:\s*contain/s);
});

test("recipe stays in the home grid and fits its compact result visualization", () => {
  const recipeStyles = css.match(/\.home-recipe\s*\{([^}]*)\}/)?.[1] ?? "";
  const switchStyles = css.match(/\.medium-switch\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(recipeStyles, /min-height:\s*0/);
  assert.match(recipeStyles, /overflow:\s*visible/);
  assert.match(recipeStyles, /display:\s*flex/);
  assert.match(recipeStyles, /padding:\s*10px 14px 11px/);
  assert.match(css, /\.recipe-visual\s*\{[^}]*grid-template-columns:\s*clamp\(78px,22vw,90px\)\s+minmax\(0,1fr\)/s);
  assert.match(css, /\.recipe-row\s*\{[^}]*grid-template-columns:\s*10px minmax\(0,1fr\) auto/s);
  assert.doesNotMatch(css, /\.recipe-quantity\s*\{/);
  assert.match(switchStyles, /height:\s*38px/);
  assert.match(switchStyles, /margin:\s*0/);
  assert.match(css, /\.medium-switch button\s*\{[^}]*height:\s*32px/s);
});

test("photo sampling maps through the uncropped contain image bounds", () => {
  assert.match(html, /const scale=Math\.min\(bounds\.width\/image\.naturalWidth,bounds\.height\/image\.naturalHeight\)/);
  assert.match(html, /mapViewportPointToContainImage\(x,y,photoTransform/);
  assert.match(html, /if\(!imagePoint\)return false/);
});
