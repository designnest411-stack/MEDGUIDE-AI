import { assessRadiographPixels, type RadiographQcResult } from "@/lib/imaging/radiograph-qc";

/**
 * Radiology chest X-ray quality & optional ONNX Web Worker localization engine.
 *
 * Unlike legacy V1.0 (which downloaded an ImageNet-1K natural-image DenseNet and
 * fell back to fake pixel brightness averages), V2.2:
 * 1. Runs a deterministic Pre-Flight Radiograph QC & OOD gate in-browser.
 * 2. Executes WebGPU/WASM occlusion localization inside a dedicated Web Worker ONLY
 *    when a verified radiology-trained ONNX model URL (`VITE_CXR_ONNX_MODEL_URL`)
 *    is configured — never synthesizing deceptive luminance-brightness heatmaps.
 */
export const SALIENCY_GRID = 12;

export const CXR_ONNX_MODEL_URL =
  (import.meta as { env?: Record<string, string | undefined> }).env?.["VITE_CXR_ONNX_MODEL_URL"] ??
  "";

export interface SaliencyOutput {
  available: boolean;
  heatmap?: number[][] | undefined;
  gridSize?: number | undefined;
  modelName: string;
  note?: string | undefined;
}

async function ensureLoaded(img: HTMLImageElement): Promise<void> {
  if (img.complete && img.naturalWidth > 0) return;
  await new Promise<void>((resolve) => {
    img.onload = () => resolve();
    img.onerror = () => resolve();
    if (img.complete) resolve();
    setTimeout(resolve, 1500);
  });
}

function readPixels(img: HTMLImageElement): {
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
} {
  const width = img.naturalWidth || img.width || 224;
  const height = img.naturalHeight || img.height || 224;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, width, height);
  return {
    pixels: ctx.getImageData(0, 0, width, height).data,
    width,
    height,
  };
}

/**
 * Runs client-side OOD & quality checks (resolution, aspect ratio, monochrome
 * saturation check, dynamic range) without sending any pixels to external servers.
 */
export async function assessRadiographImage(img: HTMLImageElement): Promise<RadiographQcResult> {
  await ensureLoaded(img);
  const { pixels, width, height } = readPixels(img);
  return assessRadiographPixels(pixels, width, height);
}

/**
 * Computes in-browser perturbation localization via Web Worker when an external
 * or locally hosted radiology ONNX model (`VITE_CXR_ONNX_MODEL_URL`) is configured.
 * Explicitly abstains (`available: false`) when no radiology ONNX model is configured.
 */
export async function computeSaliency(
  img: HTMLImageElement,
  modelUrl: string = CXR_ONNX_MODEL_URL,
  onProgress?: (done: number, total: number) => void,
): Promise<SaliencyOutput> {
  if (!modelUrl.trim()) {
    return {
      available: false,
      modelName: "Cloud VLM Review (No local CXR ONNX weights configured)",
      note: "Localization heatmap abstained: no verified TorchXRayVision/CheXNet ONNX model URL is configured (VITE_CXR_ONNX_MODEL_URL).",
    };
  }

  await ensureLoaded(img);
  const { pixels, width, height } = readPixels(img);

  return new Promise<SaliencyOutput>((resolve) => {
    let settled = false;
    let worker: Worker | null = null;
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      worker?.terminate();
      resolve({
        available: false,
        modelName: "Local ONNX timed out",
        note: "In-browser ONNX inference timed out; no localization heatmap generated.",
      });
    }, 35_000);

    try {
      worker = new Worker(new URL("./xray.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = (
        event: MessageEvent<{
          type: string;
          done?: number;
          total?: number;
          heatmap?: number[][];
          gridSize?: number;
          modelName?: string;
          message?: string;
        }>,
      ) => {
        const d = event.data;
        if (d.type === "progress" && d.done != null && d.total != null) {
          onProgress?.(d.done, d.total);
        } else if (d.type === "done" && d.heatmap) {
          settled = true;
          clearTimeout(timeout);
          worker?.terminate();
          resolve({
            available: true,
            heatmap: d.heatmap,
            gridSize: d.gridSize ?? SALIENCY_GRID,
            modelName: d.modelName ?? "Local Radiology ONNX",
          });
        } else if (d.type === "error") {
          settled = true;
          clearTimeout(timeout);
          worker?.terminate();
          resolve({
            available: false,
            modelName: "Local ONNX unavailable",
            note: d.message ?? "ONNX localization model failed to load.",
          });
        }
      };
      worker.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        worker?.terminate();
        resolve({
          available: false,
          modelName: "Web Worker unavailable",
          note: "ONNX Web Worker failed to initialize.",
        });
      };

      worker.postMessage({
        type: "run",
        modelUrl,
        pixels,
        width,
        height,
        gridSize: SALIENCY_GRID,
      });
    } catch {
      clearTimeout(timeout);
      resolve({
        available: false,
        modelName: "Local ONNX unavailable",
        note: "Browser Web Worker execution unsupported.",
      });
    }
  });
}

export function heatColor(v: number, alpha = 0.55): string {
  const hue = (1 - v) * 220; // blue (low) -> red (high)
  return `hsla(${hue}, 90%, 55%, ${alpha * Math.max(v, 0.12)})`;
}
