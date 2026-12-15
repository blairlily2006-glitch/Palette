((root, factory) => {
  const cieData = typeof module === "object" && module.exports
    ? require("./cie-d65.js")
    : root.PaletteCieData;
  const colorScience = typeof module === "object" && module.exports
    ? require("../color-science.js")
    : root.PaletteColorScience;
  const api = factory(cieData, colorScience);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PalettePaintCommon = api;
})(globalThis, (cieData, colorScience) => {
  const EPSILON = 1e-12;

  function insufficient(reason, medium, predictionModel) {
    return {
      status: "INSUFFICIENT_DATA",
      medium,
      recipe: null,
      predictedLab: null,
      deltaE00: null,
      confidence: "NONE",
      validationStatus: "UNVALIDATED",
      dataSource: "未生成混色预测；需要可追溯的实测光谱和匹配媒介校准",
      reason,
      predictionModel
    };
  }

  function sameValue(left, right) {
    return Number.isFinite(left) && Number.isFinite(right) &&
      Math.abs(left - right) <= Math.max(1e-6, Math.abs(right) * 1e-6);
  }

  function validateRatios(ratios, pigments) {
    if (!Array.isArray(ratios) || ratios.length === 0) return "没有提供颜料比例";
    if (ratios.some(item => !item || typeof item.pigmentId !== "string" ||
      !Number.isFinite(item.ratio) || item.ratio < 0)) return "颜料比例包含无效数值";
    if (new Set(ratios.map(item => item.pigmentId)).size !== ratios.length) return "颜料列表包含重复项";
    const total = ratios.reduce((sum, item) => sum + item.ratio, 0);
    if (Math.abs(total - 1) > 0.001) return "颜料重量比例之和必须为 100%";
    const byId = new Map(pigments.map(pigment => [pigment.id, pigment]));
    if (ratios.some(item => !byId.has(item.pigmentId))) return "配方引用了未提供的颜料";
    return null;
  }

  function validatePigment(pigment, medium, wavelengths) {
    if (!pigment || pigment.medium !== medium) return "颜料媒介与当前引擎不一致";
    if (pigment.measurementStatus !== "MEASURED" ||
      !pigment.dataSource || pigment.dataSource.kind !== "spectrophotometer" ||
      typeof pigment.dataSource.reference !== "string" || !pigment.dataSource.reference.trim()) {
      return "颜料缺少可追溯的实测光谱来源";
    }
    const optical = pigment.opticalData;
    if (!optical || !Array.isArray(optical.wavelengths) ||
      !Array.isArray(optical.absorption) || !Array.isArray(optical.scattering) ||
      optical.wavelengths.length < 3 ||
      optical.wavelengths.length !== optical.absorption.length ||
      optical.wavelengths.length !== optical.scattering.length) {
      return "颜料缺少完整的光谱吸收或散射数据";
    }
    if (!optical.wavelengths.every((value, index) =>
      Number.isFinite(value) && (!index || value > optical.wavelengths[index - 1]))) {
      return "光谱波长必须是严格递增的数值";
    }
    if (wavelengths && (wavelengths.length !== optical.wavelengths.length ||
      wavelengths.some((value, index) => value !== optical.wavelengths[index]))) {
      return "参与混合的颜料必须使用同一组光谱波长";
    }
    if (!optical.absorption.every(value => Number.isFinite(value) && value >= 0) ||
      !optical.scattering.every(value => Number.isFinite(value) && value > 0)) {
      return "光谱吸收和散射数据超出有效范围";
    }
    if (!optical.calibration || typeof optical.calibration !== "object") {
      return "颜料缺少媒介条件校准记录";
    }
    return null;
  }

  function validateCalibration(pigments, fields, conditions) {
    if (!conditions || typeof conditions !== "object") return "缺少本次调色的材料条件";
    for (const field of fields) {
      if (conditions[field] === undefined || conditions[field] === null) {
        return `缺少调色条件：${field}`;
      }
      for (const pigment of pigments) {
        const calibrated = pigment.opticalData.calibration[field];
        const matches = typeof conditions[field] === "number"
          ? sameValue(calibrated, conditions[field])
          : calibrated === conditions[field];
        if (!matches) return `当前条件 ${field} 超出颜料实测校准范围`;
      }
    }
    return null;
  }

  function finiteLayerReflectance(absorption, scattering, thicknessMm, substrate) {
    if (!Number.isFinite(thicknessMm) || thicknessMm <= 0) return null;
    const ratio = absorption / scattering;
    const root = Math.sqrt(ratio * (ratio + 2));
    const rInfinity = Math.max(0, Math.min(1, 1 + ratio - root));
    const decay = Math.exp(-2 * root * scattering * thicknessMm);
    const denominator = Math.max(EPSILON, 1 - rInfinity * rInfinity * decay);
    const layerReflectance = rInfinity * (1 - decay) / denominator;
    const layerTransmittance = (1 - rInfinity * rInfinity) * Math.sqrt(decay) / denominator;
    const combined = layerReflectance +
      (layerTransmittance ** 2 * substrate) /
      Math.max(EPSILON, 1 - layerReflectance * substrate);
    return Math.max(0, Math.min(1, combined));
  }

  function mixOpticalConstants(ratios, pigmentById, channel, index) {
    let absorption = 0;
    let scattering = 0;
    for (const item of ratios) {
      const optical = pigmentById.get(item.pigmentId).opticalData;
      absorption += optical.absorption[index] * item.ratio;
      scattering += optical.scattering[index] * item.ratio;
    }
    return { absorption, scattering };
  }

  function deltaE2000(left, right) {
    if (!left || !right || !["L", "a", "b"].every(key =>
      Number.isFinite(left[key]) && Number.isFinite(right[key]))) return null;
    const { L: l1, a: a1, b: b1 } = left;
    const { L: l2, a: a2, b: b2 } = right;
    const c1 = Math.hypot(a1, b1), c2 = Math.hypot(a2, b2);
    const cBar = (c1 + c2) / 2;
    const g = 0.5 * (1 - Math.sqrt(cBar ** 7 / (cBar ** 7 + 25 ** 7)));
    const ap1 = (1 + g) * a1, ap2 = (1 + g) * a2;
    const cp1 = Math.hypot(ap1, b1), cp2 = Math.hypot(ap2, b2);
    const hp = (a, b) => {
      if (Math.abs(a) + Math.abs(b) < EPSILON) return 0;
      const angle = Math.atan2(b, a) * 180 / Math.PI;
      return angle < 0 ? angle + 360 : angle;
    };
    const hp1 = hp(ap1, b1), hp2 = hp(ap2, b2);
    const deltaL = l2 - l1, deltaC = cp2 - cp1;
    let deltaHAngle = hp2 - hp1;
    if (cp1 * cp2 < EPSILON) deltaHAngle = 0;
    else if (deltaHAngle > 180) deltaHAngle -= 360;
    else if (deltaHAngle < -180) deltaHAngle += 360;
    const deltaH = 2 * Math.sqrt(cp1 * cp2) * Math.sin(deltaHAngle * Math.PI / 360);
    const lBar = (l1 + l2) / 2, cpBar = (cp1 + cp2) / 2;
    let hpBar = hp1 + hp2;
    if (cp1 * cp2 < EPSILON) hpBar = hp1 + hp2;
    else if (Math.abs(hp1 - hp2) <= 180) hpBar /= 2;
    else if (hp1 + hp2 < 360) hpBar = (hp1 + hp2 + 360) / 2;
    else hpBar = (hp1 + hp2 - 360) / 2;
    const t = 1 - 0.17 * Math.cos((hpBar - 30) * Math.PI / 180) +
      0.24 * Math.cos(2 * hpBar * Math.PI / 180) +
      0.32 * Math.cos((3 * hpBar + 6) * Math.PI / 180) -
      0.20 * Math.cos((4 * hpBar - 63) * Math.PI / 180);
    const deltaTheta = 30 * Math.exp(-(((hpBar - 275) / 25) ** 2));
    const cpBar7 = cpBar ** 7;
    const rc = 2 * Math.sqrt(cpBar7 / (cpBar7 + 25 ** 7));
    const sl = 1 + 0.015 * (lBar - 50) ** 2 / Math.sqrt(20 + (lBar - 50) ** 2);
    const sc = 1 + 0.045 * cpBar;
    const sh = 1 + 0.015 * cpBar * t;
    const rt = -Math.sin(2 * deltaTheta * Math.PI / 180) * rc;
    return Math.sqrt(
      (deltaL / sl) ** 2 + (deltaC / sc) ** 2 + (deltaH / sh) ** 2 +
      rt * (deltaC / sc) * (deltaH / sh)
    );
  }

  function reflectanceToXyz(wavelengths, reflectance) {
    const rows = cieData && cieData.data;
    if (!Array.isArray(rows) || !Array.isArray(wavelengths) ||
      !Array.isArray(reflectance) || wavelengths.length !== reflectance.length) return null;
    const spectral = new Map(wavelengths.map((wavelength, index) => [wavelength, reflectance[index]]));
    if (rows.some(row => !spectral.has(row[0]))) return null;
    let x = 0, y = 0, z = 0, whiteY = 0;
    for (const [wavelength, xBar, yBar, zBar, illuminant] of rows) {
      const value = spectral.get(wavelength);
      if (!Number.isFinite(value) || value < 0 || value > 1) return null;
      x += value * illuminant * xBar;
      y += value * illuminant * yBar;
      z += value * illuminant * zBar;
      whiteY += illuminant * yBar;
    }
    if (whiteY <= EPSILON) return null;
    return [
      x / whiteY,
      y / whiteY,
      z / whiteY
    ];
  }

  function reflectanceToLab(wavelengths, reflectance) {
    const xyz = reflectanceToXyz(wavelengths, reflectance);
    return xyz ? colorScience.xyzToLab(xyz) : null;
  }

  function reflectanceToSrgb(wavelengths, reflectance) {
    const xyz = reflectanceToXyz(wavelengths, reflectance);
    if (!xyz) return null;
    const [x, y, z] = xyz;
    const linear = [
      3.2404542 * x - 1.5371385 * y - 0.4985314 * z,
      -0.969266 * x + 1.8760108 * y + 0.041556 * z,
      0.0556434 * x - 0.2040259 * y + 1.0572252 * z
    ];
    const clipped = linear.some(value => value < 0 || value > 1);
    const channels = linear.map(value => {
      const bounded = Math.max(0, Math.min(1, value));
      const encoded = bounded <= 0.0031308
        ? 12.92 * bounded
        : 1.055 * bounded ** (1 / 2.4) - 0.055;
      return Math.round(encoded * 255);
    });
    return {
      hex: `#${channels.map(value => value.toString(16).padStart(2, "0")).join("").toUpperCase()}`,
      clipped
    };
  }

  function resultFromReflectance({ medium, wavelengths, reflectance, predictionModel, details }) {
    const predictedLab = reflectanceToLab(wavelengths, reflectance);
    const predictedSrgb = reflectanceToSrgb(wavelengths, reflectance);
    return {
      status: "ESTIMATED",
      medium,
      recipe: null,
      reflectance,
      wavelengths,
      predictedLab,
      predictedColor: predictedSrgb && predictedSrgb.hex,
      predictedColorGamutClipped: predictedSrgb ? predictedSrgb.clipped : null,
      deltaE00: null,
      confidence: "LOW",
      validationStatus: "UNVALIDATED",
      dataSource: "基于可追溯的实测光谱参数进行 Kubelka–Munk 预测，尚无该条件下的配方验证实验",
      predictionModel,
      details: details || null
    };
  }

  return {
    insufficient,
    validateRatios,
    validatePigment,
    validateCalibration,
    finiteLayerReflectance,
    mixOpticalConstants,
    deltaE2000,
    reflectanceToXyz,
    reflectanceToLab,
    reflectanceToSrgb,
    resultFromReflectance
  };
});
