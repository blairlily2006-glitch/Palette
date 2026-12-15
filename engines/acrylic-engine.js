((root, factory) => {
  const common = typeof module === "object" && module.exports
    ? require("./paint-common.js")
    : root.PalettePaintCommon;
  const api = factory(common);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PaletteAcrylicEngine = api;
})(globalThis, common => {
  const MEDIUM = "丙烯";
  const MODEL = "ACRYLIC_KM_TWO_CONSTANT";

  function predictAcrylic({ pigments = [], ratios, conditions = {} } = {}) {
    const fail = reason => common.insufficient(reason, MEDIUM, MODEL);
    if (!Array.isArray(pigments) || !pigments.length) return fail("没有提供丙烯颜料数据");
    const wavelengths = pigments[0].opticalData && pigments[0].opticalData.wavelengths;
    for (const pigment of pigments) {
      const error = common.validatePigment(pigment, MEDIUM, wavelengths);
      if (error) return fail(error);
    }
    const ratioError = common.validateRatios(ratios, pigments);
    if (ratioError) return fail(ratioError);
    const calibrationError = common.validateCalibration(
      pigments,
      ["substrateId", "additiveMassRatio", "dryingState", "filmThicknessMm"],
      conditions
    );
    if (calibrationError) return fail(calibrationError);
    if (!Array.isArray(conditions.substrateReflectance) ||
      conditions.substrateReflectance.length !== wavelengths.length ||
      conditions.substrateReflectance.some(value => !Number.isFinite(value) || value < 0 || value > 1)) {
      return fail("缺少与光谱波长对应的实测底材反射率");
    }
    const byId = new Map(pigments.map(pigment => [pigment.id, pigment]));
    const reflectance = wavelengths.map((_, index) => {
      const { absorption, scattering } =
        common.mixOpticalConstants(ratios, byId, "acrylic", index);
      return common.finiteLayerReflectance(
        absorption,
        scattering,
        conditions.filmThicknessMm,
        conditions.substrateReflectance[index]
      );
    });
    if (reflectance.some(value => !Number.isFinite(value))) return fail("丙烯预测出现无效反射率");
    return common.resultFromReflectance({
      medium: MEDIUM,
      wavelengths,
      reflectance,
      predictionModel: MODEL,
      details: {
        substrateId: conditions.substrateId,
        additiveMassRatio: conditions.additiveMassRatio,
        dryingState: conditions.dryingState
      }
    });
  }

  return { predictAcrylic };
});
