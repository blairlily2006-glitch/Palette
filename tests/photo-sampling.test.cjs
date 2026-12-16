const test = require("node:test");
const assert = require("node:assert/strict");
const {
  sampleRegionMedian,
  mapViewportPointToImage,
  mapViewportPointToContainImage,
  mapPinchTransform
} = require("../photo-sampling.js");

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

test("maps a point through zoom and pan back to the untransformed photo", () => {
  assert.deepEqual(
    mapViewportPointToImage(.75, .5, { zoom: 2, panX: 0, panY: 0 }),
    { x: .625, y: .5 }
  );
  assert.deepEqual(
    mapViewportPointToImage(.5, .5, { zoom: 2, panX: .1, panY: -.1 }),
    { x: .45, y: .55 }
  );
});

test("clamps zoomed sample coordinates to the photo bounds", () => {
  assert.deepEqual(
    mapViewportPointToImage(0, 1, { zoom: 3, panX: 2, panY: 2 }),
    { x: 0, y: 0 }
  );
});

test("rejects points in the contain letterbox and maps points inside the photo", () => {
  const imageBox = { left: 0.25, top: 0, width: 0.5, height: 1 };
  assert.equal(mapViewportPointToContainImage(.1, .5, {}, imageBox), null);
  assert.deepEqual(
    mapViewportPointToContainImage(.5, .5, {}, imageBox),
    { x: .5, y: .5 }
  );
});

test("pinch zoom preserves the image point under the moving finger midpoint", () => {
  const next = mapPinchTransform(
    { zoom: 1.5, panX: 0.1, panY: -0.05 },
    { x: 0.4, y: 0.45 },
    { x: 0.5, y: 0.55 },
    100,
    200
  );

  assert.deepEqual(next, { zoom: 3, panX: 0.4, panY: 0.05 });
});

test("pinch zoom clamps magnification and keeps the photo inside its bounds", () => {
  assert.deepEqual(
    mapPinchTransform(
      { zoom: 2.8, panX: 0, panY: 0 },
      { x: 0.5, y: 0.5 },
      { x: 1, y: 0 },
      100,
      300
    ),
    { zoom: 3, panX: 0.5, panY: -0.5 }
  );
});
