const test = require("node:test");
const assert = require("node:assert/strict");
const { predictWatercolor } = require("../engines/watercolor-engine.js");
const { predictAcrylic } = require("../engines/acrylic-engine.js");
const { predictOil } = require("../engines/oil-engine.js");
const common = require("../engines/paint-common.js");
const colorScience = require("../color-science.js");

const wavelengths = [450, 550, 650];
const basePigment = (id, medium, absorption, scattering, calibration, waveNumbers = wavelengths) => ({
  id,
  name: id,
  medium,
  measurementStatus: "MEASURED",
  dataSource: { kind: "spectrophotometer", reference: `lab:${id}` },
  opticalData: {
    wavelengths: waveNumbers,
    absorption,
    scattering,
    calibration
  }
});

const pigmentRatios = [
  { pigmentId: "blue", ratio: 0.65 },
  { pigmentId: "yellow", ratio: 0.35 }
];

function mediumPigments(medium, calibration) {
  return [
    basePigment("blue", medium, [0.8, 0.4, 0.1], [1.2, 1.1, 0.9], calibration),
    basePigment("yellow", medium, [0.1, 0.4, 0.8], [1.0, 1.1, 1.2], calibration)
  ];
}

test("all media return INSUFFICIENT_DATA for the legacy HEX-only pigment records", () => {
  const legacyPigments = [
    { id: "blue", name: "群青", color: "#46577D", media: ["水彩", "丙烯", "油画"] }
  ];
  const request = {
    pigments: legacyPigments,
    ratios: [{ pigmentId: "blue", ratio: 1 }],
    conditions: {}
  };

  for (const predict of [predictWatercolor, predictAcrylic, predictOil]) {
    const result = predict(request);
    assert.equal(result.status, "INSUFFICIENT_DATA");
    assert.equal(result.recipe, null);
    assert.ok(result.reason);
    assert.equal(result.confidence, "NONE");
    assert.match(result.dataSource, /未生成混色预测/);
  }
});

test("watercolor predicts a layered wash only with matching measured paper, water, and dry-state data", () => {
  const calibration = {
    paperId: "cotton-press-300",
    waterMassRatio: 4,
    dryingState: "dry"
  };
  const result = predictWatercolor({
    pigments: mediumPigments("水彩", calibration),
    conditions: {
      paperId: "cotton-press-300",
      paperReflectance: [0.94, 0.96, 0.93],
      waterMassRatio: 4,
      dryingState: "dry",
      operation: "layer",
      layers: [
        { ratios: [{ pigmentId: "blue", ratio: 1 }], thicknessMm: 0.08 },
        { ratios: [{ pigmentId: "yellow", ratio: 1 }], thicknessMm: 0.06 }
      ]
    }
  });

  assert.equal(result.status, "ESTIMATED");
  assert.equal(result.medium, "水彩");
  assert.equal(result.recipe, null);
  assert.equal(result.predictionModel, "WATERCOLOR_LAYER_KM");
  assert.equal(result.reflectance.length, wavelengths.length);
  assert.ok(result.reflectance.every(value => value >= 0 && value <= 1));
});

test("watercolor refuses to extrapolate across paper or water calibration conditions", () => {
  const calibration = {
    paperId: "cotton-press-300",
    waterMassRatio: 4,
    dryingState: "dry"
  };
  const result = predictWatercolor({
    pigments: mediumPigments("水彩", calibration),
    conditions: {
      paperId: "cellulose-200",
      paperReflectance: [0.94, 0.96, 0.93],
      waterMassRatio: 2,
      dryingState: "dry",
      operation: "mix",
      ratios: pigmentRatios,
      thicknessMm: 0.1
    }
  });
  assert.equal(result.status, "INSUFFICIENT_DATA");
});

test("acrylic predicts from acrylic-specific measured K/S and additive calibration", () => {
  const calibration = {
    substrateId: "gesso-board",
    additiveMassRatio: 0.15,
    dryingState: "dry",
    filmThicknessMm: 0.2
  };
  const result = predictAcrylic({
    pigments: mediumPigments("丙烯", calibration),
    ratios: pigmentRatios,
    conditions: {
      substrateId: "gesso-board",
      substrateReflectance: [0.92, 0.95, 0.9],
      additiveMassRatio: 0.15,
      dryingState: "dry",
      filmThicknessMm: 0.2
    }
  });
  assert.equal(result.status, "ESTIMATED");
  assert.equal(result.medium, "丙烯");
  assert.equal(result.predictionModel, "ACRYLIC_KM_TWO_CONSTANT");
  assert.ok(result.reflectance.every(value => value >= 0 && value <= 1));
});

test("oil engine requires oil-specific additive, substrate, thickness, and drying-age calibration", () => {
  const calibration = {
    substrateId: "linen-primed",
    oilMassRatio: 0.2,
    dryingAgeDays: 30,
    filmThicknessMm: 0.15,
    dryingState: "dry"
  };
  const pigments = mediumPigments("油画", calibration);
  const valid = predictOil({
    pigments,
    ratios: pigmentRatios,
    conditions: {
      substrateId: "linen-primed",
      substrateReflectance: [0.92, 0.95, 0.9],
      oilMassRatio: 0.2,
      dryingAgeDays: 30,
      filmThicknessMm: 0.15,
      dryingState: "dry"
    }
  });
  assert.equal(valid.status, "ESTIMATED");
  assert.equal(valid.predictionModel, "OIL_KM_TWO_CONSTANT");

  const mismatched = predictOil({
    pigments,
    ratios: pigmentRatios,
    conditions: {
      substrateId: "linen-primed",
      substrateReflectance: [0.92, 0.95, 0.9],
      oilMassRatio: 0.2,
      dryingAgeDays: 2,
      filmThicknessMm: 0.15,
      dryingState: "dry"
    }
  });
  assert.equal(mismatched.status, "INSUFFICIENT_DATA");
});

test("engines reject negative, incomplete, and non-normalized pigment ratios", () => {
  const calibration = {
    substrateId: "gesso-board",
    additiveMassRatio: 0.15,
    dryingState: "dry",
    filmThicknessMm: 0.2
  };
  const result = predictAcrylic({
    pigments: mediumPigments("丙烯", calibration),
    ratios: [{ pigmentId: "blue", ratio: 1.2 }, { pigmentId: "yellow", ratio: -0.2 }],
    conditions: {
      substrateId: "gesso-board",
      substrateReflectance: [0.92, 0.95, 0.9],
      additiveMassRatio: 0.15,
      dryingState: "dry",
      filmThicknessMm: 0.2
    }
  });
  assert.equal(result.status, "INSUFFICIENT_DATA");
});

test("D65 perfect diffuser converts to the CIELAB reference white", () => {
  const wavelengths = Array.from({ length: 41 }, (_, index) => 380 + index * 10);
  const lab = common.reflectanceToLab(wavelengths, wavelengths.map(() => 1));
  assert.ok(Math.abs(lab.L - 100) < 0.01);
  assert.ok(Math.abs(lab.a) < 0.1);
  assert.ok(Math.abs(lab.b) < 0.1);
});

test("CIEDE2000 matches a published reference pair", () => {
  const left = { L: 50, a: 2.6772, b: -79.7751 };
  const right = { L: 50, a: 0, b: -82.7485 };
  assert.ok(Math.abs(common.deltaE2000(left, right) - 2.0425) < 0.0001);
});

test("RGB color conversion uses the standard sRGB transfer curve and D65 Lab white", () => {
  const white = colorScience.srgbToLab([255, 255, 255]);
  assert.ok(Math.abs(white.L - 100) < 0.01);
  assert.ok(Math.abs(white.a) < 0.01);
  assert.ok(Math.abs(white.b) < 0.01);
});

test("same measured K/S spectra use distinct watercolor, acrylic, and oil conditions", () => {
  const wavelengths = Array.from({ length: 41 }, (_, index) => 380 + index * 10);
  const baseAbsorption = wavelengths.map(wavelength =>
    0.8 - 0.55 * Math.exp(-(((wavelength - 520) / 85) ** 2))
  );
  const baseScattering = wavelengths.map(() => 1.25);
  const ratios = [{ pigmentId: "test-pigment", ratio: 1 }];
  const pigmentFor = (medium, calibration) => basePigment(
    "test-pigment",
    medium,
    baseAbsorption,
    baseScattering,
    calibration,
    wavelengths
  );
  const paperReflectance = wavelengths.map(() => 0.97);
  const substrateReflectance = wavelengths.map(() => 0.92);

  const watercolorConditions = {
    paperId: "paper",
    paperReflectance,
    waterMassRatio: 1.5,
    dryingState: "dry",
    operation: "mix",
    thicknessMm: 0.18
  };
  const acrylicConditions = {
    substrateId: "board",
    substrateReflectance,
    additiveMassRatio: 0.1,
    dryingState: "dry",
    filmThicknessMm: 0.18
  };
  const oilConditions = {
    substrateId: "canvas",
    substrateReflectance,
    oilMassRatio: 0.25,
    dryingAgeDays: 30,
    filmThicknessMm: 0.18,
    dryingState: "dry"
  };

  const results = [
    predictWatercolor({
      pigments: [pigmentFor("水彩", {
        paperId: "paper",
        waterMassRatio: 1.5,
        dryingState: "dry"
      })],
      ratios,
      conditions: watercolorConditions
    }),
    predictAcrylic({
      pigments: [pigmentFor("丙烯", {
        substrateId: "board",
        additiveMassRatio: 0.1,
        dryingState: "dry",
        filmThicknessMm: 0.18
      })],
      ratios,
      conditions: acrylicConditions
    }),
    predictOil({
      pigments: [pigmentFor("油画", {
        substrateId: "canvas",
        oilMassRatio: 0.25,
        dryingAgeDays: 30,
        filmThicknessMm: 0.18,
        dryingState: "dry"
      })],
      ratios,
      conditions: oilConditions
    })
  ];

  assert.deepEqual(results.map(result => result.status), ["ESTIMATED", "ESTIMATED", "ESTIMATED"]);
  assert.equal(new Set(results.map(result => result.predictionModel)).size, 3);
  assert.ok(results[0].predictedLab.L !== results[1].predictedLab.L);
  assert.ok(results[1].predictedLab.L !== results[2].predictedLab.L);
  assert.ok(results[0].predictedLab.L !== results[2].predictedLab.L);
});
