const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createGrid,
  sampleDiagonalSwatch,
  maskColorWedges,
  normalizeOcrWords,
  extractOcrWords,
  mapOcrResultsToCells,
  mapChartOcrToCells,
  prepareBatch,
} = require("../pigment-card-scanner.js");

function imageData(width, height, pixelAt) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      data.set(pixelAt(x, y), (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

test("creates the default 7 by 6 chart grid in normalized coordinates", () => {
  const grid = createGrid({ width: 700, height: 600 });

  assert.equal(grid.length, 42);
  assert.deepEqual(grid[0], { row: 0, column: 0, x: 0, y: 0, width: 1 / 7, height: 1 / 6 });
  assert.equal(grid.at(-1).row, 5);
  assert.equal(grid.at(-1).column, 6);
  assert.ok(grid.every(cell => cell.x >= 0 && cell.y >= 0 && cell.width > 0 && cell.height > 0));
});

test("rejects invalid chart dimensions and template sizes", () => {
  assert.throws(() => createGrid({ width: 0, height: 600 }), /dimensions/i);
  assert.throws(() => createGrid({ width: 700, height: 600, rows: 0 }), /rows/i);
  assert.throws(() => createGrid({ width: 700, height: 600, columns: 101 }), /columns/i);
});

test("samples only the colored half of a diagonal swatch and returns a robust median", () => {
  const pixels = imageData(20, 20, (x, y) => (
    x + y < 20 ? [210, 35, 55, 255] : [250, 250, 250, 255]
  ));
  const result = sampleDiagonalSwatch(pixels, { x: 0, y: 0, width: 1, height: 1 }, "top-left");

  assert.equal(result.hex, "#D22337");
  assert.equal(result.pixelCount, 105);
  assert.equal(result.status, "ESTIMATED");
  assert.ok(result.confidence >= 0 && result.confidence <= 1);
});

test("samples a complete solid swatch without applying a diagonal mask", () => {
  const pixels = imageData(10, 10, () => [45, 150, 90, 255]);
  const result = sampleDiagonalSwatch(pixels, { x: 0, y: 0, width: 1, height: 1 }, "full");

  assert.equal(result.hex, "#2D965A");
  assert.equal(result.pixelCount, 100);
});

test("masks the paint half of each swatch before OCR while preserving the label half", () => {
  const pixels = imageData(10, 10, (x, y) => (
    x + y < 10 ? [20, 80, 140, 255] : [90, 90, 90, 255]
  ));
  maskColorWedges(pixels, [{ x: 0, y: 0, width: 1, height: 1 }], "top-left");

  assert.deepEqual([...pixels.data.slice(0, 4)], [255, 255, 255, 255]);
  const labelOffset = (8 * 10 + 8) * 4;
  assert.deepEqual([...pixels.data.slice(labelOffset, labelOffset + 4)], [90, 90, 90, 255]);
});

test("does not mask complete swatches when labels may sit anywhere on the color", () => {
  const pixels = imageData(10, 10, (x, y) => [x * 10, y * 10, 100, 255]);
  const original = [...pixels.data];

  maskColorWedges(pixels, [{ x: 0, y: 0, width: 1, height: 1 }], "full");

  assert.deepEqual([...pixels.data], original);
});

test("maps OCR words into their grid cells and flags uncertain labels", () => {
  const grid = createGrid({ width: 700, height: 600, rows: 2, columns: 2 });
  const cells = normalizeOcrWords([
    { text: "群青", confidence: 94, bbox: { x0: 380, y0: 80, x1: 430, y1: 110 } },
    { text: "天蓝", confidence: 22, bbox: { x0: 380, y0: 380, x1: 430, y1: 410 } },
  ], grid, { width: 700, height: 600 });

  assert.equal(cells[0].name, "");
  assert.equal(cells[1].name, "群青");
  assert.equal(cells[1].needsReview, false);
  assert.equal(cells[3].name, "天蓝");
  assert.equal(cells[3].needsReview, true);
});

test("prefers the Chinese label from bilingual OCR words and preserves English fallback spacing", () => {
  const grid = createGrid({ width: 300, height: 100, rows: 1, columns: 2 });
  const cells = normalizeOcrWords([
    { text: "PALE", confidence: 90, bbox: { x0: 10, y0: 10, x1: 45, y1: 22 } },
    { text: "PURPLE", confidence: 90, bbox: { x0: 46, y0: 10, x1: 90, y1: 22 } },
    { text: "浅紫", confidence: 86, bbox: { x0: 10, y0: 24, x1: 45, y1: 38 } },
    { text: "ULTRAMARINE", confidence: 88, bbox: { x0: 165, y0: 12, x1: 270, y1: 24 } },
  ], grid, { width: 300, height: 100 });

  assert.equal(cells[0].name, "浅紫");
  assert.equal(cells[1].name, "ULTRAMARINE");
});

test("maps isolated per-swatch OCR results directly to their matching cells", () => {
  const grid = createGrid({ width: 700, height: 600, rows: 1, columns: 2 });
  const cells = mapOcrResultsToCells([
    {
      words: [{ text: "群青", confidence: 93, bbox: { x0: 20, y0: 30, x1: 90, y1: 60 } }],
      dimensions: { width: 200, height: 160 },
    },
    {
      words: [{ text: "柠檬黄", confidence: 88, bbox: { x0: 18, y0: 32, x1: 110, y1: 64 } }],
      dimensions: { width: 200, height: 160 },
    },
  ], grid);

  assert.deepEqual(cells.map(cell => cell.name), ["群青", "柠檬黄"]);
  assert.deepEqual(cells.map(cell => cell.needsReview), [false, false]);
  assert.deepEqual(cells.map(({ row, column }) => [row, column]), [[0, 0], [0, 1]]);
});

test("maps one whole-chart OCR pass back to each swatch cell", () => {
  const grid = createGrid({ width: 700, height: 300, rows: 1, columns: 2 });
  const cells = mapChartOcrToCells([
    { text: "深红", confidence: 91, bbox: { x0: 25, y0: 30, x1: 90, y1: 60 } },
    { text: "群青", confidence: 87, bbox: { x0: 380, y0: 230, x1: 445, y1: 260 } },
  ], grid, { width: 700, height: 300 });

  assert.deepEqual(cells.map(cell => cell.name), ["深红", "群青"]);
});

test("extracts nested Tesseract 6 and 7 block words for chart-name mapping", () => {
  const data = {
    blocks: [{
      paragraphs: [{
        lines: [{
          words: [
            { text: "群青", confidence: 91, bbox: { x0: 15, y0: 20, x1: 45, y1: 40 } },
            { text: "柠檬黄", confidence: 87, bbox: { x0: 155, y0: 20, x1: 200, y1: 40 } },
          ],
        }],
      }],
    }],
  };
  const grid = createGrid({ width: 200, height: 60, rows: 1, columns: 2 });
  const cells = mapChartOcrToCells(extractOcrWords(data), grid, { width: 200, height: 60 });

  assert.deepEqual(cells.map(cell => cell.name), ["群青", "柠檬黄"]);
  assert.deepEqual(extractOcrWords({
    words: [{ text: "旧版结果", confidence: 90, bbox: { x0: 0, y0: 0, x1: 10, y1: 10 } }],
  }).map(word => word.text), ["旧版结果"]);
});

test("prepares only selected named colors and requires an explicit duplicate choice", () => {
  const existing = [{ id: "seed-ultra", name: "群青", color: "#46577D" }];
  const entries = [
    { id: "cell-1", name: "群青", color: "#334455" },
    { id: "cell-2", name: "青莲", color: "#C77DA6" },
  ];

  const review = prepareBatch(entries, existing, ["cell-1", "cell-2"]);
  assert.equal(review.ready.length, 1);
  assert.deepEqual(review.duplicates.map(item => item.id), ["cell-1"]);

  const imported = prepareBatch(entries, existing, ["cell-1", "cell-2"], "import-distinct");
  assert.equal(imported.ready.length, 2);
  assert.match(imported.ready[0].id, /^scan-/);
  assert.deepEqual(imported.ready[0].media, ["水彩", "丙烯", "油画"]);
});
