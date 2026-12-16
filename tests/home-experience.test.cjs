const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, existsSync } = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = readFileSync(path.join(root, "index.html"), "utf8");
const css = readFileSync(path.join(root, "app.css"), "utf8");
const photoSampling = readFileSync(path.join(root, "photo-sampling.js"), "utf8");

test("app uses a fixed 393 by 852 mobile canvas with no page scrolling", () => {
  assert.match(css, /#app\s*\{[^}]*width:\s*393px[^}]*height:\s*852px/s);
  assert.match(css, /@media\s*\(max-width:\s*480px\)[\s\S]*?#app\s*\{[^}]*width:\s*100vw[^}]*height:\s*100dvh/s);
  assert.match(css, /body\s*\{[^}]*overflow:\s*hidden/s);
  assert.match(css, /main\s*\{[^}]*overflow:\s*hidden/s);
});

test("sampling and recipe remain together on the home screen", () => {
  for (const id of ["splashScreen", "photoPanel", "photo", "sampleMarker", "sampleReadout", "mediumSwitch", "recipeList", "saveRecipe", "view-saved", "view-pigments"]) {
    assert.match(html, new RegExp(`id="${id}"`), `${id} should be present`);
  }
  assert.equal(/id="view-(sample|result)"/.test(html), false);
  assert.match(html, /class="[^"]*home-recipe[^"]*"[^>]*id="recipePanel"/);
  assert.match(html, /setTimeout\(\(\)=>\$\("#splashScreen"\)\.classList\.add\("is-hidden"\),1800\)/);
});

test("home recipe and in-flow navigation remain reachable without overlap", () => {
  assert.match(css, /\.view\.active#view-home\s*\{[^}]*overflow-y:\s*auto/s);
  const homeStyles = css.match(/\.home\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(homeStyles, /height:\s*100%/);
  assert.match(homeStyles, /grid-template-rows:\s*minmax\(220px,min\(53cqh,470px\)\)\s+38px\s+minmax\(160px,auto\)/);
  assert.match(homeStyles, /padding:\s*0 14px 12px/);
  assert.match(css, /\.bottom-nav\s*\{[^}]*position:\s*relative[^}]*flex:\s*none[^}]*var\(--safe-bottom\)/s);
  assert.match(html, /<\/main>\s*<nav class="bottom-nav"/);
  assert.match(css, /@container\(max-height:760px\)\s*\{[\s\S]*?\.home\{grid-template-rows:minmax\(200px,min\(46cqh,370px\)\) 36px minmax\(150px,auto\)/);
  assert.match(css, /@container\(max-width:370px\) and \(max-height:760px\)\s*\{[\s\S]*?\.home\{grid-template-rows:minmax\(190px,min\(44cqh,340px\)\) 36px minmax\(145px,auto\)/);
});

test("recipe is a four-item two-by-two grid and has no photo palette overlay", () => {
  assert.match(html, /id="recipeList"/);
  assert.match(css, /\.recipe-box\s*\{[^}]*grid-template-columns:\s*1fr\s+1fr/s);
  assert.match(css, /\.recipe-box:empty\s*\{\s*display:\s*none/s);
  assert.match(css, /\.photo-panel\.has-image \.photo-placeholder\s*\{\s*display:\s*none/s);
  assert.match(readFileSync(path.join(root, "engines", "recipe-optimizer.js"), "utf8"), /const MAX_COMPONENTS = 4/);
  assert.doesNotMatch(html, /id="homePalette"|class="palette-panel"/);
});

test("all three bottom tabs are icon-only and switch views", () => {
  const nav = html.match(/<nav class="bottom-nav"[\s\S]*?<\/nav>/)?.[0] ?? "";
  assert.equal((nav.match(/data-view=/g) ?? []).length, 3);
  assert.match(nav, /aria-label="取色页"/);
  assert.match(nav, /aria-label="配色记录"/);
  assert.match(nav, /aria-label="我的颜料"/);
  assert.doesNotMatch(nav, />\s*(首页|记录|颜料)\s*</);
  assert.match(html, /\$\$\("\.bottom-nav \[data-view\]"\)\.forEach\(button=>button\.onclick=\(\)=>navigate\(button\.dataset\.view\)\)/);
});

test("sampling tab icon is distinct from the pigments tab icon", () => {
  const nav = html.match(/<nav class="bottom-nav"[\s\S]*?<\/nav>/)?.[0] ?? "";
  assert.match(nav, /class="nav-sampler"/);
  assert.match(nav, /class="nav-pigments"/);
  assert.doesNotMatch(nav, /<circle class="nav-sampler"/);
});

test("empty photo canvas offers upload without showing a fake sample", () => {
  assert.match(html, /class="upload-prompt"[\s\S]*?id="homeUpload"[\s\S]*?选择照片开始取色/);
  assert.match(html, /id="homeUpload"[^>]*aria-label="从相册选择照片"/);
  assert.match(css, /\.photo-panel:not\(\.has-image\) \.sample-marker/);
  assert.match(css, /\.photo-panel:not\(\.has-image\) \.sample-readout/);
});

test("photo sampling, medium switching, saving, and pigment management remain wired", () => {
  assert.match(html, /image\.onload=async\(\)=>\{[\s\S]*?sampleAt\(state\.sample\.x,state\.sample\.y\);[\s\S]*?navigate\("home"\)/);
  assert.match(html, /\$\("#photoPanel"\)\.onclick=event=>/);
  assert.match(html, /pointerdown/);
  assert.match(html, /pointermove/);
  assert.match(html, /\$\("#mediumSwitch"\)\.onclick=event=>/);
  assert.match(html, /#saveRecipe"\)\.onclick=/);
  assert.match(html, /#pigmentList"\)\.onchange=/);
  assert.match(html, /#searchPigments"\)\.oninput=renderPigments/);
  assert.match(html, /#pigmentForm"\)\.onsubmit=/);
});

test("photo sampling uses the color-science modules and exposes Lab for the selected target", () => {
  assert.match(html, /<script src="color-science\.js"><\/script>/);
  assert.match(html, /<script src="photo-sampling\.js"><\/script>/);
  assert.match(html, /PalettePhotoSampling\.sampleRegionMedian/);
  assert.match(html, /state\.targetLab=lab\|\|PaletteColorScience\.srgbToLab/);
  assert.match(photoSampling, /sourceProfile:\s*"unknown"/);
  const samplerSetup = html.match(/function prepareSamplingCanvas\(\)\{([\s\S]*?)\n  \}/)?.[1] ?? "";
  assert.doesNotMatch(samplerSetup, /drawImage/);
});

test("photo remains visible even when palette extraction fails", () => {
  assert.match(html, /image\.onload=async\(\)=>\{[\s\S]*?\$\("#photoPanel"\)\.classList\.add\("has-image"\)[\s\S]*?try\{[\s\S]*?extractPalette\(image\)[\s\S]*?finally\{setTimeout\(\(\)=>setLoading\(false\),250\)\}/);
  assert.match(css, /\.photo-panel\.has-image img\s*\{\s*display:\s*block/);
  assert.match(html, /if\(!state\.photoUrl\)\{\$\("#fileInput"\)\.click\(\);return\}/);
  assert.match(html, /image\.src=state\.photoUrl;event\.target\.value=""/);
  assert.match(html, /\$\("#photoPlaceholder"\)\.hidden=true/);
  assert.match(css, /\.photo-placeholder\[hidden\]\s*\{\s*display:\s*none\s*\}/);
});

test("top actions and bottom navigation use the prototype icon shapes", () => {
  const topActions = html.match(/<div class="top-actions"[\s\S]*?<\/div>/)?.[0] ?? "";
  assert.match(topActions, /id="saveRecipe"[^>]*aria-label="保存配方"[\s\S]*?<svg[\s\S]*?<\/svg>/);
  assert.doesNotMatch(topActions, /▣/);
  assert.match(html, /function navigate\(view\)\{[\s\S]*?\$\("\.top-actions"\)\.classList\.toggle\("is-hidden",view!=="home"\)/);
  assert.match(css, /\.top-actions\.is-hidden\s*\{\s*display:\s*none/);
  const nav = html.match(/<nav class="bottom-nav"[\s\S]*?<\/nav>/)?.[0] ?? "";
  assert.equal((nav.match(/<svg/g) ?? []).length, 3);
  assert.match(nav, /viewBox="0 0 24 24"/);
  assert.doesNotMatch(nav, /nav-icon nav-/);
  assert.match(nav, /class="nav-pigments"/);
  assert.match(css, /\.nav-pigments\s*\{[^}]*stroke-dasharray/);
  assert.match(css, /\.active \.nav-pigments\s*\{[^}]*stroke-dasharray:\s*none/);
  assert.match(html, /id="addPigment"[^>]*aria-label="添加自定义颜料"[\s\S]*?<svg[\s\S]*?<\/svg>/);
});

test("splash is shown on launch and remains visible for about 1.5 seconds", () => {
  assert.match(html, /<div class="splash-screen" id="splashScreen"/);
  assert.match(html, /setTimeout\(\(\)=>\$\("#splashScreen"\)\.classList\.add\("is-hidden"\),1800\)/);
  assert.match(css, /\.splash-screen\.is-hidden\s*\{\s*opacity:\s*0;\s*visibility:\s*hidden/s);
});

test("recipe content fits a compact panel and remains vertically centered", () => {
  assert.match(css, /\.recipe-box\s*\{[^}]*min-height:\s*82px/s);
  assert.match(css, /\.recipe-box\s*\{[^}]*align-content:\s*center/s);
  assert.match(css, /\.recipe-row\s*\{[^}]*align-self:\s*center/s);
});

test("initial checked pigments match the prototype", () => {
  assert.match(html, /丙烯:\["ultra","lemon","sap"\]/);
});

test("recipe uses only selected pigments and displays their actual swatches", () => {
  assert.match(html, /const candidates=activeIds\(\)\.filter\(id=>!removedIds\.includes\(id\)\)\s*\.map\(id=>forMedium\(state\.medium\)\.find\(p=>p\.id===id\)\)\s*\.filter\(Boolean\)/);
  assert.match(html, /style="--c:\$\{p\.color\}"/);
  assert.match(html, /const candidates=activeIds\(\)\.filter\(id=>!removedIds\.includes\(id\)\)/);
});

test("base and custom pigments can be removed and stay removed after reload", () => {
  assert.match(html, /let removedIds=read\("removedPigments",\[\]\)/);
  assert.match(html, /class="remove-pigment"/);
  assert.match(html, /aria-label="移除颜料/);
  assert.match(html, /localStorage\.setItem\("shise-removedPigments",JSON\.stringify\(removedIds\)\)/);
  assert.match(html, /const pigments=forMedium\(state\.medium\)\.filter\(p=>!removedIds\.includes\(p\.id\)/);
  assert.match(html, /Object\.keys\(checked\)\.forEach\(medium=>checked\[medium\]=\(checked\[medium\]\|\|\[\]\)\.filter/);
});

test("searching an unavailable pigment offers one-tap add with the name prefilled", () => {
  assert.ok(/id="missingPigmentName"/.test(html), "missing search names should be shown as text");
  assert.ok(/addButton\.className="empty-add"/.test(html), "empty search results should offer an add action");
  assert.ok(/name\.id="missingPigmentName";[\s\S]*?name\.textContent=searchText/.test(html), "search text should not be inserted as HTML");
  assert.ok(/openPigmentForm\(\$\("#searchPigments"\)\.value\.trim\(\)\)/.test(html), "the plus button should carry the current search");
  const addHandler = html.match(/\$\("#pigmentList"\)\.onclick=event=>\{([\s\S]*?)\n  \};/)?.[1] ?? "";
  assert.match(addHandler, /closest\("\.empty-add"\)[\s\S]*?openPigmentForm\(\$\("#searchPigments"\)\.value\.trim\(\)\)/, "the empty-state action should prefill the search");
});

test("pigment list keeps add and remove actions under one click handler", () => {
  const handlers = html.match(/\$\("#pigmentList"\)\.onclick=/g) ?? [];
  assert.equal(handlers.length, 1, "later click handlers must not overwrite pigment removal");
  const handler = html.match(/\$\("#pigmentList"\)\.onclick=event=>\{([\s\S]*?)\n  \};/)?.[1] ?? "";
  assert.match(handler, /\.remove-pigment/);
  assert.match(handler, /\.empty-add/);
});

test("custom pigments accept an exact hex value and keep it synced with the color picker", () => {
  assert.ok(/id="newHex"[^>]*type="text"[^>]*pattern="#\?\[0-9a-fA-F\]\{6\}"/.test(html), "a validated hex input should be available");
  assert.ok(/\$\("#newColor"\)\.oninput=.*\$\("#newHex"\)\.value/.test(html), "choosing a swatch should update the hex value");
  assert.ok(/\$\("#newHex"\)\.oninput=\(\)=>\{[\s\S]*?\$\("#newColor"\)\.value=/.test(html), "typing a hex should update the swatch");
  assert.ok(/const color=`#\$\{colorValue\.replace/.test(html), "the exact entered hex should be normalized");
  assert.ok(/const pigment=\{id:`custom-\$\{Date\.now\(\)\}`,name,color,type:"自定义"/.test(html), "the normalized hex should be saved on the pigment");
});

test("brand, mascot asset, and Chinese line-breaking rule are preserved", () => {
  assert.match(html, /<title>Palette<\/title>/);
  assert.match(html, /src="assets\/palette-mascot\.png"/);
  assert.match(html, /rel="icon"[^>]*href="assets\/palette-mascot\.png"/);
  assert.ok(existsSync(path.join(root, "assets", "palette-mascot.png")));
  assert.match(css, /word-break:\s*keep-all/);
});

test("photo canvas preserves the source photo proportions and prototype colors", () => {
  assert.match(css, /\.home\s*\{[^}]*grid-template-rows:\s*minmax\(220px,min\(53cqh,470px\)\)\s+38px\s+minmax\(160px,auto\)/s);
  assert.match(css, /\.home-showcase\s*\{[^}]*max-height:\s*min\(53cqh,470px\)/s);
  assert.match(css, /\.photo-panel img\s*\{[^}]*object-fit:\s*contain/s);
  assert.match(html, /mapViewportPointToContainImage\(x,y,photoTransform/);
  assert.match(css, /#fffcfb/i);
  assert.match(css, /#eef9ff/i);
  assert.match(css, /#cfe2ea/i);
});

test("sampling avoids recipe optimization during pointer movement and pinch start", () => {
  assert.match(html, /sampleAt\(pendingSample\.x,pendingSample\.y,\{render:false,geometry:samplingGeometry\}\)/);
  assert.match(html, /samplingGeometry=getSamplingGeometry\(rect\);\s*sampleAt\(Math\.max\(0,Math\.min\(1,x\)\),Math\.max\(0,Math\.min\(1,y\)\),\{render:false,geometry:samplingGeometry\}\)/);
  assert.doesNotMatch(html, /photoPointers\.size===2\)\{[\s\S]{0,140}renderRecipe\(\)/);
  assert.match(html, /if\(wasPinching\)\{[\s\S]{0,700}return;/);
  assert.match(html, /const coalesced=event\.getCoalescedEvents\?\.\(\);[\s\S]*?coalesced\?\.\[coalesced\.length-1\]\|\|event/);
  assert.doesNotMatch(html, /suppressPhotoClick/);
  assert.match(html, /if\(!state\.photoUrl\)\{\$\("#fileInput"\)\.click\(\);return\}\s*\};/);
});
