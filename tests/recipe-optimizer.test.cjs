const test = require("node:test");
const assert = require("node:assert/strict");
const { optimizeRecipe } = require("../engines/recipe-optimizer.js");
const { predictAcrylic } = require("../engines/acrylic-engine.js");
const { predictHexMix } = require("../engines/screen-pigment-estimator.js");
const colorScience = require("../color-science.js");

// Synthetic spectra exercise the calculation contract only; they are not pigment measurements.
const wavelengths = Array.from({ length: 41 }, (_, index) => 380 + index * 10);
const conditions = {
  substrateId: "test-substrate",
  substrateReflectance: wavelengths.map(() => 0.92),
  additiveMassRatio: 0.15,
  dryingState: "dry",
  filmThicknessMm: 0.2
};
const calibration = {
  substrateId: conditions.substrateId,
  additiveMassRatio: conditions.additiveMassRatio,
  dryingState: conditions.dryingState,
  filmThicknessMm: conditions.filmThicknessMm
};

function syntheticPigment(id, centerNm, medium = "丙烯") {
  const absorption = wavelengths.map(wavelength =>
    0.85 - 0.72 * Math.exp(-(((wavelength - centerNm) / 58) ** 2))
  );
  return {
    id,
    name: id,
    color: "#888888",
    medium,
    measurementStatus: "MEASURED",
    dataSource: { kind: "spectrophotometer", reference: `SYNTHETIC TEST FIXTURE: ${id}` },
    opticalData: {
      wavelengths,
      absorption,
      scattering: wavelengths.map(() => 1.2),
      calibration
    }
  };
}

const pair = [
  syntheticPigment("blue-fixture", 455),
  syntheticPigment("yellow-fixture", 575)
];

function knownTarget() {
  const prediction = predictAcrylic({
    pigments: pair,
    ratios: [
      { pigmentId: pair[0].id, ratio: 0.5 },
      { pigmentId: pair[1].id, ratio: 0.5 }
    ],
    conditions
  });
  assert.equal(prediction.status, "ESTIMATED");
  return prediction.predictedLab;
}

test("optimizer finds a model match and returns a normalized, nonnegative recipe", () => {
  const result = optimizeRecipe({
    medium: "丙烯",
    targetLab: knownTarget(),
    pigments: pair,
    conditions
  });

  assert.equal(result.status, "PREDICTED_MATCH");
  assert.equal(result.validationStatus, "UNVALIDATED");
  assert.ok(result.deltaE00 <= 2);
  assert.equal(result.recipe.length, 2);
  assert.ok(result.recipe.every(item => item.ratio > 0));
  assert.ok(Math.abs(result.recipe.reduce((sum, item) => sum + item.percentage, 0) - 100) < 1e-9);
  assert.match(result.reason, /尚无实物验证/);
});

test("optimizer reports a near solution as approximate rather than accurate", () => {
  const targetLab = { ...knownTarget(), a: knownTarget().a + 3 };
  const result = optimizeRecipe({ medium: "丙烯", targetLab, pigments: pair, conditions });

  assert.equal(result.status, "APPROXIMATE");
  assert.ok(result.deltaE00 > 2 && result.deltaE00 <= 5);
  assert.ok(result.recipe);
  assert.equal(result.validationStatus, "UNVALIDATED");
});

test("optimizer withholds a recipe outside its searched model range", () => {
  const result = optimizeRecipe({
    medium: "丙烯",
    targetLab: { L: 50, a: 100, b: 100 },
    pigments: pair,
    conditions
  });

  assert.equal(result.status, "UNACHIEVABLE");
  assert.equal(result.recipe, null);
  assert.equal(result.bestApproximation, undefined);
  assert.ok(Number.isFinite(result.deltaE00));
  assert.ok(result.suggestion);
  assert.match(result.reason, /模型搜索/);
});

test("a palette missing the target hue does not receive a fabricated recipe", () => {
  const blueOnlyFamily = [
    syntheticPigment("blue-a", 450),
    syntheticPigment("blue-b", 465)
  ];
  const result = optimizeRecipe({
    medium: "丙烯",
    targetLab: { L: 55, a: 75, b: -70 },
    pigments: blueOnlyFamily,
    conditions
  });

  assert.equal(result.status, "UNACHIEVABLE");
  assert.equal(result.recipe, null);
});

test("one selected pigment fails, while missing spectra with usable HEX falls back to an estimate", () => {
  const onePigment = optimizeRecipe({
    medium: "丙烯",
    targetLab: knownTarget(),
    pigments: pair.slice(0, 1),
    conditions
  });
  assert.equal(onePigment.status, "INSUFFICIENT_DATA");
  assert.equal(onePigment.recipe, null);

  const missingData = optimizeRecipe({
    medium: "丙烯",
    targetLab: knownTarget(),
    pigments: pair.map(pigment => ({ ...pigment, opticalData: undefined })),
    conditions
  });
  assert.equal(missingData.status, "APPROXIMATE");
  assert.ok(missingData.recipe.length >= 2);
  assert.equal(missingData.validationStatus, "UNVALIDATED");
});

test("HEX-only pigments produce a clearly labeled estimated recipe instead of blocking on spectra", () => {
  const pigments = [
    { id: "white", name: "钛白", color: "#F2F0F1" },
    { id: "yellow", name: "柠檬黄", color: "#E6D66B" },
    { id: "green", name: "草绿", color: "#78934C" },
    { id: "blue", name: "湖蓝", color: "#1889BC" }
  ];
  const result = optimizeRecipe({
    medium: "丙烯",
    targetLab: colorScience.srgbToLab(colorScience.hexToRgb("#A8B98A")),
    pigments,
    conditions: {}
  });

  assert.equal(result.status, "APPROXIMATE");
  assert.ok(result.recipe.length >= 2 && result.recipe.length <= 4);
  assert.ok(result.recipe.every(item => item.percentage > 0));
  assert.ok(Math.abs(result.recipe.reduce((sum, item) => sum + item.percentage, 0) - 100) < 1e-9);
  assert.ok(result.predictedColor);
  assert.ok(Number.isFinite(result.deltaE00));
  assert.equal(result.confidence, "LOW");
  assert.equal(result.validationStatus, "UNVALIDATED");
  assert.match(result.dataSource, /HEX.*非实测光谱/);
});

test("HEX surrogate estimates use separate medium models and remain explicitly unvalidated", () => {
  const pigments = [
    { id: "blue", name: "群青", color: "#46577D" },
    { id: "yellow", name: "柠檬黄", color: "#E6D66B" }
  ];
  const ratios = [
    { pigmentId: "blue", ratio: 0.6 },
    { pigmentId: "yellow", ratio: 0.4 }
  ];
  const results = ["水彩", "丙烯", "油画"].map(medium =>
    predictHexMix({ medium, pigments, ratios })
  );

  assert.ok(results.every(result => result.status === "ESTIMATED"));
  assert.ok(results.every(result => result.confidence === "LOW"));
  assert.ok(results.every(result => result.validationStatus === "UNVALIDATED"));
  assert.equal(new Set(results.map(result => result.predictionModel)).size, 3);
  assert.equal(new Set(results.map(result => result.predictedColor)).size, 3);
});

test("optimizer routes each HEX estimate through the selected medium model", () => {
  const pigments = [
    { id: "blue", name: "群青", color: "#46577D" },
    { id: "yellow", name: "柠檬黄", color: "#E6D66B" },
    { id: "white", name: "钛白", color: "#F2F0F1" }
  ];
  const results = ["水彩", "丙烯", "油画"].map(medium =>
    optimizeRecipe({
      medium,
      targetLab: colorScience.srgbToLab(colorScience.hexToRgb("#A8B98A")),
      pigments
    })
  );

  assert.ok(results.every(result => result.status === "APPROXIMATE"));
  assert.deepEqual(results.map(result => result.medium), ["水彩", "丙烯", "油画"]);
  assert.equal(new Set(results.map(result => result.predictionModel)).size, 3);
  assert.ok(results.every(result =>
    Math.abs(result.recipe.reduce((sum, item) => sum + item.percentage, 0) - 100) < 1e-9
  ));
});

test("HEX estimator reports insufficient data when selected pigments lack usable colors", () => {
  const result = optimizeRecipe({
    medium: "油画",
    targetLab: { L: 50, a: 10, b: 20 },
    pigments: [
      { id: "blue", name: "群青", color: "#46577D" },
      { id: "unknown", name: "未录入颜色" }
    ]
  });

  assert.equal(result.status, "INSUFFICIENT_DATA");
  assert.equal(result.recipe, null);
  assert.match(result.reason, /缺少有效 HEX/);
});
