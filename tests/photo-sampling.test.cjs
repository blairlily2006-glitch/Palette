const test = require("node:test");
const assert = require("node:assert/strict");
const { sampleRegionMedian } = require("../photo-sampling.js");

function imageData(width, height, pixelAt) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      data.set(pixelAt(x, y), (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

test("uses the channel-wise median to suppress a single highlight outlier", () => {
  const pixels = imageData(3, 3, (x, y) => (
    x === 1 && y === 1 ? [255, 255, 255, 255] : [80, 120, 160, 255]
  ));

  const result = sampleRegionMedian(pixels, 1, 1, 1);
  assert.equal(result.hex, "#5078A0");
  assert.deepEqual(result.rgb, [80, 120, 160]);
  assert.equal(result.pixelCount, 9);
  assert.equal(result.method, "median");
});

test("ignores transparent pixels and returns Lab plus explicit profile uncertainty", () => {
  const pixels = imageData(3, 3, () => [200, 10, 20, 0]);
  pixels.data.set([12, 34, 56, 255], (1 * 3 + 1) * 4);

  const result = sampleRegionMedian(pixels, 1, 1, 1);
  assert.equal(result.hex, "#0C2238");
  assert.equal(result.pixelCount, 1);
  assert.equal(result.colorSpace, "sRGB");
  assert.equal(result.sourceProfile, "unknown");
  assert.equal(result.measurementStatus, "ESTIMATED");
  assert.match(result.correctionHint, /自然光/);
  assert.ok(Number.isFinite(result.lab.L));
  assert.ok(Number.isFinite(result.dispersion.mad.r));
});

test("clamps sampling at image edges and rejects empty regions", () => {
  const pixels = imageData(2, 2, () => [40, 50, 60, 255]);
  assert.equal(sampleRegionMedian(pixels, 0, 0, 2).pixelCount, 4);
  assert.throws(
    () => sampleRegionMedian(imageData(1, 1, () => [0, 0, 0, 0]), 0, 0, 0),
    /opaque pixels/i
  );
});
