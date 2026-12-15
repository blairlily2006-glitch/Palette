const test = require("node:test");
const assert = require("node:assert/strict");
const { optimizeRecipe } = require("../engines/recipe-optimizer.js");
const { predictAcrylic } = require("../engines/acrylic-engine.js");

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

test("one selected pigment and incomplete optical data both fail closed", () => {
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
  assert.equal(missingData.status, "INSUFFICIENT_DATA");
  assert.equal(missingData.recipe, null);
});
