(() => {
  const MEDIA = ["水彩", "丙烯", "油画"];

  function createGrid({ width, height, rows = 6, columns = 7 }) {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      throw new RangeError("Image dimensions must be positive");
    }
    if (!Number.isInteger(rows) || rows < 1 || rows > 20) {
      throw new RangeError("Rows must be between 1 and 20");
    }
    if (!Number.isInteger(columns) || columns < 1 || columns > 20) {
      throw new RangeError("Columns must be between 1 and 20");
    }
    return Array.from({ length: rows * columns }, (_, index) => {
      const row = Math.floor(index / columns);
      const column = index % columns;
      return {
        row,
        column,
        x: column / columns,
        y: row / rows,
        width: 1 / columns,
        height: 1 / rows,
      };
    });
  }

  function sampleDiagonalSwatch(imageData, cell, orientation = "top-left") {
    const { width, height, data } = imageData || {};
    if (!Number.isInteger(width) || !Number.isInteger(height) || !data || data.length < width * height * 4) {
      throw new TypeError("A valid image data buffer is required");
    }
    if (!["full", "top-left", "top-right", "bottom-left", "bottom-right"].includes(orientation)) {
      throw new RangeError("Unsupported swatch orientation");
    }
    const left = Math.max(0, Math.min(width, Math.floor(cell.x * width)));
    const top = Math.max(0, Math.min(height, Math.floor(cell.y * height)));
    const right = Math.max(left + 1, Math.min(width, Math.ceil((cell.x + cell.width) * width)));
    const bottom = Math.max(top + 1, Math.min(height, Math.ceil((cell.y + cell.height) * height)));
    const samples = [[], [], []];
    let coloredRegionPixels = 0;

    for (let y = top; y < bottom; y += 1) {
      for (let x = left; x < right; x += 1) {
        const nx = (x - left + 0.5) / (right - left);
        const ny = (y - top + 0.5) / (bottom - top);
        const inColorHalf = orientation === "full" || {
          "top-left": nx + ny < 0.72,
          "top-right": (1 - nx) + ny < 0.72,
          "bottom-left": nx + (1 - ny) < 0.72,
          "bottom-right": (1 - nx) + (1 - ny) < 0.72,
        }[orientation];
        if (!inColorHalf) continue;
        coloredRegionPixels += 1;
        const offset = (y * width + x) * 4;
        if (data[offset + 3] < 180) continue;
        samples[0].push(data[offset]);
        samples[1].push(data[offset + 1]);
        samples[2].push(data[offset + 2]);
      }
    }

    if (!samples[0].length) throw new Error("No opaque color pixels found in the swatch region");
    const median = values => {
      values.sort((a, b) => a - b);
      const middle = Math.floor(values.length / 2);
      return values.length % 2 ? values[middle] : Math.round((values[middle - 1] + values[middle]) / 2);
    };
    const rgb = samples.map(median);
    const hex = `#${rgb.map(value => value.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
    const coverage = samples[0].length / Math.max(1, coloredRegionPixels);
    return {
      rgb,
      hex,
      pixelCount: samples[0].length,
      confidence: Math.max(0, Math.min(1, coverage)),
      status: "ESTIMATED",
    };
  }

  function maskColorWedges(imageData, grid, orientation = "top-left") {
    const { width, height, data } = imageData || {};
    if (!Number.isInteger(width) || !Number.isInteger(height) || !data || data.length < width * height * 4) {
      throw new TypeError("A valid image data buffer is required");
    }
    if (!["full", "top-left", "top-right", "bottom-left", "bottom-right"].includes(orientation)) {
      throw new RangeError("Unsupported swatch orientation");
    }
    if (orientation === "full") return imageData;
    for (const cell of grid || []) {
      const left = Math.max(0, Math.min(width, Math.floor(cell.x * width)));
      const top = Math.max(0, Math.min(height, Math.floor(cell.y * height)));
      const right = Math.max(left + 1, Math.min(width, Math.ceil((cell.x + cell.width) * width)));
      const bottom = Math.max(top + 1, Math.min(height, Math.ceil((cell.y + cell.height) * height)));
      for (let y = top; y < bottom; y += 1) {
        for (let x = left; x < right; x += 1) {
          const nx = (x - left + 0.5) / (right - left);
          const ny = (y - top + 0.5) / (bottom - top);
          const isColorPixel = {
            "top-left": nx + ny < 0.72,
            "top-right": (1 - nx) + ny < 0.72,
            "bottom-left": nx + (1 - ny) < 0.72,
            "bottom-right": (1 - nx) + (1 - ny) < 0.72,
          }[orientation];
          if (!isColorPixel) continue;
          const offset = (y * width + x) * 4;
          data[offset] = 255;
          data[offset + 1] = 255;
          data[offset + 2] = 255;
          data[offset + 3] = 255;
        }
      }
    }
    return imageData;
  }

  function normalizeOcrWords(words, grid, dimensions, threshold = 45) {
    if (!dimensions || dimensions.width <= 0 || dimensions.height <= 0) {
      throw new RangeError("Image dimensions are required");
    }
    const cells = grid.map(cell => ({ row: cell.row, column: cell.column, name: "", confidence: 0, needsReview: true }));
    const accumulators = new Map();
    for (const word of words || []) {
      const text = String(word.text || "").replace(/\s+/g, " ").trim();
      const bbox = word.bbox || word;
      if (!text || !Number.isFinite(bbox.x0) || !Number.isFinite(bbox.y0) || !Number.isFinite(bbox.x1) || !Number.isFinite(bbox.y1)) continue;
      const centerX = ((bbox.x0 + bbox.x1) / 2) / dimensions.width;
      const centerY = ((bbox.y0 + bbox.y1) / 2) / dimensions.height;
      const cell = grid.find(item =>
        centerX >= item.x && centerX < item.x + item.width &&
        centerY >= item.y && centerY < item.y + item.height
      );
      if (!cell) continue;
      const key = `${cell.row}:${cell.column}`;
      const bucket = accumulators.get(key) || { words: [], confidence: [] };
      bucket.words.push({ text, x: bbox.x0, y: bbox.y0 });
      bucket.confidence.push(Number.isFinite(word.confidence) ? word.confidence : 0);
      accumulators.set(key, bucket);
    }
    for (const cell of cells) {
      const bucket = accumulators.get(`${cell.row}:${cell.column}`);
      if (!bucket) continue;
      bucket.words.sort((a, b) => a.y - b.y || a.x - b.x);
      const chinese = bucket.words.filter(word => /\p{Script=Han}/u.test(word.text));
      cell.name = chinese.length
        ? chinese.map(word => word.text.replace(/[^\p{Script=Han}·]/gu, "")).join("")
        : bucket.words.map(word => word.text).join(" ").trim();
      cell.confidence = Math.round(bucket.confidence.reduce((sum, value) => sum + value, 0) / bucket.confidence.length);
      cell.needsReview = cell.confidence < threshold;
    }
    return cells;
  }

  function mapOcrResultsToCells(results, grid, threshold = 45) {
    return grid.map((cell, index) => {
      const result = results?.[index];
      if (!result?.dimensions?.width || !result?.dimensions?.height) {
        return { row: cell.row, column: cell.column, name: "", confidence: 0, needsReview: true };
      }
      const [normalized] = normalizeOcrWords(
        result.words || [],
        [{ row: 0, column: 0, x: 0, y: 0, width: 1, height: 1 }],
        result.dimensions,
        threshold
      );
      return { ...normalized, row: cell.row, column: cell.column };
    });
  }

  function mapChartOcrToCells(words, grid, dimensions, threshold = 45) {
    return normalizeOcrWords(words, grid, dimensions, threshold);
  }

  function extractOcrWords(data) {
    if (Array.isArray(data?.words)) return data.words;
    const words = [];
    const visit = node => {
      if (!node || typeof node !== "object") return;
      if (Array.isArray(node)) {
        node.forEach(visit);
        return;
      }
      if (Array.isArray(node.words)) {
        words.push(...node.words);
        return;
      }
      Object.values(node).forEach(visit);
    };
    visit(data?.blocks);
    return words;
  }

  function prepareBatch(entries, existing, selectedIds, duplicateMode = "review") {
    const selected = new Set(selectedIds || []);
    const existingNames = new Set((existing || []).map(item => String(item.name || "").trim().toLocaleLowerCase()));
    const ready = [];
    const duplicates = [];
    const invalid = [];
    for (const entry of entries || []) {
      if (!selected.has(entry.id)) continue;
      const name = String(entry.name || "").trim();
      const color = String(entry.color || "").trim().toUpperCase();
      if (!name || !/^#[0-9A-F]{6}$/.test(color)) {
        invalid.push({ ...entry, reason: !name ? "missing-name" : "invalid-color" });
        continue;
      }
      const duplicate = existingNames.has(name.toLocaleLowerCase());
      if (duplicate) {
        duplicates.push({ ...entry, name, color });
        if (duplicateMode !== "import-distinct") continue;
      }
      ready.push({
        id: `scan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        name,
        color,
        type: "自定义",
        media: [...MEDIA],
      });
    }
    return { ready, duplicates, invalid };
  }

  const api = { createGrid, sampleDiagonalSwatch, maskColorWedges, normalizeOcrWords, extractOcrWords, mapOcrResultsToCells, mapChartOcrToCells, prepareBatch };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.PalettePigmentCardScanner = api;
})();
