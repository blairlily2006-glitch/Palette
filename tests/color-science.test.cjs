const test = require("node:test");
const assert = require("node:assert/strict");
const { hexToRgb, srgbToLab } = require("../color-science.js");

test("converts sRGB black and white to the CIELAB endpoints", () => {
  assert.deepEqual(srgbToLab(hexToRgb("#000000")), { L: 0, a: 0, b: 0 });

  const white = srgbToLab(hexToRgb("#FFFFFF"));
  assert.ok(Math.abs(white.L - 100) < 0.01);
  assert.ok(Math.abs(white.a) < 0.01);
  assert.ok(Math.abs(white.b) < 0.01);
});

test("converts sRGB red through the D65 XYZ reference white", () => {
  const red = srgbToLab(hexToRgb("#FF0000"));
  assert.ok(Math.abs(red.L - 53.2408) < 0.01);
  assert.ok(Math.abs(red.a - 80.0925) < 0.01);
  assert.ok(Math.abs(red.b - 67.2032) < 0.01);
});

test("accepts short hex and rejects malformed color values", () => {
  assert.deepEqual(hexToRgb("#abc"), [170, 187, 204]);
  assert.throws(() => hexToRgb("red"), /hex/i);
});
