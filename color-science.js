((root, factory) => {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PaletteColorScience = api;
})(globalThis, () => {
  const D65 = [0.95047, 1, 1.08883];

  function hexToRgb(value) {
    if (typeof value !== "string" || !/^#?(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)) {
      throw new TypeError("Expected a 3- or 6-digit hex color");
    }
    let hex = value.replace(/^#/, "");
    if (hex.length === 3) hex = [...hex].map(char => char + char).join("");
    return [0, 2, 4].map(index => parseInt(hex.slice(index, index + 2), 16));
  }

  function srgbToXyz(rgb) {
    if (!Array.isArray(rgb) || rgb.length !== 3 || rgb.some(channel => !Number.isFinite(channel) || channel < 0 || channel > 255)) {
      throw new TypeError("Expected three sRGB channels between 0 and 255");
    }
    const linear = rgb.map(channel => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    const [r, g, b] = linear;
    return [
      0.4124564 * r + 0.3575761 * g + 0.1804375 * b,
      0.2126729 * r + 0.7151522 * g + 0.0721750 * b,
      0.0193339 * r + 0.1191920 * g + 0.9503041 * b
    ];
  }

  function xyzToLab(xyz) {
    if (!Array.isArray(xyz) || xyz.length !== 3 || xyz.some(value => !Number.isFinite(value) || value < 0)) {
      throw new TypeError("Expected three non-negative XYZ channels");
    }
    const f = value => {
      const threshold = 6 / 29;
      return value > threshold ** 3
        ? Math.cbrt(value)
        : value / (3 * threshold ** 2) + 4 / 29;
    };
    const [x, y, z] = xyz.map((value, index) => f(value / D65[index]));
    const lab = {
      L: 116 * y - 16,
      a: 500 * (x - y),
      b: 200 * (y - z)
    };
    return Object.fromEntries(Object.entries(lab).map(([key, value]) => [
      key,
      Math.abs(value) < 1e-10 ? 0 : value
    ]));
  }

  function srgbToLab(rgb) {
    return xyzToLab(srgbToXyz(rgb));
  }

  return { hexToRgb, srgbToXyz, xyzToLab, srgbToLab };
});
