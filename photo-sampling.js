((root, factory) => {
  const colorScience = typeof module === "object" && module.exports
    ? require("./color-science.js")
    : root.PaletteColorScience;
  const api = factory(colorScience);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.PalettePhotoSampling = api;
})(globalThis, colorScience => {
  if (!colorScience) throw new Error("PaletteColorScience must be loaded first");

  const median = values => {
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) / 2;
  };

  const toHex = rgb => `#${rgb.map(value => Math.round(value).toString(16).padStart(2, "0")).join("").toUpperCase()}`;

  function mapViewportPointToImage(viewportX, viewportY, transform = {}) {
    const zoom = Math.max(1, Number(transform.zoom) || 1);
    const panX = Number(transform.panX) || 0;
    const panY = Number(transform.panY) || 0;
    return {
      x: Math.max(0, Math.min(1, 0.5 + (viewportX - 0.5 - panX) / zoom)),
      y: Math.max(0, Math.min(1, 0.5 + (viewportY - 0.5 - panY) / zoom)),
    };
  }

  function mapViewportPointToContainImage(viewportX, viewportY, transform = {}, imageBox = {}) {
    const panelPoint = mapViewportPointToImage(viewportX, viewportY, transform);
    const left = Number(imageBox.left) || 0;
    const top = Number(imageBox.top) || 0;
    const width = Number(imageBox.width) || 1;
    const height = Number(imageBox.height) || 1;
    if (panelPoint.x < left || panelPoint.x > left + width
      || panelPoint.y < top || panelPoint.y > top + height) return null;
    return {
      x: Math.max(0, Math.min(1, (panelPoint.x - left) / width)),
      y: Math.max(0, Math.min(1, (panelPoint.y - top) / height)),
    };
  }

  function mapViewportPointToCoverImage(viewportX, viewportY, transform = {}, imageBox = {}) {
    const panelPoint = mapViewportPointToImage(viewportX, viewportY, transform);
    const left = Number(imageBox.left) || 0;
    const top = Number(imageBox.top) || 0;
    const width = Number(imageBox.width) || 1;
    const height = Number(imageBox.height) || 1;
    return {
      x: Math.max(0, Math.min(1, (panelPoint.x - left) / width)),
      y: Math.max(0, Math.min(1, (panelPoint.y - top) / height)),
    };
  }

  function mapPinchTransform(transform, startCenter, currentCenter, startDistance, currentDistance) {
    const initialZoom = Math.max(1, Number(transform.zoom) || 1);
    const initialPanX = Number(transform.panX) || 0;
    const initialPanY = Number(transform.panY) || 0;
    const scale = Math.max(0.01, currentDistance / Math.max(1, startDistance));
    const zoom = Math.max(1, Math.min(3, initialZoom * scale));
    const sourceX = 0.5 + (startCenter.x - 0.5 - initialPanX) / initialZoom;
    const sourceY = 0.5 + (startCenter.y - 0.5 - initialPanY) / initialZoom;
    const limit = (zoom - 1) / 2;
    const panX = Math.max(-limit, Math.min(limit, currentCenter.x - 0.5 - zoom * (sourceX - 0.5)));
    const panY = Math.max(-limit, Math.min(limit, currentCenter.y - 0.5 - zoom * (sourceY - 0.5)));
    return {
      zoom: Number(zoom.toFixed(6)),
      panX: Number(panX.toFixed(6)),
      panY: Number(panY.toFixed(6)),
    };
  }

  function sampleRegionMedian(imageData, centerX, centerY, radius = 3) {
    const { width, height, data } = imageData || {};
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1
      || !data || data.length !== width * height * 4) {
      throw new TypeError("Expected valid RGBA image data");
    }
    if (!Number.isFinite(centerX) || !Number.isFinite(centerY) || !Number.isFinite(radius) || radius < 0) {
      throw new TypeError("Expected a valid sample point and radius");
    }

    const x = Math.max(0, Math.min(width - 1, Math.floor(centerX)));
    const y = Math.max(0, Math.min(height - 1, Math.floor(centerY)));
    const extent = Math.min(64, Math.floor(radius));
    const channels = [[], [], []];

    for (let py = Math.max(0, y - extent); py <= Math.min(height - 1, y + extent); py += 1) {
      for (let px = Math.max(0, x - extent); px <= Math.min(width - 1, x + extent); px += 1) {
        const offset = (py * width + px) * 4;
        if (data[offset + 3] < 128) continue;
        for (let channel = 0; channel < 3; channel += 1) {
          channels[channel].push(data[offset + channel]);
        }
      }
    }

    const pixelCount = channels[0].length;
    if (!pixelCount) throw new RangeError("Sampling region contains no opaque pixels");

    const rgb = channels.map(median);
    const mad = channels.map((values, index) => median(values.map(value => Math.abs(value - rgb[index]))));
    const resultRgb = rgb.map(Math.round);
    return {
      rgb: resultRgb,
      hex: toHex(resultRgb),
      lab: colorScience.srgbToLab(resultRgb),
      pixelCount,
      method: "median",
      colorSpace: "sRGB",
      sourceProfile: "unknown",
      measurementStatus: "ESTIMATED",
      correctionHint: "如需更接近实物，请在中性自然光下拍摄，避免阴影与反光；当前照片色彩配置文件未知。",
      dispersion: {
        mad: { r: mad[0], g: mad[1], b: mad[2] }
      }
    };
  }

  return {
    sampleRegionMedian,
    mapViewportPointToImage,
    mapViewportPointToContainImage,
    mapViewportPointToCoverImage,
    mapPinchTransform
  };
});
