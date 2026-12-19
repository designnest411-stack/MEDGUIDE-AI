import { useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { query, orderBy, addDoc, deleteDoc, doc } from "firebase/firestore";
import { useAuthState } from "react-firebase-hooks/auth";
import {
  AlertTriangle,
  Cloud,
  Columns2,
  Contrast,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  ScanEye,
  ShieldCheck,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { GlassCard, SectionTitle } from "@/components/medical-ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardContent, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { getCollections, useTypedCollection, type ImagingRecord } from "@/lib/db";
import { auth } from "@/lib/firebase";
import {
  SALIENCY_GRID,
  assessRadiographImage,
  computeSaliency,
  heatColor,
} from "@/lib/imaging/xray";
import type { RadiographQcResult } from "@/lib/imaging/radiograph-qc";
import { analyzeXray } from "@/lib/imaging/imaging.functions";
import { getAuthHeaders } from "@/lib/auth-headers";
import {
  uploadToCloudinary,
  getCloudinaryThumbnail,
  isCloudinaryUrl,
  normalizeCloudinaryUrl,
} from "@/lib/cloudinary";
import type { ImagingResult } from "@/lib/agents/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/imaging")({
  head: () => ({
    meta: [
      { title: "Chest X-ray : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Upload a de-identified chest radiograph for local quality checks and optional explainable saliency review.",
      },
      { property: "og:title", content: "Chest X-ray : MEDGUIDE AI" },
      {
        property: "og:description",
        content: "Explainable chest X-ray review with local Pre-Flight QC and saliency overlays.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Chest X-ray" subtitle="Diagnostic imaging module">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Imaging engine error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to initialize imaging workspace."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry imaging
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: ImagingPage,
});

function ImagingPage() {
  const analyze = useServerFn(analyzeXray);
  const fileRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [overlay, setOverlay] = useState(true);
  const [sideBySide, setSideBySide] = useState(false);
  const [heatmapOpacity, setHeatmapOpacity] = useState(0.55);
  const [zoom, setZoom] = useState(1);
  const [invertGray, setInvertGray] = useState(false);
  const [highContrast, setHighContrast] = useState(false);
  const [qcReport, setQcReport] = useState<RadiographQcResult | null>(null);
  const [cloudConsent, setCloudConsent] = useState(false);
  const [result, setResult] = useState<ImagingResult | null>(null);

  const [user] = useAuthState(auth);
  const cols = user ? getCollections(user.uid) : null;
  const [studies, studiesLoading] = useTypedCollection<ImagingRecord>(
    cols ? query(cols.imaging, orderBy("createdAt", "desc")) : null,
  );

  const resizeImage = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const rawUrl = reader.result as string;
        const img = new Image();
        img.onload = () => {
          const maxDim = 1024;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(rawUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", 0.88));
        };
        img.onerror = () => resolve(rawUrl);
        img.src = rawUrl;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const onFile = async (file: File) => {
    try {
      const scaledUrl = await resizeImage(file);
      setCloudConsent(false);
      setDataUrl(scaledUrl);
      setFileName(file.name);
      setResult(null);
      setZoom(1);
      setQcReport(null);

      const probe = new Image();
      probe.onload = async () => {
        const qc = await assessRadiographImage(probe);
        setQcReport(qc);
        if (!qc.passed) {
          toast.warning(qc.rejectionReason ?? "Image failed chest radiograph quality/OOD check.");
        }
      };
      probe.src = scaledUrl;
    } catch {
      toast.error("Could not read the selected image file.");
    }
  };

  const createThumbnail = (dataUri: string): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 200;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(dataUri);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.7));
      };
      img.onerror = () => resolve(dataUri);
      img.src = dataUri;
    });
  };

  const run = async () => {
    if (!dataUrl || !qcReport) return;
    if (!qcReport.passed) {
      toast.error(qcReport.rejectionReason ?? "Image rejected by radiograph OOD/quality gate.");
      return;
    }
    if (!cloudConsent) {
      toast.error("Confirm de-identification and consent to Gemini Vision review first.");
      return;
    }
    setBusy(true);
    setProgress(0);
    setResult(null);

    const commaIdx = dataUrl.indexOf(",");
    const meta = commaIdx !== -1 ? dataUrl.slice(0, commaIdx) : "";
    const rawBase64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    let mediaType = meta?.match(/data:(.*?);/)?.[1]?.toLowerCase() ?? "image/jpeg";
    if (mediaType === "image/jpg") mediaType = "image/jpeg";

    try {
      const headers = await getAuthHeaders();
      const analysis = await analyze({
        data: { base64: rawBase64, mediaType, consentToCloudVlm: true },
        headers,
      });

      const qcSummary = qcReport
        ? {
            passed: qcReport.passed,
            width: qcReport.width,
            height: qcReport.height,
            saturation: qcReport.saturation,
            contrastRange: qcReport.contrastRange,
            warnings: qcReport.warnings,
            rejectionReason: qcReport.rejectionReason,
          }
        : undefined;

      const base: ImagingResult = {
        findings: analysis.findings,
        quality: analysis.quality,
        narrative: analysis.narrative,
        modelName: `Gemini Vision (${analysis.provider}) · uncalibrated`,
        saliencyMode: "unavailable",
        consentToCloudVlm: true,
        ...(qcSummary ? { qcReport: qcSummary } : {}),
        conditions: analysis.conditions,
        urgency: analysis.urgency,
        nextSteps: analysis.nextSteps,
      };
      setResult(base);

      let heatmap: number[] | undefined;
      let heatmapGridSize: number | undefined;
      let saliencyMode: ImagingResult["saliencyMode"] = "unavailable";
      let modelName = base.modelName;

      if (imgRef.current) {
        const sal = await computeSaliency(imgRef.current, undefined, (d, t) =>
          setProgress(Math.round((d / t) * 100)),
        );
        if (sal.available && sal.heatmap?.length) {
          heatmap = sal.heatmap.flat();
          heatmapGridSize = sal.gridSize ?? SALIENCY_GRID;
          saliencyMode = "onnx-radiology";
          modelName = `${base.modelName} + ${sal.modelName}`;
        }
      }

      const final: ImagingResult = {
        ...base,
        modelName,
        saliencyMode,
        ...(heatmap ? { heatmap, heatmapGridSize } : {}),
      };
      setResult(final);

      if (cols) {
        try {
          setUploadStatus("Saving study to workspace…");
          const imagingFolder = `medguide/${user?.uid || "clinician"}/imaging`;
          const uploadRes = await uploadToCloudinary(dataUrl, {
            folder: imagingFolder,
            tags: ["chest-xray", fileName || "scan"],
          });

          const imageUrl = uploadRes.secureUrl || dataUrl;
          const thumbUrl = uploadRes.isLocalFallback
            ? await createThumbnail(dataUrl)
            : getCloudinaryThumbnail(uploadRes.secureUrl, 160, 160);

          await addDoc(cols.imaging, {
            name: fileName || "chest-xray",
            imageDataUrl: imageUrl,
            thumbnailUrl: thumbUrl,
            publicId: uploadRes.publicId,
            storageProvider: uploadRes.isLocalFallback ? "local" : "cloudinary",
            result: final,
            createdAt: Date.now(),
          });

          toast.success(
            uploadRes.isLocalFallback ? "Analysis saved locally" : "Study saved to cloud workspace",
          );
        } catch (dbErr) {
          console.warn("Firestore imaging save warning:", dbErr);
          toast.info("Analysis complete (local view).");
        } finally {
          setUploadStatus(null);
        }
      } else {
        toast.success("Analysis complete.");
      }
    } catch (err) {
      console.error("Image analysis failed:", err);
      toast.error("Image analysis failed. Please try again.");
    } finally {
      setBusy(false);
      setUploadStatus(null);
    }
  };

  const activeGridSize = useMemo(() => {
    if (result?.heatmapGridSize) return result.heatmapGridSize;
    if (!result?.heatmap) return SALIENCY_GRID;
    if (Array.isArray(result.heatmap[0])) return result.heatmap.length;
    return Math.max(1, Math.round(Math.sqrt(result.heatmap.length)));
  }, [result]);

  const imgFilterCss = [
    invertGray ? "invert(1)" : "",
    highContrast ? "contrast(1.35) brightness(1.04)" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <AppShell
      title="Chest X-ray"
      subtitle="Pre-flight monochrome and OOD quality checks run locally in your browser before opt-in vision review."
      wide
      actions={
        dataUrl ? (
          <Button size="sm" onClick={run} disabled={busy || !cloudConsent || !qcReport?.passed}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <ScanEye className="size-4" />}
            Analyze radiograph
          </Button>
        ) : null
      }
    >
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* PACS Radiograph Viewport */}
        <GlassCard className="overflow-hidden">
          <CardHeader className="border-b border-border/70 pb-3.5">
            <SectionTitle
              icon={ImageIcon}
              title="Radiograph viewport"
              hint={fileName || "PNG or JPEG frontal chest radiograph"}
              right={
                dataUrl ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="inline-flex items-center rounded-lg border border-border bg-surface-subtle/60 p-0.5">
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-card hover:text-foreground"
                        title="Zoom out"
                        aria-label="Zoom out"
                      >
                        <ZoomOut className="size-3.5" />
                      </button>
                      <span className="px-2 font-mono text-xs text-foreground tabular-nums">
                        {zoom.toFixed(1)}x
                      </span>
                      <button
                        type="button"
                        onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-card hover:text-foreground"
                        title="Zoom in"
                        aria-label="Zoom in"
                      >
                        <ZoomIn className="size-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      aria-pressed={invertGray}
                      onClick={() => setInvertGray((v) => !v)}
                      className={cn(
                        "rounded-lg border px-2.5 py-1 text-xs font-medium",
                        invertGray
                          ? "border-primary bg-secondary text-primary"
                          : "border-border bg-card text-muted-foreground hover:text-foreground",
                      )}
                    >
                      Invert
                    </button>

                    <button
                      type="button"
                      aria-pressed={highContrast}
                      onClick={() => setHighContrast((v) => !v)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium",
                        highContrast
                          ? "border-primary bg-secondary text-primary"
                          : "border-border bg-card text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Contrast className="size-3.5" /> Contrast
                    </button>

                    {result?.heatmap ? (
                      <>
                        <button
                          type="button"
                          aria-pressed={sideBySide}
                          onClick={() => setSideBySide((s) => !s)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium",
                            sideBySide
                              ? "border-primary bg-secondary text-primary"
                              : "border-border bg-card text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <Columns2 className="size-3.5" /> Split
                        </button>
                        <div className="flex items-center gap-1.5 pl-1">
                          <Label htmlFor="ov" className="text-xs text-muted-foreground">
                            Heatmap
                          </Label>
                          <Switch id="ov" checked={overlay} onCheckedChange={setOverlay} />
                        </div>
                      </>
                    ) : null}
                  </div>
                ) : undefined
              }
            />
          </CardHeader>

          <CardContent className="space-y-4 pt-4">
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onFile(f);
              }}
            />

            {!dataUrl ? (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="group flex w-full flex-col items-center justify-center rounded-xl border border-dashed border-[#2A3940] bg-[#0D1316] px-6 py-24 text-center transition-colors hover:border-[#34C6BA]/60"
              >
                <span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-[#162828] text-[#34C6BA] ring-1 ring-[#34C6BA]/25">
                  <Upload className="size-6" />
                </span>
                <p className="text-base font-semibold text-[#EDF2F1]">Upload a chest radiograph</p>
                <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#8FA3A8]">
                  Monochrome and contrast quality checks run locally in your browser. Cloud Gemini
                  Vision review is strictly opt-in.
                </p>
                <p className="mt-3 rounded-md border border-[#F5B759]/30 bg-[#F5B759]/10 px-2.5 py-1 text-xs font-medium text-[#F5B759]">
                  Never upload radiographs containing burned-in patient PHI
                </p>
              </button>
            ) : (
              <div className="space-y-3">
                {overlay && result?.heatmap && (
                  <div className="flex items-center gap-3 rounded-lg border border-border bg-surface-subtle/60 px-3.5 py-2 text-xs">
                    <span className="text-muted-foreground">
                      Overlay opacity ({Math.round(heatmapOpacity * 100)}%)
                    </span>
                    <div className="w-40">
                      <Slider
                        aria-label="Overlay opacity"
                        value={[heatmapOpacity]}
                        min={0.1}
                        max={0.95}
                        step={0.05}
                        onValueChange={(val) => setHeatmapOpacity(val[0] ?? 0.55)}
                      />
                    </div>
                  </div>
                )}

                <div className="rounded-xl bg-[#0B1012] p-4">
                  <div
                    className={cn(
                      "grid gap-3",
                      sideBySide && result?.heatmap ? "sm:grid-cols-2" : "",
                    )}
                  >
                    {sideBySide && result?.heatmap && (
                      <div className="relative mx-auto w-fit overflow-auto rounded-lg border border-white/10">
                        <img
                          src={dataUrl}
                          alt="Original chest radiograph"
                          style={{
                            transform: `scale(${zoom})`,
                            transformOrigin: "center",
                            filter: imgFilterCss || undefined,
                          }}
                          className="max-h-[56vh] transition-transform"
                        />
                      </div>
                    )}

                    <div className="relative mx-auto w-fit overflow-auto rounded-lg border border-white/10">
                      <div
                        className="relative w-fit transition-transform"
                        style={{ transform: `scale(${zoom})`, transformOrigin: "center" }}
                      >
                        <img
                          ref={imgRef}
                          src={dataUrl}
                          alt="Uploaded chest radiograph"
                          style={{ filter: imgFilterCss || undefined }}
                          className="max-h-[56vh]"
                        />
                        {overlay && result?.heatmap && (
                          <div
                            className="pointer-events-none absolute inset-0 grid"
                            style={{
                              gridTemplateColumns: `repeat(${activeGridSize}, 1fr)`,
                              gridTemplateRows: `repeat(${activeGridSize}, 1fr)`,
                            }}
                          >
                            {(Array.isArray(result.heatmap[0])
                              ? (result.heatmap as number[][]).flat()
                              : (result.heatmap as number[])
                            ).map((v, i) => (
                              <div key={i} style={{ background: heatColor(v, heatmapOpacity) }} />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {qcReport && (
              <div
                className={cn(
                  "rounded-xl border p-3.5 text-xs",
                  qcReport.passed
                    ? "border-success/30 bg-success/[0.06] text-foreground"
                    : "border-destructive/35 bg-destructive/[0.08] text-destructive",
                )}
              >
                <div className="flex flex-wrap items-center gap-2 font-medium">
                  {qcReport.passed ? (
                    <ShieldCheck className="size-4 text-success" />
                  ) : (
                    <AlertTriangle className="size-4 text-destructive" />
                  )}
                  <span>
                    Pre-flight radiograph QC:{" "}
                    {qcReport.passed ? "Passed quality check" : "Rejected (OOD / low quality)"}
                  </span>
                  <span className="ml-auto font-mono text-[11px] opacity-80 tabular-nums">
                    {qcReport.width}x{qcReport.height} · sat{" "}
                    {(qcReport.saturation * 100).toFixed(1)}% · range {qcReport.contrastRange}/255
                  </span>
                </div>
                {qcReport.rejectionReason && (
                  <p className="mt-1.5 text-xs">{qcReport.rejectionReason}</p>
                )}
                {qcReport.warnings.length > 0 && (
                  <ul className="mt-1.5 list-disc pl-4 text-xs text-warning">
                    {qcReport.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {dataUrl && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-surface-subtle/60 p-3.5 text-xs">
                <input
                  type="checkbox"
                  checked={cloudConsent}
                  onChange={(e) => setCloudConsent(e.target.checked)}
                  className="mt-0.5 size-4 accent-primary"
                />
                <span className="leading-relaxed text-muted-foreground">
                  <strong className="font-semibold text-foreground">
                    De-identification & cloud consent:
                  </strong>{" "}
                  I confirm this radiograph contains no identifiable PHI and consent to transmit the
                  image bytes to Gemini Vision for uncalibrated research analysis.
                </span>
              </label>
            )}

            {busy && (
              <div className="space-y-2">
                <Progress value={progress} />
                <p className="text-center text-xs text-muted-foreground">
                  {uploadStatus ||
                    (progress > 0
                      ? `Computing local ONNX worker localization… ${progress}%`
                      : "Running Vision analysis…")}
                </p>
              </div>
            )}

            {dataUrl && (
              <div className="flex justify-center">
                <Button
                  disabled={busy}
                  variant="outline"
                  size="sm"
                  onClick={() => fileRef.current?.click()}
                >
                  Replace radiograph
                </Button>
              </div>
            )}
          </CardContent>
        </GlassCard>

        {/* Side Panel: Candidate Findings & Study History */}
        <div className="space-y-4">
          <GlassCard>
            <CardHeader className="border-b border-border/70 pb-3">
              <SectionTitle
                title="Candidate findings"
                hint={result?.modelName ?? "Awaiting radiograph analysis"}
              />
            </CardHeader>
            <CardContent className="pt-4">
              {!result ? (
                <div className="py-6 text-center">
                  <span className="mx-auto mb-3 flex size-10 items-center justify-center rounded-xl bg-secondary text-primary">
                    <ScanEye className="size-5" />
                  </span>
                  <p className="text-sm font-semibold text-foreground">No analysis yet</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Upload a chest radiograph, confirm de-identification, and run analysis.
                  </p>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {!result.quality.usable && (
                    <p className="rounded-lg border border-warning/35 bg-warning/10 px-3 py-2 text-xs text-warning">
                      {result.quality.note}
                    </p>
                  )}
                  <div className="space-y-2.5">
                    {result.findings.map((f) => (
                      <div key={f.label}>
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-foreground">{f.label}</span>
                          <span className="font-mono text-muted-foreground tabular-nums">
                            {Math.round(f.probability * 100)}%
                          </span>
                        </div>
                        <Progress className="mt-1.5 h-1.5" value={f.probability * 100} />
                      </div>
                    ))}
                  </div>

                  {result.conditions && result.conditions.length > 0 && (
                    <div className="border-t border-border/70 pt-3.5">
                      <div className="mb-2 flex items-center justify-between">
                        <p className="text-xs font-semibold text-foreground">
                          Candidate conditions
                        </p>
                        {result.urgency && (
                          <Badge
                            variant="outline"
                            className={cn(
                              "capitalize",
                              result.urgency === "urgent"
                                ? "border-destructive/40 bg-destructive/10 text-destructive"
                                : result.urgency === "prompt"
                                  ? "border-warning/40 bg-warning/10 text-warning"
                                  : "text-muted-foreground",
                            )}
                          >
                            {result.urgency}
                          </Badge>
                        )}
                      </div>
                      <div className="space-y-2.5">
                        {result.conditions.map((c) => (
                          <div key={c.condition}>
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-foreground">{c.condition}</span>
                              <span className="font-mono text-muted-foreground tabular-nums">
                                {Math.round(c.likelihood * 100)}%
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                              {c.rationale}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {result.nextSteps && result.nextSteps.length > 0 && (
                    <div className="border-t border-border/70 pt-3.5">
                      <p className="mb-1.5 text-xs font-semibold text-foreground">
                        Suggested confirmation
                      </p>
                      <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-muted-foreground">
                        {result.nextSteps.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {result.narrative && (
                    <p className="border-t border-border/70 pt-3.5 text-xs leading-relaxed text-muted-foreground">
                      {result.narrative}
                    </p>
                  )}

                  <p className="rounded-lg bg-surface-subtle p-2.5 text-xs leading-relaxed text-muted-foreground">
                    {result.heatmap
                      ? "Localization heatmaps indicate region sensitivity only and are not proof of pathology. "
                      : "No local radiology ONNX weights configured (heatmap abstained). "}
                    Displayed scores are uncalibrated Vision heuristics. A radiologist must confirm
                    all findings.
                  </p>
                </div>
              )}
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="border-b border-border/70 pb-3">
              <SectionTitle
                title="Saved studies"
                hint={studiesLoading ? "Loading…" : `${studies.length} stored`}
              />
            </CardHeader>
            <CardContent className="space-y-2 pt-3">
              {studiesLoading ? (
                <div className="space-y-2">
                  {[1, 2].map((i) => (
                    <div key={i} className="flex items-center gap-2.5 p-1">
                      <Skeleton className="size-10 rounded-lg" />
                      <div className="flex-1 space-y-1.5">
                        <Skeleton className="h-3 w-28" />
                        <Skeleton className="h-2.5 w-20" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : studies.length === 0 ? (
                <p className="py-3 text-xs text-muted-foreground">No imaging studies saved yet.</p>
              ) : (
                studies.map((s) => {
                  const isCloud =
                    s.storageProvider === "cloudinary" || isCloudinaryUrl(s.imageDataUrl);
                  const rawImage = s.thumbnailUrl || s.imageDataUrl;
                  const displayImage = isCloud ? normalizeCloudinaryUrl(rawImage) : rawImage;
                  return (
                    <div
                      key={s.id}
                      className="flex items-center gap-2.5 rounded-lg border border-border/80 bg-surface-subtle/40 p-2"
                    >
                      <img
                        src={displayImage}
                        alt={s.name}
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (s.imageDataUrl && target.src !== s.imageDataUrl) {
                            target.src = s.imageDataUrl;
                          } else {
                            target.onerror = null;
                            target.src =
                              "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect width='18' height='18' x='3' y='3' rx='2' ry='2'/%3E%3Ccircle cx='9' cy='9' r='2'/%3E%3Cpath d='m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21'/%3E%3C/svg%3E";
                          }
                        }}
                        className="size-10 rounded-md bg-muted object-cover ring-1 ring-border"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-xs font-medium text-foreground">{s.name}</p>
                          {isCloud && (
                            <span
                              className="inline-flex items-center gap-0.5 rounded bg-secondary px-1 py-0.5 text-[10px] font-medium text-primary"
                              title="Stored in cloud"
                            >
                              <Cloud className="size-2.5" /> Cloud
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {s.result.findings[0]?.label ?? "No findings"} ·{" "}
                          {new Date(s.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      {isCloud && (
                        <a
                          href={s.imageDataUrl}
                          target="_blank"
                          rel="noreferrer"
                          title="Open high-resolution image"
                          aria-label={`Open ${s.name}`}
                          className="p-1 text-muted-foreground hover:text-primary"
                        >
                          <ExternalLink className="size-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        aria-label={`Delete study ${s.name}`}
                        title="Delete study"
                        onClick={() => cols && s.id && deleteDoc(doc(cols.imaging, s.id))}
                        className="p-1 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </CardContent>
          </GlassCard>
        </div>
      </div>
    </AppShell>
  );
}
