/// <reference lib="webworker" />
import { toRadiologyTensor } from "@/lib/imaging/radiograph-qc";

interface WorkerRequest {
  type: "run";
  modelUrl: string;
  pixels: Uint8ClampedArray;
  width: number;
  height: number;
  gridSize: number;
}

const INPUT_SIZE = 224;

let cachedUrl = "";
let cachedSession: import("onnxruntime-web").InferenceSession | null = null;

async function loadSession(modelUrl: string) {
  if (cachedSession && cachedUrl === modelUrl) return cachedSession;
  const ort = await import("onnxruntime-web");
  ort.env.wasm.numThreads =
    typeof navigator !== "undefined" && navigator.hardwareConcurrency
      ? Math.min(4, Math.max(1, navigator.hardwareConcurrency))
      : 2;

  try {
    cachedSession = await ort.InferenceSession.create(modelUrl, {
      executionProviders: ["webgpu", "wasm"],
    });
  } catch {
    cachedSession = await ort.InferenceSession.create(modelUrl, {
      executionProviders: ["wasm"],
    });
  }
  cachedUrl = modelUrl;
  return cachedSession;
}

function logitEnergy(vec: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) {
    sum += Math.abs(vec[i]!);
  }
  return sum / Math.max(1, vec.length);
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (msg.type !== "run") return;

  try {
    const ort = await import("onnxruntime-web");
    const session = await loadSession(msg.modelUrl);
    const inputName = session.inputNames[0]!;
    const outName = session.outputNames[0]!;

    // Detect whether the ONNX graph expects [1, 1, 224, 224] (TorchXRayVision) or [1, 3, 224, 224]
    const meta = session.inputMetadata as unknown as Record<string, { dimensions?: number[] }>;
    const dims = meta?.[inputName]?.dimensions;
    const channels: 1 | 3 = dims?.[1] === 3 ? 3 : 1;

    const base = toRadiologyTensor(msg.pixels, msg.width, msg.height, INPUT_SIZE, channels);
    const runForward = async (buf: Float32Array) => {
      const tensor = new ort.Tensor("float32", buf, [1, channels, INPUT_SIZE, INPUT_SIZE]);
      const out = await session.run({ [inputName]: tensor });
      return out[outName]!.data as Float32Array;
    };

    const baselineScores = await runForward(base);
    const baseline = logitEnergy(baselineScores);

    const grid = Math.max(4, Math.min(16, msg.gridSize));
    const cell = Math.floor(INPUT_SIZE / grid);
    const heatmap: number[][] = [];
    const total = grid * grid;
    let done = 0;

    for (let gy = 0; gy < grid; gy++) {
      const row: number[] = [];
      for (let gx = 0; gx < grid; gx++) {
        const patched = Float32Array.from(base);
        for (let y = gy * cell; y < (gy + 1) * cell; y++) {
          for (let x = gx * cell; x < (gx + 1) * cell; x++) {
            const p = y * INPUT_SIZE + x;
            for (let c = 0; c < channels; c++) {
              // Neutral baseline intensity in Hounsfield-scaled [-1024, 1024] space is 0
              patched[c * INPUT_SIZE * INPUT_SIZE + p] = 0;
            }
          }
        }
        const delta = Math.abs(baseline - logitEnergy(await runForward(patched)));
        row.push(delta);
        self.postMessage({ type: "progress", done: ++done, total });
      }
      heatmap.push(row);
    }

    const flat = heatmap.flat();
    const min = Math.min(...flat);
    const max = Math.max(...flat);
    const span = max - min || 1;
    const normalized = heatmap.map((r) => r.map((v) => (v - min) / span));

    self.postMessage({
      type: "done",
      heatmap: normalized,
      gridSize: grid,
      modelName: "Local Radiology ONNX (WebGPU/WASM Worker perturbation map)",
    });
  } catch (err) {
    self.postMessage({
      type: "error",
      message: (err as Error)?.message || "ONNX radiology inference failed in Web Worker.",
    });
  }
};
