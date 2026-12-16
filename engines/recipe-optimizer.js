((root, factory) => {
  const common = typeof module === "object" && module.exports
    ? require("./paint-common.js")
    : root.PalettePaintCommon;
  const screenEstimator = typeof module === "object" && module.exports
    ? require("./screen-pigment-estimator.js")
    : root.PaletteScreenPigmentEstimator;
  const engines = typeof module === "object" && module.exports
    ? {
      水彩: require("./watercolor-engine.js").predictWatercolor,
      丙烯: require("./acrylic-engine.js").predictAcrylic,
      油画: require("./oil-engine.js").predictOil
    }
    : {
      水彩: root.PaletteWatercolorEngine.predictWatercolor,
      丙烯: root.PaletteAcrylicEngine.predictAcrylic,
      油画: root.PaletteOilEngine.predictOil
    };
  const api = factory(common, engines, screenEstimator);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PaletteRecipeOptimizer = api;
})(globalThis, (common, engines, screenEstimator) => {
  const STEP = 0.05;
  const MIN_COMPONENTS = 2;
  const MAX_COMPONENTS = 4;
  const ACCURATE_DELTA_E = 2;
  const APPROXIMATE_DELTA_E = 5;

  function result(status, reason, extra = {}) {
    return {
      status,
      recipe: null,
      predictedLab: null,
      predictedColor: null,
      deltaE00: null,
      confidence: status === "INSUFFICIENT_DATA" ? "NONE" : "LOW",
      validationStatus: "UNVALIDATED",
      dataSource: status === "INSUFFICIENT_DATA"
        ? "未生成混色预测；需要可追溯的实测光谱和匹配媒介校准"
        : null,
      reason,
      ...extra
    };
  }

  function combinations(items, size, start = 0, prefix = [], output = []) {
    if (prefix.length === size) {
      output.push(prefix);
      return output;
    }
    for (let index = start; index <= items.length - (size - prefix.length); index++) {
      combinations(items, size, index + 1, [...prefix, items[index]], output);
    }
    return output;
  }

  function weightVectors(size, slots = Math.round(1 / STEP), prefix = [], output = []) {
    if (size === 1) {
      output.push([...prefix, slots]);
      return output;
    }
    for (let amount = 1; amount <= slots - size + 1; amount++) {
      weightVectors(size - 1, slots - amount, [...prefix, amount], output);
    }
    return output;
  }

  function optimizeRecipe({ medium, targetLab, pigments = [], conditions = {} } = {}) {
    if (!engines[medium]) return result("INSUFFICIENT_DATA", "未找到该媒介的独立调色引擎", { medium });
    if (!targetLab || !["L", "a", "b"].every(key => Number.isFinite(targetLab[key]))) {
      return result("INSUFFICIENT_DATA", "目标颜色缺少有效的 CIELAB 数据", { medium });
    }
    if (!Array.isArray(pigments) || pigments.length < MIN_COMPONENTS) {
      return result("INSUFFICIENT_DATA", "至少需要两种已选择颜料才能搜索混合配方", { medium });
    }
    const measuredErrors = pigments.map(pigment => ({
      pigment,
      error: common.validatePigment(pigment, medium)
    })).filter(item => item.error);
    const useMeasuredModel = measuredErrors.length === 0;
    const predictor = useMeasuredModel ? engines[medium] : ({
      水彩: screenEstimator.predictHexMix,
      丙烯: screenEstimator.predictHexMix,
      油画: screenEstimator.predictHexMix
    })[medium];
    if (!useMeasuredModel) {
      const invalid = pigments.find(pigment => !/^#[0-9a-f]{6}$/i.test(pigment.color || ""));
      if (invalid) {
        const missing = measuredErrors[0];
        return result(
          "INSUFFICIENT_DATA",
          `${invalid.name || invalid.id} 缺少有效 HEX 基础颜色，无法进行估算`,
          { medium, dataSource: missing?.error || "缺少实测数据和可用的 HEX 基础颜色" }
        );
      }
    } else {
      const wavelengths = pigments[0].opticalData.wavelengths;
      if (pigments.some(pigment => pigment.opticalData.wavelengths.length !== wavelengths.length ||
        pigment.opticalData.wavelengths.some((value, index) => value !== wavelengths[index]))) {
        return result("INSUFFICIENT_DATA", "所选颜料的光谱波长不一致，无法进行组合优化", { medium });
      }
      if (!common.reflectanceToLab(wavelengths, wavelengths.map(() => 1))) {
        return result(
          "INSUFFICIENT_DATA",
          "颜料光谱未覆盖 CIE D65 / 2° 标准观察者所需的 380–780 nm 全波段",
          { medium }
        );
      }
    }
    const candidates = pigments.length <= 10 ? pigments : pigments
      .map(pigment => {
        const prediction = predictor({
          medium,
          pigments: [pigment],
          ratios: [{ pigmentId: pigment.id, ratio: 1 }],
          conditions
        });
        const distance = prediction.predictedLab
          ? common.deltaE2000(targetLab, prediction.predictedLab)
          : Infinity;
        return { pigment, distance };
      })
      .filter(item => Number.isFinite(item.distance))
      .sort((left, right) => left.distance - right.distance)
      .slice(0, 10)
      .map(item => item.pigment);
    let best = null;
    for (let size = MIN_COMPONENTS; size <= Math.min(MAX_COMPONENTS, candidates.length); size++) {
      for (const group of combinations(candidates, size)) {
        for (const slots of weightVectors(size)) {
          const totalSlots = slots.reduce((sum, amount) => sum + amount, 0);
          const ratios = group.map((pigment, index) => ({
            pigmentId: pigment.id,
            ratio: slots[index] / totalSlots
          }));
          const prediction = predictor({ medium, pigments: group, ratios, conditions });
          if (prediction.status !== "ESTIMATED" || !prediction.predictedLab) continue;
          const deltaE00 = common.deltaE2000(targetLab, prediction.predictedLab);
          if (deltaE00 === null) continue;
          const complexityPenalty = Math.max(0, size - 2) * 0.03;
          const score = deltaE00 + complexityPenalty;
          if (!best || score < best.score) best = { group, ratios, prediction, deltaE00, score };
        }
      }
    }
    if (!best) {
      return result("INSUFFICIENT_DATA", "当前材料条件不足，无法得到可比较的光谱预测", { medium });
    }
    const recipe = best.ratios.map(item => {
      const pigment = best.group.find(entry => entry.id === item.pigmentId);
      return {
        pigmentId: pigment.id,
        name: pigment.name,
        color: pigment.color || null,
        ratio: item.ratio,
        percentage: item.ratio * 100
      };
    });
    const sum = recipe.reduce((total, item) => total + item.percentage, 0);
    recipe[recipe.length - 1].percentage += 100 - sum;
    // A low model-predicted Delta E is not experimental validation.
    const status = !useMeasuredModel
      ? "APPROXIMATE"
      : best.deltaE00 <= ACCURATE_DELTA_E
        ? "PREDICTED_MATCH"
        : best.deltaE00 <= APPROXIMATE_DELTA_E ? "APPROXIMATE" : "UNACHIEVABLE";
    const reason = status === "PREDICTED_MATCH"
      ? "模型预测色差较低，但尚无实物验证，不能视为准确配方"
      : status === "APPROXIMATE"
        ? "找到较接近的估算配方，仍存在可见色差"
        : "当前颜料组合在模型搜索范围内未找到可接受的匹配；这不等同于真实颜料范围的实验验证";
    return {
      status,
      medium,
      recipe: status === "UNACHIEVABLE" && useMeasuredModel ? null : recipe,
      ...(status === "UNACHIEVABLE" && useMeasuredModel ? {} : { bestApproximation: recipe }),
      predictedLab: best.prediction.predictedLab,
      predictedColor: best.prediction.predictedColor,
      predictedColorGamutClipped: best.prediction.predictedColorGamutClipped,
      predictedReflectance: best.prediction.reflectance,
      deltaE00: best.deltaE00,
      confidence: "LOW",
      validationStatus: "UNVALIDATED",
      predictionModel: best.prediction.predictionModel,
      dataSource: best.prediction.dataSource,
      reason,
      suggestion: status === "UNACHIEVABLE"
        ? "尝试补充不同色相、较高明度或较低明度的颜料后重新计算"
        : null
    };
  }

  return { optimizeRecipe };
});
