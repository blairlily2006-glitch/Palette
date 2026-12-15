((root, factory) => {
  const common = typeof module === "object" && module.exports
    ? require("./paint-common.js")
    : root.PalettePaintCommon;
  const api = factory(common);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PaletteOilEngine = api;
})(globalThis, common => {
  const MEDIUM = "油画";
  const MODEL = "OIL_KM_TWO_CONSTANT";

  function predictOil({ pigments = [], ratios, conditions = {} } = {}) {
    const fail = reason => common.insufficient(reason, MEDIUM, MODEL);
    if (!Array.isArray(pigments) || !pigments.length) return fail("没有提供油画颜料数据");
    const wavelengths = pigments[0].opticalData && pigments[0].opticalData.wavelengths;
    for (const pigment of pigments) {
      const error = common.validatePigment(pigment, MEDIUM, wavelengths);
      if (error) return fail(error);
    }
    const ratioError = common.validateRatios(ratios, pigments);
    if (ratioError) return fail(ratioError);
    const calibrationError = common.validateCalibration(
      pigments,
      ["substrateId", "oilMassRatio", "dryingAgeDays", "filmThicknessMm", "dryingState"],
      conditions
    );
    if (calibrationError) return fail(calibrationError);
    if (!Array.isArray(conditions.substrateReflectance) ||
      conditions.substrateReflectance.length !== wavelengths.length ||
      conditions.substrateReflectance.some(value => !Number.isFinite(value) || value < 0 || value > 1)) {
      return fail("缺少与光谱波长对应的实测底材反射率");
    }
    const byId = new Map(pigments.map(pigment => [pigment.id, pigment]));
    const oilFraction = conditions.oilMassRatio / (1 + conditions.oilMassRatio);
    const pigmentFraction = 1 - oilFraction;
    const reflectance = wavelengths.map((_, index) => {
      const { absorption, scattering } =
        common.mixOpticalConstants(ratios, byId, "oil", index);
      // Oil medium is modeled as a measured pigment/oil film over its calibrated ground.
      return common.finiteLayerReflectance(
        absorption * pigmentFraction,
        scattering * pigmentFraction,
        conditions.filmThicknessMm,
        conditions.substrateReflectance[index]
      );
    });
    if (reflectance.some(value => !Number.isFinite(value))) return fail("油画预测出现无效反射率");
    return common.resultFromReflectance({
      medium: MEDIUM,
      wavelengths,
      reflectance,
      predictionModel: MODEL,
      details: {
        substrateId: conditions.substrateId,
        oilMassRatio: conditions.oilMassRatio,
        dryingAgeDays: conditions.dryingAgeDays,
        dryingState: conditions.dryingState
      }
    });
  }

  return { predictOil };
});
