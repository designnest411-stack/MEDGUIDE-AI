import type { RadiographQcSummary } from "@/lib/agents/types";

export interface RadiographQcResult extends RadiographQcSummary {
  aspectRatio: number;
  coloredPixelFraction: number;
  clippedFraction: number;
}

/**
 * Deterministic client-side Radiograph Pre-Flight Quality & Out-of-Distribution (OOD) Gate.
 * Checks resolution, aspect ratio, grayscale achromaticity (rejects colorful photos/charts),
 * dynamic range, and clipped exposure before running inference or transmitting bytes.
 */
export function assessRadiographPixels(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
): RadiographQcResult {
  const warnings: string[] = [];
  const aspectRatio = width / Math.max(1, height);
  const minDim = Math.min(width, height);

  if (width <= 0 || height <= 0 || pixels.length < width * height * 4) {
    return {
      passed: false,
      width,
      height,
      saturation: 0,
      contrastRange: 0,
      aspectRatio,
      coloredPixelFraction: 0,
      clippedFraction: 0,
      warnings: [],
      rejectionReason: "Invalid or corrupted image pixel buffer.",
    };
  }

  if (minDim < 224) {
    return {
      passed: false,
      width,
      height,
      saturation: 0,
      contrastRange: 0,
      aspectRatio,
      coloredPixelFraction: 0,
      clippedFraction: 0,
      warnings: [],
      rejectionReason: `Resolution too low (${width}x${height}). Upload a radiograph at least 224x224 px.`,
    };
  }

  if (minDim < 384) {
    warnings.push(
      `Low resolution (${width}x${height}): subtle interstitial or nodular findings may be obscured.`,
    );
  }

  if (aspectRatio < 0.45 || aspectRatio > 2.2) {
    return {
      passed: false,
      width,
      height,
      saturation: 0,
      contrastRange: 0,
      aspectRatio,
      coloredPixelFraction: 0,
      clippedFraction: 0,
      warnings,
      rejectionReason: `Extreme aspect ratio (${aspectRatio.toFixed(2)}): expected a PA/AP or lateral chest radiograph frame.`,
    };
  }

  // Uniformly stride sample pixels (up to ~8,000 samples) for fast O(1)-feel execution
  const totalPixels = width * height;
  const step = Math.max(1, Math.floor(totalPixels / 8000));
  let samples = 0;
  let sumChroma = 0;
  let coloredCount = 0;
  let clippedCount = 0;
  let minLum = 255;
  let maxLum = 0;
  let prevLum = -1;
  let edgeAccum = 0;

  for (let p = 0; p < totalPixels; p += step) {
    const idx = p * 4;
    const r = pixels[idx] ?? 0;
    const g = pixels[idx + 1] ?? 0;
    const b = pixels[idx + 2] ?? 0;

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const chroma = (maxC - minC) / 255;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;

    sumChroma += chroma;
    if (chroma > 0.14) coloredCount++;
    if (lum <= 3 || lum >= 252) clippedCount++;
    if (lum < minLum) minLum = lum;
    if (lum > maxLum) maxLum = lum;
    if (prevLum >= 0) edgeAccum += Math.abs(lum - prevLum);
    prevLum = lum;
    samples++;
  }

  const meanSat = Number((sumChroma / Math.max(1, samples)).toFixed(4));
  const coloredPixelFraction = Number((coloredCount / Math.max(1, samples)).toFixed(4));
  const clippedFraction = Number((clippedCount / Math.max(1, samples)).toFixed(4));
  const contrastRange = Math.round(maxLum - minLum);
  const meanStepEdge = edgeAccum / Math.max(1, samples - 1);

  if (meanSat > 0.12 || coloredPixelFraction > 0.3) {
    return {
      passed: false,
      width,
      height,
      saturation: meanSat,
      contrastRange,
      aspectRatio,
      coloredPixelFraction,
      clippedFraction,
      warnings,
      rejectionReason: `Out-of-distribution non-radiograph detected (color saturation ${(meanSat * 100).toFixed(1)}%, ${(coloredPixelFraction * 100).toFixed(0)}% chromatic pixels). Chest X-rays must be monochrome.`,
    };
  }

  if (meanSat > 0.04) {
    warnings.push(
      "Slight color cast detected; confirm this image is a monochrome chest radiograph.",
    );
  }

  if (contrastRange < 35 || meanStepEdge < 1.2) {
    return {
      passed: false,
      width,
      height,
      saturation: meanSat,
      contrastRange,
      aspectRatio,
      coloredPixelFraction,
      clippedFraction,
      warnings,
      rejectionReason: `Blank or ultra-low-contrast frame detected (dynamic range ${contrastRange}/255).`,
    };
  }

  if (clippedFraction > 0.92) {
    return {
      passed: false,
      width,
      height,
      saturation: meanSat,
      contrastRange,
      aspectRatio,
      coloredPixelFraction,
      clippedFraction,
      warnings,
      rejectionReason: "Severe exposure clipping (> 92% pure white/black pixels).",
    };
  }

  if (clippedFraction > 0.65) {
    warnings.push("High proportion of pure black/white border or overexposed pixels.");
  }

  return {
    passed: true,
    width,
    height,
    saturation: meanSat,
    contrastRange,
    aspectRatio,
    coloredPixelFraction,
    clippedFraction,
    warnings,
  };
}

/**
 * TorchXRayVision-compatible grayscale center-crop & intensity normalization:
 * Maps 8-bit grayscale intensity [0, 255] -> [-1024, 1024] over targetSize x targetSize.
 */
export function toRadiologyTensor(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  targetSize = 224,
  channels: 1 | 3 = 1,
): Float32Array {
  const cropSide = Math.min(width, height);
  const startX = Math.floor((width - cropSide) / 2);
  const startY = Math.floor((height - cropSide) / 2);
  const plane = new Float32Array(targetSize * targetSize);

  for (let ty = 0; ty < targetSize; ty++) {
    const sy = Math.min(height - 1, startY + Math.floor(((ty + 0.5) * cropSide) / targetSize));
    for (let tx = 0; tx < targetSize; tx++) {
      const sx = Math.min(width - 1, startX + Math.floor(((tx + 0.5) * cropSide) / targetSize));
      const idx = (sy * width + sx) * 4;
      const r = pixels[idx] ?? 0;
      const g = pixels[idx + 1] ?? 0;
      const b = pixels[idx + 2] ?? 0;
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      // Scale [0, 255] -> [-1024, 1024] matching TorchXRayVision prepare/normalize
      plane[ty * targetSize + tx] = (gray / 255) * 2048 - 1024;
    }
  }

  if (channels === 1) return plane;
  const out = new Float32Array(3 * targetSize * targetSize);
  out.set(plane, 0);
  out.set(plane, targetSize * targetSize);
  out.set(plane, 2 * targetSize * targetSize);
  return out;
}
