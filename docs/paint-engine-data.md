# 颜料调色引擎数据要求

## 当前数据状态

内置与用户自定义颜料目前只有用于界面展示的名称、媒介和 HEX 色值。HEX 是屏幕颜色，不包含颜料的光谱吸收、散射、着色力或遮盖力。因此，这些记录不能作为 Kubelka–Munk 参数使用，调色优化器必须返回 `INSUFFICIENT_DATA`，且不得保存配方。

引擎测试中的光谱是合成夹具，只用于覆盖计算和拒绝条件；它们不是颜料测量数据，不应导入产品颜料库，也不能证明预测准确度。

## 颜料记录

```json
{
  "id": "manufacturer-product-medium",
  "name": "产品颜料名称",
  "pigmentIndex": null,
  "brand": "品牌",
  "productName": "产品名称",
  "medium": "丙烯",
  "referenceHex": "#000000",
  "lab": null,
  "measurementStatus": "UNMEASURED",
  "dataSource": null,
  "opticalData": {
    "wavelengths": [],
    "absorption": [],
    "scattering": [],
    "calibration": null
  },
  "properties": {
    "transparency": null,
    "tintingStrength": null,
    "opacity": null,
    "granulation": null,
    "lightfastness": null,
    "undertone": null
  }
}
```

只有 `measurementStatus: "MEASURED"` 且含有可追溯的仪器来源、同一波长网格上的实测吸收/散射参数及对应媒介校准时，颜料记录才可进入该媒介模型。不能依据名称、色号或 HEX 推定缺失字段。

## 混色实验记录

```json
{
  "experimentId": "lab-run-id",
  "medium": "丙烯",
  "pigmentIds": ["pigment-a", "pigment-b"],
  "pigmentMassRatios": [0.7, 0.3],
  "waterMassRatio": null,
  "mediumAdditiveMassRatio": 0.15,
  "substrateId": "measured-substrate",
  "substrateReflectance": [],
  "mixingMethod": "homogeneous",
  "layerCount": 1,
  "wetLab": null,
  "dryLab": { "L": 0, "a": 0, "b": 0 },
  "measurementConditions": {
    "illuminant": "D65",
    "observer": "2-degree",
    "instrumentId": "instrument-id",
    "filmThicknessMm": 0.2
  },
  "validationStatus": "MEASURED",
  "dataSource": "实验记录或仪器报告的可追溯编号"
}
```

水彩、丙烯和油画必须分别采集对应的底材、稀释/媒介剂、膜厚和干燥条件。水彩叠色还应逐层保存颜料比例与膜厚。实验记录不可由模型或语言模型合成。

## 当前结果解释

- `INSUFFICIENT_DATA`：没有匹配的实测光谱或媒介校准，不输出比例。
- `PREDICTED_MATCH`：模型搜索的预测色差较低；结果仍是估算，未经实物配方验证。
- `APPROXIMATE`：模型找到较接近的估算比例，报告预测色差。
- `UNACHIEVABLE`：当前离散模型搜索没有找到达到阈值的配方，不代表已通过真实实验穷尽证明不可调。

CIE D65/1931 2°观察者数据只负责将反射光谱转换为 Lab；它不是颜料数据，也不能替代光谱测量或实验校准。
