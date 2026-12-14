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
import { EmptyState, GlassCard, SectionTitle } from "@/components/medical-ui";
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

export const Route = createFileRoute("/imaging")({
  head: () => ({
    meta: [
      { title: "Chest X-ray Analysis : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Upload a chest radiograph for candidate findings, Cloudinary asset storage, and an explainable in-browser saliency heatmap.",
      },
      { property: "og:title", content: "Chest X-ray Analysis : MEDGUIDE AI" },
      {
        property: "og:description",
        content:
          "Explainable chest X-ray review with saliency overlays and Cloudinary cloud CDN storage.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Chest X-ray Analysis" subtitle="Diagnostic imaging module">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Imaging Engine Error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to initialize imaging workspace."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry Imaging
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
      setDataUrl(scaledUrl);
      setFileName(file.name);
      setResult(null);
      setZoom(1);
      setQcReport(null);

      // Run synchronous client-side Pre-Flight Quality & OOD Gate on pixel buffer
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
    if (!dataUrl) return;
    if (qcReport && !qcReport.passed) {
      toast.error(qcReport.rejectionReason ?? "Image rejected by radiograph OOD/quality gate.");
      return;
    }
    if (!cloudConsent) {
      toast.error("Please confirm de-identification and consent to Gemini Vision review first.");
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
          setUploadStatus("Optimizing and storing asset on cloud storage...");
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

          if (uploadRes.isLocalFallback) {
            toast.success("Analysis saved locally.");
          } else {
            toast.success("Analysis and high-resolution radiograph saved to secure cloud.");
          }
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
      toast.error("Image analysis encountered an error. Please try again.");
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
      title="Chest X-ray Analysis"
      subtitle="Pre-flight OOD/quality gate, interactive viewer & opt-in Vision review (uncalibrated prototype)"
      wide
      actions={
        dataUrl ? (
          <Button
            size="sm"
            onClick={run}
            disabled={busy || !cloudConsent || (qcReport ? !qcReport.passed : false)}
          >
            {busy ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <ScanEye className="mr-1.5 h-4 w-4" />
            )}
            Analyse
          </Button>
        ) : null
      }
    >
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <GlassCard>
          <CardHeader className="pb-2">
            <SectionTitle
              icon={ImageIcon}
              title="Radiograph Viewer"
              hint={fileName || "PNG or JPEG, frontal chest film"}
              right={
                dataUrl ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                      className="rounded-md border border-border/70 p-1 text-muted-foreground hover:text-foreground"
                      title="Zoom out"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <span className="font-mono text-[0.68rem] text-muted-foreground">
                      {zoom.toFixed(1)}x
                    </span>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
                      className="rounded-md border border-border/70 p-1 text-muted-foreground hover:text-foreground"
                      title="Zoom in"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setInvertGray((v) => !v)}
                      className={`rounded-md border px-2 py-0.5 text-[0.68rem] ${
                        invertGray
                          ? "border-primary/50 bg-primary/10 text-primary"
                          : "border-border/70 text-muted-foreground"
                      }`}
                    >
                      Invert
                    </button>
                    <button
                      type="button"
                      onClick={() => setHighContrast((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[0.68rem] ${
                        highContrast
                          ? "border-primary/50 bg-primary/10 text-primary"
                          : "border-border/70 text-muted-foreground"
                      }`}
                    >
                      <Contrast className="h-3 w-3" /> Contrast
                    </button>
                    {result?.heatmap ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setSideBySide((s) => !s)}
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[0.68rem] ${
                            sideBySide
                              ? "border-primary/50 bg-primary/10 text-primary"
                              : "border-border/70 text-muted-foreground"
                          }`}
                        >
                          <Columns2 className="h-3 w-3" /> Split
                        </button>
                        <div className="flex items-center gap-1.5">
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
          <CardContent className="space-y-3">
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
                className="flex w-full flex-col items-center justify-center rounded-xl border border-dashed border-border/70 py-20 transition-colors hover:border-primary/50"
              >
                <Upload className="mb-3 h-8 w-8 text-muted-foreground" />
                <p className="font-display text-sm font-semibold">Upload a chest X-ray</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Pre-flight client OOD check runs locally before opt-in Gemini Vision review.
                </p>
                <p className="mt-0.5 text-[0.7rem] text-muted-foreground/80">
                  Experimental research aid only. Never upload identifiable patient PHI.
                </p>
              </button>
            ) : (
              <>
                {overlay && result?.heatmap && (
                  <div className="flex items-center gap-3 rounded-lg border border-border/60 bg-card/50 px-3 py-2 text-xs">
                    <span className="font-mono text-[0.68rem] text-muted-foreground">
                      Overlay Opacity ({Math.round(heatmapOpacity * 100)}%)
                    </span>
                    <div className="w-40">
                      <Slider
                        value={[heatmapOpacity]}
                        min={0.1}
                        max={0.95}
                        step={0.05}
                        onValueChange={(val) => setHeatmapOpacity(val[0] ?? 0.55)}
                      />
                    </div>
                  </div>
                )}

                <div
                  className={`grid gap-3 ${sideBySide && result?.heatmap ? "sm:grid-cols-2" : ""}`}
                >
                  {sideBySide && result?.heatmap && (
                    <div className="relative mx-auto w-fit overflow-auto rounded-xl border border-border/60">
                      <img
                        src={dataUrl}
                        alt="Original chest radiograph"
                        style={{
                          transform: `scale(${zoom})`,
                          transformOrigin: "center",
                          filter: imgFilterCss || undefined,
                        }}
                        className="max-h-[58vh] transition-transform"
                      />
                    </div>
                  )}

                  <div className="relative mx-auto w-fit overflow-auto rounded-xl border border-border/60">
                    <div
                      className="relative w-fit transition-transform"
                      style={{ transform: `scale(${zoom})`, transformOrigin: "center" }}
                    >
                      <img
                        ref={imgRef}
                        src={dataUrl}
                        alt="Uploaded chest radiograph"
                        style={{ filter: imgFilterCss || undefined }}
                        className="max-h-[58vh]"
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
              </>
            )}

            {qcReport && (
              <div
                className={`rounded-lg border p-3 text-xs ${
                  qcReport.passed
                    ? "border-success/40 bg-success/5 text-foreground"
                    : "border-destructive/50 bg-destructive/10 text-destructive"
                }`}
              >
                <div className="flex flex-wrap items-center gap-2 font-medium">
                  {qcReport.passed ? (
                    <ShieldCheck className="h-4 w-4 text-success" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-destructive" />
                  )}
                  <span>
                    Pre-Flight Radiograph QC:{" "}
                    {qcReport.passed ? "Passed OOD/Quality Check" : "Rejected (OOD / Low Quality)"}
                  </span>
                  <span className="ml-auto font-mono text-[0.68rem] opacity-80">
                    {qcReport.width}x{qcReport.height} · sat{" "}
                    {(qcReport.saturation * 100).toFixed(1)}% · range {qcReport.contrastRange}/255
                  </span>
                </div>
                {qcReport.rejectionReason && (
                  <p className="mt-1.5 text-xs">{qcReport.rejectionReason}</p>
                )}
                {qcReport.warnings.length > 0 && (
                  <ul className="mt-1 list-disc pl-4 text-[0.7rem] text-warning">
                    {qcReport.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {dataUrl && (
              <label className="flex items-start gap-2.5 rounded-lg border border-border/70 bg-card/50 p-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={cloudConsent}
                  onChange={(e) => setCloudConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-primary"
                />
                <span className="leading-relaxed text-muted-foreground">
                  <strong className="text-foreground">De-identification & Cloud Consent:</strong> I
                  confirm this radiograph contains no identifiable PHI and consent to transmit the
                  image bytes to Google Gemini Vision API for uncalibrated research analysis.
                </span>
              </label>
            )}

            {busy && (
              <div className="mt-2">
                <Progress value={progress} />
                <p className="mt-1.5 text-center text-xs text-muted-foreground">
                  {uploadStatus ||
                    (progress > 0
                      ? `Computing local ONNX worker localization… ${progress}%`
                      : "Running Vision analysis…")}
                </p>
              </div>
            )}
            {dataUrl && (
              <div className="mt-2 flex justify-center gap-2">
                <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                  Replace image
                </Button>
              </div>
            )}
          </CardContent>
        </GlassCard>

        <div className="space-y-4">
          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle
                title="Candidate findings"
                hint={result?.modelName ?? "Awaiting analysis"}
              />
            </CardHeader>
            <CardContent>
              {!result ? (
                <EmptyState
                  icon={ScanEye}
                  title="No analysis yet"
                  description="Upload a radiograph and run the Medical Image Agent."
                />
              ) : (
                <div className="space-y-3">
                  {!result.quality.usable && (
                    <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-warning">
                      {result.quality.note}
                    </p>
                  )}
                  {result.findings.map((f) => (
                    <div key={f.label}>
                      <div className="flex items-center justify-between text-xs">
                        <span>{f.label}</span>
                        <span className="font-mono text-muted-foreground">
                          {Math.round(f.probability * 100)}%
                        </span>
                      </div>
                      <Progress className="mt-1 h-1.5" value={f.probability * 100} />
                    </div>
                  ))}
                  {result.conditions && result.conditions.length > 0 && (
                    <div className="border-t border-border/60 pt-3">
                      <div className="mb-2 flex items-center justify-between">
                        <p className="font-mono text-[0.6rem] uppercase tracking-[0.16em] text-muted-foreground">
                          Candidate conditions
                        </p>
                        {result.urgency && (
                          <Badge
                            variant="outline"
                            className={
                              result.urgency === "urgent"
                                ? "border-destructive/50 text-destructive"
                                : result.urgency === "prompt"
                                  ? "border-warning/50 text-warning"
                                  : "text-muted-foreground"
                            }
                          >
                            {result.urgency}
                          </Badge>
                        )}
                      </div>
                      <div className="space-y-2.5">
                        {result.conditions.map((c) => (
                          <div key={c.condition}>
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium">{c.condition}</span>
                              <span className="font-mono text-muted-foreground">
                                {Math.round(c.likelihood * 100)}%
                              </span>
                            </div>
                            <p className="mt-0.5 text-[0.68rem] leading-relaxed text-muted-foreground">
                              {c.rationale}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {result.nextSteps && result.nextSteps.length > 0 && (
                    <div className="border-t border-border/60 pt-3">
                      <p className="mb-1.5 font-mono text-[0.6rem] uppercase tracking-[0.16em] text-muted-foreground">
                        Suggested confirmation
                      </p>
                      <ul className="list-disc space-y-1 pl-4 text-[0.68rem] leading-relaxed text-muted-foreground">
                        {result.nextSteps.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {result.narrative && (
                    <p className="border-t border-border/60 pt-3 text-xs leading-relaxed text-muted-foreground">
                      {result.narrative}
                    </p>
                  )}
                  <p className="rounded-md border border-border/60 bg-muted/30 p-2 text-[0.65rem] leading-relaxed text-muted-foreground">
                    {result.heatmap
                      ? "Any localization heatmap indicates region sensitivity only and is not proof of pathology. "
                      : "No local radiology ONNX weights are configured (localization heatmap abstained). "}
                    Displayed % values are uncalibrated Vision heuristics, not clinical
                    probabilities. A radiologist must confirm all findings.
                  </p>
                </div>
              )}
            </CardContent>
          </GlassCard>

          <GlassCard>
            <CardHeader className="pb-2">
              <SectionTitle
                title="Saved studies"
                hint={studiesLoading ? "Loading..." : `${studies.length} total`}
              />
            </CardHeader>
            <CardContent className="space-y-2">
              {studiesLoading ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 p-2">
                    <Skeleton className="h-10 w-10 rounded" />
                    <div className="flex-1 space-y-1">
                      <Skeleton className="h-3 w-28" />
                      <Skeleton className="h-2 w-20" />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 p-2">
                    <Skeleton className="h-10 w-10 rounded" />
                    <div className="flex-1 space-y-1">
                      <Skeleton className="h-3 w-32" />
                      <Skeleton className="h-2 w-24" />
                    </div>
                  </div>
                </div>
              ) : studies.length === 0 ? (
                <p className="text-xs text-muted-foreground">No studies saved yet.</p>
              ) : (
                studies.map((s) => {
                  const isCloud =
                    s.storageProvider === "cloudinary" || isCloudinaryUrl(s.imageDataUrl);
                  const rawImage = s.thumbnailUrl || s.imageDataUrl;
                  const displayImage = isCloud ? normalizeCloudinaryUrl(rawImage) : rawImage;
                  return (
                    <div
                      key={s.id}
                      className="flex items-center gap-2 rounded-lg border border-border/60 bg-card/40 p-2"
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
                        className="h-10 w-10 rounded object-cover ring-1 ring-border/50 bg-muted/40"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-xs font-medium">{s.name}</p>
                          {isCloud && (
                            <span
                              className="inline-flex items-center gap-0.5 rounded bg-primary/10 px-1 py-0.2 text-[0.55rem] font-medium text-primary"
                              title="Synchronized to cloud storage"
                            >
                              <Cloud className="h-2.5 w-2.5" />
                              Cloud
                            </span>
                          )}
                        </div>
                        <p className="text-[0.65rem] text-muted-foreground">
                          {s.result.findings[0]?.label ?? "No findings"} ·{" "}
                          {new Date(s.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                      {isCloud && (
                        <a
                          href={s.imageDataUrl}
                          target="_blank"
                          rel="noreferrer"
                          title="View high-resolution original"
                          className="text-muted-foreground transition-colors hover:text-primary"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      <Badge variant="outline" className="text-[0.6rem]">
                        {s.result.findings.length}
                      </Badge>
                      <button
                        type="button"
                        onClick={() => cols && s.id && deleteDoc(doc(cols.imaging, s.id))}
                        className="text-muted-foreground transition-colors hover:text-destructive"
                        aria-label="Delete study"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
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
