const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, existsSync } = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = readFileSync(path.join(root, "index.html"), "utf8");
const css = readFileSync(path.join(root, "app.css"), "utf8");
const workflow = readFileSync(path.join(root, ".github", "workflows", "pages.yml"), "utf8");

test("My Pigments has a distinct card scan entry beside manual pigment add", () => {
  const view = html.match(/<section class="view" id="view-pigments"[\s\S]*?<\/section>/)?.[0] ?? "";
  assert.match(view, /id="scanPigmentCard"/);
  assert.match(view, /aria-label="扫描色卡"/);
  assert.match(view, /id="addPigment"/);
});

test("scanner offers local image capture and chart template controls", () => {
  assert.match(html, /id="scannerFileInput"[^>]*accept="image\/\*"/);
  assert.match(html, /id="scannerCameraInput"[^>]*capture="environment"/);
  assert.match(html, /id="scannerChoose">从相册选择/);
  assert.match(html, /id="scannerTakePhoto">拍摄色卡/);
  assert.match(html, /id="scannerRows"/);
  assert.match(html, /id="scannerColumns"/);
  assert.match(html, /id="scannerOrientation"/);
  assert.match(html, /id="scannerCrop"/);
});

test("recognized pigments can be reviewed and batch-imported before persistence", () => {
  assert.match(html, /id="scannerReview"/);
  assert.match(html, /id="scannerResults"/);
  assert.match(html, /id="scannerImport"/);
  assert.match(html, /id="scannerDuplicateMode"/);
  assert.match(html, /PalettePigmentCardScanner\.prepareBatch/);
  assert.match(html, /shise-custom/);
  assert.match(html, /shise-checkedByMedium/);
});

test("scanner controls are wired to open, load, recognize, edit, import, and close", () => {
  assert.match(html, /\$\("#scanPigmentCard"\)\.onclick=/);
  assert.match(html, /\$\("#scannerFileInput"\)\.onchange=/);
  assert.match(html, /\$\("#scannerCameraInput"\)\.onchange=/);
  assert.match(html, /\$\("#scannerRecognize"\)\.onclick=/);
  assert.match(html, /\$\("#scannerImport"\)\.onclick=/);
  assert.match(html, /\$\("#scannerClose"\)\.onclick=/);
  assert.match(html, /onpointerdown=/);
  assert.match(html, /onpointermove=/);
});

test("OCR uses one whole-chart pass, applies diagonal masking, and retains the manual fallback", () => {
  assert.match(html, /Tesseract\.createWorker/);
  assert.match(html, /scannerPrepareOcrCanvas/);
  assert.match(html, /maskColorWedges/);
  assert.match(html, /recognize\(ocrCanvas\)/);
  assert.match(html, /mapChartOcrToCells/);
  assert.match(html, /extractOcrWords\(result\.data\)/);
  assert.match(html, /tessedit_pageseg_mode:"11"/);
  assert.doesNotMatch(html, /for\(let index=0;index<grid\.length;index\+=1\)/);
  assert.match(html, /workerPath:asset\("assets\/ocr\/vendor\/worker\.min\.js"\)/);
  assert.match(html, /corePath:asset\("assets\/ocr\/vendor\/tesseract-core\.wasm\.js"\)/);
  assert.match(html, /langPath:asset\("assets\/ocr\/lang\/"\)/);
  assert.match(html, /手动填写名称/);
  assert.ok(html.includes("chi_sim+eng"));
  assert.match(html, /option value="full" selected>完整色块/);
  assert.match(html, /putImageData\(pixels,0,0\)/);
  assert.doesNotMatch(html, /https:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com).*tesseract/i);
});

test("scanner script and its static deployment resources are shipped with GitHub Pages", () => {
  assert.match(html, /<script src="pigment-card-scanner\.js"><\/script>/);
  assert.match(html, /<script src="assets\/ocr\/vendor\/tesseract\.min\.js"><\/script>/);
  assert.match(workflow, /pigment-card-scanner\.js/);
  assert.match(workflow, /color-science\.js/);
  assert.match(workflow, /photo-sampling\.js/);
  assert.match(workflow, /cp -R assets\/ocr\/ _site\/assets\/ocr\//);
  assert.match(workflow, /cp color-science\.js photo-sampling\.js pigment-card-scanner\.js _site\//);
  assert.ok(existsSync(path.join(root, "assets", "ocr", "lang", "chi_sim.traineddata.gz")));
  assert.ok(existsSync(path.join(root, "assets", "ocr", "lang", "eng.traineddata.gz")));
});

test("scanner layout fits the fixed mobile app and supports reduced motion", () => {
  assert.match(css, /\.scanner-backdrop\s*\{/);
  assert.match(css, /\.scanner-stage\s*\{/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:reduce\)/);
});
