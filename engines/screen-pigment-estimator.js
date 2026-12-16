((root, factory) => {
  const colorScience = typeof module === "object" && module.exports
    ? require("../color-science.js")
    : root.PaletteColorScience;
  const api = factory(colorScience);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PaletteScreenPigmentEstimator = api;
})(globalThis, colorScience => {
  const MEDIUM_MODELS = {
    水彩: {
      id: "GOUACHE_HEX_KM_SURROGATE",
      load: 0.72,
      coverage: 0.86,
      ground: [0.985, 0.985, 0.98]
    },
    丙烯: {
      id: "ACRYLIC_HEX_KM_SURROGATE",
      load: 1,
      coverage: 0.98,
      ground: [0.97, 0.97, 0.965]
    },
    油画: {
      id: "OIL_HEX_KM_SURROGATE",
      load: 0.88,
      coverage: 0.9,
      ground: [0.97, 0.958, 0.93]
    }
  };

  function srgbChannelToLinear(channel) {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }

  function linearToSrgbChannel(value) {
    const bounded = Math.max(0, Math.min(1, value));
    const encoded = bounded <= 0.0031308
      ? 12.92 * bounded
      : 1.055 * bounded ** (1 / 2.4) - 0.055;
    return Math.round(encoded * 255);
  }

  function reflectanceToKs(reflectance) {
    const value = Math.max(0.005, Math.min(0.995, reflectance));
    return ((1 - value) ** 2) / (2 * value);
  }

  function ksToReflectance(value) {
    return Math.max(0, Math.min(1, 1 + value - Math.sqrt(value * value + 2 * value)));
  }

  function predictHexMix({ medium, pigments = [], ratios = [] } = {}) {
    const model = MEDIUM_MODELS[medium];
    if (!model) return fail(medium, "未找到该媒介的 HEX 代理模型");
    if (!Array.isArray(pigments) || !pigments.length) {
      return fail(medium, "没有提供颜料");
    }
    if (!Array.isArray(ratios) || ratios.length !== pigments.length ||
      ratios.some(item => !Number.isFinite(item.ratio) || item.ratio < 0) ||
      Math.abs(ratios.reduce((sum, item) => sum + item.ratio, 0) - 1) > 0.001) {
      return fail(medium, "颜料重量比例无效");
    }
    if (pigments.some(pigment => !pigment || typeof pigment.color !== "string" ||
      !/^#[0-9a-f]{6}$/i.test(pigment.color))) {
      return fail(medium, "所选颜料缺少有效 HEX 基础颜色数据");
    }

    const pigmentById = new Map(pigments.map(pigment => [pigment.id, pigment]));
    if (ratios.some(item => !pigmentById.has(item.pigmentId))) {
      return fail(medium, "配方引用了未提供的颜料");
    }
    const channels = [0, 1, 2].map(channel => {
      const mixedKs = ratios.reduce((sum, item) => {
        const pigment = pigmentById.get(item.pigmentId);
        const srgb = colorScience.hexToRgb(pigment.color);
        const reflectance = srgbChannelToLinear(srgb[channel]);
        return sum + reflectanceToKs(reflectance) * item.ratio;
      }, 0) * model.load;
      const mixedReflectance = ksToReflectance(mixedKs);
      return model.ground[channel] * (1 - model.coverage) +
        mixedReflectance * model.coverage;
    });
    const rgb = channels.map(linearToSrgbChannel);
    const predictedLab = colorScience.srgbToLab(rgb);
    const predictedColor = `#${rgb.map(value =>
      value.toString(16).padStart(2, "0")
    ).join("").toUpperCase()}`;

    return {
      status: "ESTIMATED",
      medium,
      predictedLab,
      predictedColor,
      confidence: "LOW",
      validationStatus: "UNVALIDATED",
      predictionModel: model.id,
      dataSource: "由颜料 HEX 屏幕参考色生成的 Kubelka–Munk 启发式代理估算；非实测光谱，媒介参数未经校准"
    };
  }

  function fail(medium, reason) {
    return {
      status: "INSUFFICIENT_DATA",
      medium,
      recipe: null,
      predictedLab: null,
      predictedColor: null,
      deltaE00: null,
      confidence: "NONE",
      validationStatus: "UNVALIDATED",
      predictionModel: "HEX_KM_SURROGATE",
      dataSource: "需要有效的 HEX 基础颜色或可追溯的实测颜料数据",
      reason
    };
  }

  return { predictHexMix };
});
