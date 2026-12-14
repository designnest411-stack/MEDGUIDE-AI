import { describe, expect, it } from "vitest";
import { assessRadiographPixels, toRadiologyTensor } from "@/lib/imaging/radiograph-qc";

function makeSyntheticGrayscaleXray(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Dark background lung periphery + brighter central mediastinum + rib bands
      const dx = Math.abs(x - width / 2) / (width / 2);
      const ribWave = Math.sin((y / height) * Math.PI * 14) * 18;
      const val = Math.max(0, Math.min(255, Math.round((1 - dx) * 185 + ribWave + 25)));
      const idx = (y * width + x) * 4;
      buf[idx] = val;
      buf[idx + 1] = val;
      buf[idx + 2] = val;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

function makeColorfulPhoto(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      buf[idx] = Math.round((x / width) * 255);
      buf[idx + 1] = 210;
      buf[idx + 2] = 40;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

describe("Radiograph QC & OOD Gate (V2.2)", () => {
  it("accepts a monochrome thoracic-like gradient buffer above minimum resolution", () => {
    const buf = makeSyntheticGrayscaleXray(320, 320);
    const qc = assessRadiographPixels(buf, 320, 320);
    expect(qc.passed).toBe(true);
    expect(qc.saturation).toBe(0);
    expect(qc.contrastRange).toBeGreaterThan(100);
    expect(qc.warnings.length).toBeGreaterThanOrEqual(1); // warns < 384px
  });

  it("rejects out-of-distribution colorful natural photos or screenshots", () => {
    const buf = makeColorfulPhoto(384, 384);
    const qc = assessRadiographPixels(buf, 384, 384);
    expect(qc.passed).toBe(false);
    expect(qc.saturation).toBeGreaterThan(0.12);
    expect(qc.rejectionReason).toContain("Out-of-distribution");
  });

  it("rejects low-resolution thumbnails below 224x224", () => {
    const buf = makeSyntheticGrayscaleXray(160, 160);
    const qc = assessRadiographPixels(buf, 160, 160);
    expect(qc.passed).toBe(false);
    expect(qc.rejectionReason).toContain("Resolution too low");
  });

  it("rejects flat / blank images with near-zero dynamic range", () => {
    const w = 256;
    const h = 256;
    const flat = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      flat[i * 4] = 120;
      flat[i * 4 + 1] = 120;
      flat[i * 4 + 2] = 120;
      flat[i * 4 + 3] = 255;
    }
    const qc = assessRadiographPixels(flat, w, h);
    expect(qc.passed).toBe(false);
    expect(qc.rejectionReason).toContain("Blank");
  });

  it("produces TorchXRayVision [-1024, 1024] grayscale tensors for 1 and 3 channels", () => {
    const buf = makeSyntheticGrayscaleXray(400, 300);
    const t1 = toRadiologyTensor(buf, 400, 300, 224, 1);
    expect(t1.length).toBe(224 * 224);
    for (let i = 0; i < t1.length; i++) {
      expect(t1[i]!).toBeGreaterThanOrEqual(-1024);
      expect(t1[i]!).toBeLessThanOrEqual(1024);
    }

    const t3 = toRadiologyTensor(buf, 400, 300, 224, 3);
    expect(t3.length).toBe(3 * 224 * 224);
    expect(t3[0]).toBe(t3[224 * 224]);
  });
});
