((root, factory) => {
  const common = typeof module === "object" && module.exports
    ? require("./paint-common.js")
    : root.PalettePaintCommon;
  const api = factory(common);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PaletteWatercolorEngine = api;
})(globalThis, common => {
  const MEDIUM = "水彩";
  const MODEL_MIX = "WATERCOLOR_WASH_KM";
  const MODEL_LAYER = "WATERCOLOR_LAYER_KM";

  function predictWatercolor({ pigments = [], ratios, conditions = {} } = {}) {
    const operation = conditions.operation || "mix";
    const model = operation === "layer" ? MODEL_LAYER : MODEL_MIX;
    const fail = reason => common.insufficient(reason, MEDIUM, model);
    if (!Array.isArray(pigments) || !pigments.length) return fail("没有提供水彩颜料数据");
    if (!["mix", "layer"].includes(operation)) return fail("水彩操作类型必须是混合或分层叠色");
    const wavelengths = pigments[0].opticalData && pigments[0].opticalData.wavelengths;
    for (const pigment of pigments) {
      const error = common.validatePigment(pigment, MEDIUM, wavelengths);
      if (error) return fail(error);
    }
    const fields = ["paperId", "waterMassRatio", "dryingState"];
    const calibrationError = common.validateCalibration(pigments, fields, conditions);
    if (calibrationError) return fail(calibrationError);
    if (!Array.isArray(conditions.paperReflectance) ||
      conditions.paperReflectance.length !== wavelengths.length ||
      conditions.paperReflectance.some(value => !Number.isFinite(value) || value < 0 || value > 1)) {
      return fail("缺少与光谱波长对应的实测纸张反射率");
    }
    const byId = new Map(pigments.map(pigment => [pigment.id, pigment]));
    let layers;
    if (operation === "layer") {
      if (!Array.isArray(conditions.layers) || !conditions.layers.length) {
        return fail("分层叠色需要逐层颜料比例与涂层厚度");
      }
      layers = conditions.layers;
    } else {
      const ratioError = common.validateRatios(ratios, pigments);
      if (ratioError) return fail(ratioError);
      if (!Number.isFinite(conditions.thicknessMm) || conditions.thicknessMm <= 0) {
        return fail("混合水彩需要已校准的涂层厚度");
      }
      layers = [{ ratios, thicknessMm: conditions.thicknessMm }];
    }
    let reflectance = [...conditions.paperReflectance];
    for (const layer of layers) {
      const ratioError = common.validateRatios(layer.ratios, pigments);
      if (ratioError) return fail(ratioError);
      if (!Number.isFinite(layer.thicknessMm) || layer.thicknessMm <= 0) {
        return fail("每层水彩都需要有效的涂层厚度");
      }
      reflectance = reflectance.map((substrate, index) => {
        const { absorption, scattering } =
          common.mixOpticalConstants(layer.ratios, byId, "watercolor", index);
        // Water dilution changes the optical path; the water ratio must match calibration.
        const dilutedScattering = scattering / (1 + conditions.waterMassRatio);
        const dilutedAbsorption = absorption / (1 + conditions.waterMassRatio);
        return common.finiteLayerReflectance(
          dilutedAbsorption,
          dilutedScattering,
          layer.thicknessMm,
          substrate
        );
      });
      if (reflectance.some(value => !Number.isFinite(value))) return fail("水彩叠色预测出现无效反射率");
    }
    return common.resultFromReflectance({
      medium: MEDIUM,
      wavelengths,
      reflectance,
      predictionModel: model,
      details: { operation, paperId: conditions.paperId, waterMassRatio: conditions.waterMassRatio }
    });
  }

  return { predictWatercolor };
});
