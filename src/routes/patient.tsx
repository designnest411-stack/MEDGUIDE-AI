import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { query, orderBy, addDoc, updateDoc, doc, deleteDoc } from "firebase/firestore";
import { useAuthState } from "react-firebase-hooks/auth";
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  ExternalLink,
  FileText,
  FileUp,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  Pencil,
  Pill,
  Play,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { GlassCard, SectionTitle } from "@/components/medical-ui";
import { FormArea, FormField } from "@/components/form-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  getCollections,
  useTypedCollection,
  type PatientRecord,
  type PatientDocument,
} from "@/lib/db";
import { auth } from "@/lib/firebase";
import { uploadToCloudinary, getCloudinaryThumbnail } from "@/lib/cloudinary";
import { seedIndianClinicalCohort } from "@/lib/clinical-seed-data";

export const Route = createFileRoute("/patient")({
  head: () => ({
    meta: [
      { title: "Patients : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Record de-identified demographics, history, medications, allergies, vitals, labs, and stored medical scans.",
      },
      { property: "og:title", content: "Patients : MEDGUIDE AI" },
      {
        property: "og:description",
        content: "Structured patient intake that feeds the clinical reasoning agents.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Patients" subtitle="Clinical records module">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Patient workspace error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to load patient records."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry workspace
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: PatientPage,
});

const blank = {
  name: "",
  question: "",
  age: "",
  sex: "",
  history: "",
  medications: "",
  allergies: "",
  vitals: "",
  labs: "",
  photoUrl: "",
  documents: [] as PatientDocument[],
};

function isNkda(allergies?: string) {
  if (!allergies) return false;
  return /\b(nkda|no known|none)\b/i.test(allergies);
}

function PatientPage() {
  const [user] = useAuthState(auth);
  const cols = user ? getCollections(user.uid) : null;
  const [patients, patientsLoading] = useTypedCollection<PatientRecord>(
    cols ? query(cols.patients, orderBy("createdAt", "desc")) : null,
  );

  const [form, setForm] = useState({ ...blank });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const autoSeededRef = useRef(false);

  useEffect(() => {
    if (user && !patientsLoading && patients.length === 0 && !autoSeededRef.current) {
      autoSeededRef.current = true;
      seedIndianClinicalCohort(user.uid)
        .then(() => {
          toast.info("Loaded 6 synthetic demonstration cases into workspace.");
        })
        .catch(() => {});
    }
  }, [user, patientsLoading, patients.length]);

  const save = async () => {
    if (!form.name.trim()) {
      toast.error("Give the patient a case identifier.");
      return;
    }
    if (!cols) return;
    if (editingId !== null) {
      await updateDoc(doc(cols.patients, editingId), { ...form });
      toast.success("Patient updated");
    } else {
      await addDoc(cols.patients, { ...form, createdAt: Date.now() });
      toast.success("Patient saved to workspace");
    }
    setForm({ ...blank });
    setEditingId(null);
    setIsFormOpen(false);
  };

  const getPatientFolder = (subfolder: "photos" | "documents") => {
    const uid = auth.currentUser?.uid || "clinician";
    const patientSlug = (editingId || form.name || "patient")
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, "_")
      .slice(0, 32);
    return `medguide/${uid}/patients/${patientSlug}/${subfolder}`;
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingDoc(true);
      toast.info("Uploading photo…");
      const res = await uploadToCloudinary(file, {
        folder: getPatientFolder("photos"),
        tags: ["patient-photo", form.name || "patient"],
      });
      const url = res.secureUrl || res.url;
      setForm((f) => ({ ...f, photoUrl: url }));
      toast.success(res.isLocalFallback ? "Photo stored locally" : "Photo uploaded");
    } catch (err) {
      toast.error("Failed to upload photo: " + (err as Error).message);
    } finally {
      setUploadingDoc(false);
      if (photoInputRef.current) photoInputRef.current.value = "";
    }
  };

  const handleDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploadingDoc(true);
      toast.info(`Uploading "${file.name}"…`);
      const res = await uploadToCloudinary(file, {
        folder: getPatientFolder("documents"),
        tags: ["patient-document", form.name || "patient"],
      });
      const newDoc: PatientDocument = {
        id: res.publicId || `doc_${Date.now()}`,
        name: file.name,
        url: res.secureUrl || res.url,
        publicId: res.publicId,
        type: file.type || "application/octet-stream",
        size: file.size,
        uploadedAt: Date.now(),
      };
      setForm((f) => ({
        ...f,
        documents: [...(f.documents || []), newDoc],
      }));
      toast.success(res.isLocalFallback ? "Document attached locally" : "Document uploaded");
    } catch (err) {
      toast.error("Failed to upload document: " + (err as Error).message);
    } finally {
      setUploadingDoc(false);
      if (docInputRef.current) docInputRef.current.value = "";
    }
  };

  const removeDoc = (docId: string) => {
    setForm((f) => ({
      ...f,
      documents: (f.documents || []).filter((d) => d.id !== docId),
    }));
  };

  const edit = (p: (typeof patients)[number]) => {
    setEditingId(p.id ?? null);
    setIsFormOpen(true);
    setForm({
      name: p.name ?? "",
      question: p.question ?? "",
      age: p.age ?? "",
      sex: p.sex ?? "",
      history: p.history ?? "",
      medications: p.medications ?? "",
      allergies: p.allergies ?? "",
      vitals: p.vitals ?? "",
      labs: p.labs ?? "",
      photoUrl: p.photoUrl ?? "",
      documents: p.documents ?? [],
    });
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "auto" });
  };

  const suggestQuestion = () => {
    const parts = [
      form.age && form.sex
        ? `${form.age}-year-old ${form.sex}`
        : form.age
          ? `${form.age}-year-old`
          : form.sex
            ? `${form.sex}`
            : "",
      form.history ? `with ${form.history}` : "",
      form.vitals ? `presenting with ${form.vitals}` : "",
      form.labs ? `(labs: ${form.labs})` : "",
    ].filter(Boolean);
    if (parts.length === 0) {
      toast.info("Fill at least age, sex, history, vitals or labs to suggest a question.");
      return;
    }
    const meds = form.medications ? ` on ${form.medications}` : "";
    const allergies = form.allergies ? `; allergies: ${form.allergies}` : "";
    const q = `${parts.join(" ")}${meds}${allergies}. What is the most likely diagnosis and evidence-based next step?`;
    setForm((f) => ({ ...f, question: q }));
    toast.success("Question suggested: edit it to match your clinical concern.");
  };

  const set = (k: keyof typeof blank) => (v: string) => setForm({ ...form, [k]: v });
  const isFormActive = isFormOpen || editingId !== null;

  const filteredPatients = (patients || []).filter((p) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      p.name?.toLowerCase().includes(q) ||
      p.history?.toLowerCase().includes(q) ||
      p.medications?.toLowerCase().includes(q) ||
      p.question?.toLowerCase().includes(q)
    );
  });

  return (
    <AppShell
      title="Patients"
      subtitle="Use synthetic case IDs and de-identified clinical summaries only."
      actions={
        !isFormActive ? (
          <Button
            size="sm"
            onClick={() => {
              setEditingId(null);
              setForm({ ...blank });
              setIsFormOpen(true);
            }}
          >
            <UserPlus className="size-4" /> Add patient
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-6">
        {isFormActive && (
          <GlassCard className="border-primary/30">
            <CardHeader className="border-b border-border/70 pb-3.5">
              <SectionTitle
                icon={UserPlus}
                title={editingId !== null ? `Edit ${form.name || "patient record"}` : "New patient"}
                hint="Only the case identifier is required."
                right={
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setEditingId(null);
                      setIsFormOpen(false);
                      setForm({ ...blank });
                    }}
                  >
                    <X className="size-4" /> Close
                  </Button>
                }
              />
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <div className="rounded-xl border border-primary/20 bg-secondary/45 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Label
                      htmlFor="patient-question"
                      className="text-xs font-semibold text-primary"
                    >
                      Clinical question
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Loaded automatically when opened in Case workbench
                    </p>
                  </div>
                  <Button type="button" size="sm" variant="outline" onClick={suggestQuestion}>
                    <Lightbulb className="size-3.5" /> Suggest
                  </Button>
                </div>
                <Textarea
                  id="patient-question"
                  className="mt-2.5 bg-card"
                  rows={3}
                  placeholder="e.g. 52-year-old male with fever, productive cough and right basal crackles: most likely diagnosis and first-line treatment?"
                  value={form.question}
                  onChange={(e) => set("question")(e.target.value)}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <FormField label="Case ID / Name" value={form.name} onChange={set("name")} />
                <FormField label="Age" value={form.age} onChange={set("age")} />
                <FormField label="Sex" value={form.sex} onChange={set("sex")} />
              </div>

              <div className="space-y-3 rounded-xl bg-surface-subtle/70 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Cloud className="size-3.5 text-primary" />
                      Photo & documents
                    </span>
                    <p className="text-xs text-muted-foreground">
                      Upload de-identified files only.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="file"
                      ref={photoInputRef}
                      onChange={handlePhotoUpload}
                      accept="image/*"
                      className="hidden"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={uploadingDoc}
                      onClick={() => photoInputRef.current?.click()}
                    >
                      {uploadingDoc ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <ImageIcon className="size-3.5" />
                      )}
                      {form.photoUrl ? "Change photo" : "Add photo"}
                    </Button>

                    <input
                      type="file"
                      ref={docInputRef}
                      onChange={handleDocUpload}
                      accept="image/*,.pdf,.doc,.docx"
                      className="hidden"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={uploadingDoc}
                      onClick={() => docInputRef.current?.click()}
                    >
                      <FileUp className="size-3.5" /> Attach file
                    </Button>
                  </div>
                </div>

                {form.photoUrl && (
                  <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-2">
                    <img
                      src={getCloudinaryThumbnail(form.photoUrl, 64, 64)}
                      alt="Patient portrait"
                      className="size-10 rounded-full object-cover ring-1 ring-border"
                    />
                    <div className="min-w-0 flex-1 text-xs">
                      <p className="font-medium text-foreground">Photo attached</p>
                      <a
                        href={form.photoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        View file <ExternalLink className="size-3" />
                      </a>
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      onClick={() => setForm((f) => ({ ...f, photoUrl: "" }))}
                      className="size-7 text-muted-foreground hover:text-destructive"
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                )}

                {form.documents && form.documents.length > 0 && (
                  <div className="grid gap-2 pt-1 sm:grid-cols-2">
                    {form.documents.map((docItem) => (
                      <div
                        key={docItem.id}
                        className="flex items-center justify-between rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <FileText className="size-3.5 shrink-0 text-primary" />
                          <span className="truncate">{docItem.name}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <a
                            href={docItem.url}
                            target="_blank"
                            rel="noreferrer"
                            className="p-0.5 text-muted-foreground hover:text-primary"
                          >
                            <ExternalLink className="size-3" />
                          </a>
                          <button
                            type="button"
                            onClick={() => removeDoc(docItem.id)}
                            className="p-0.5 text-muted-foreground hover:text-destructive"
                          >
                            <X className="size-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <FormArea
                label="Past medical history"
                value={form.history}
                onChange={set("history")}
              />
              <FormArea
                label="Current medications"
                value={form.medications}
                onChange={set("medications")}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <FormArea
                  label="Allergies"
                  value={form.allergies}
                  onChange={set("allergies")}
                  rows={2}
                />
                <FormArea label="Vitals" value={form.vitals} onChange={set("vitals")} rows={2} />
              </div>
              <FormArea label="Labs" value={form.labs} onChange={set("labs")} rows={3} />

              <div className="flex items-center gap-2 border-t border-border/70 pt-3">
                <Button onClick={save}>
                  {editingId !== null ? "Update record" : "Save patient"}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setEditingId(null);
                    setIsFormOpen(false);
                    setForm({ ...blank });
                  }}
                >
                  Cancel
                </Button>
              </div>
            </CardContent>
          </GlassCard>
        )}

        <div className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5">
              <h2 className="text-[15px] font-semibold text-foreground">Patient directory</h2>
              <Badge variant="default" className="tabular-nums">
                {patientsLoading ? "Loading…" : `${patients.length} records`}
              </Badge>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Search patients"
                placeholder="Search name, meds, or history…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 pl-9 text-sm"
              />
            </div>
          </div>

          {patientsLoading ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="space-y-3 rounded-xl border border-border bg-card p-5">
                  <div className="flex items-center gap-3">
                    <Skeleton className="size-10 rounded-full" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-3 w-20" />
                    </div>
                  </div>
                  <Skeleton className="h-14 w-full rounded-lg" />
                  <Skeleton className="h-9 w-full rounded-lg" />
                </div>
              ))}
            </div>
          ) : filteredPatients.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center">
              <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-secondary text-primary">
                <UserRound className="size-5" />
              </div>
              <h3 className="mt-3 text-sm font-semibold text-foreground">
                {searchQuery ? "No matching patients found" : "No patients in directory"}
              </h3>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                {searchQuery
                  ? `No patient records matched "${searchQuery}".`
                  : "Add a de-identified case record or load the 6 synthetic demonstration vignettes."}
              </p>
              {!searchQuery && !isFormActive && (
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      setEditingId(null);
                      setForm({ ...blank });
                      setIsFormOpen(true);
                    }}
                  >
                    <UserPlus className="size-4" /> Add patient
                  </Button>
                  {user && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        seedIndianClinicalCohort(user.uid)
                          .then(() => toast.success("Loaded 6 synthetic demo cases"))
                          .catch(() => toast.error("Failed to load demo cases."));
                      }}
                    >
                      <Sparkles className="size-3.5 text-primary" /> Load 6 demo cases
                    </Button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredPatients.map((p) => {
                const nkda = isNkda(p.allergies);
                return (
                  <GlassCard
                    key={p.id}
                    className="flex flex-col justify-between p-5 transition-[border-color] hover:border-primary/35"
                  >
                    <div className="space-y-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-3">
                          {p.photoUrl ? (
                            <img
                              src={getCloudinaryThumbnail(p.photoUrl, 48, 48)}
                              alt={p.name}
                              className="size-10 shrink-0 rounded-full object-cover ring-1 ring-border"
                            />
                          ) : (
                            <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-primary">
                              {(p.name?.[0] || "P").toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <h3 className="truncate text-[15px] font-semibold text-foreground">
                              {p.name}
                            </h3>
                            <p className="text-xs text-muted-foreground">
                              {[p.age ? `${p.age}y` : "", p.sex].filter(Boolean).join(" · ") ||
                                "Demographics pending"}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-0.5">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-8 text-muted-foreground hover:text-primary"
                            onClick={() => edit(p)}
                            title="Edit patient record"
                            aria-label={`Edit ${p.name}`}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-8 text-muted-foreground hover:text-destructive"
                            onClick={() => cols && p.id && deleteDoc(doc(cols.patients, p.id))}
                            title="Delete patient record"
                            aria-label={`Delete ${p.name}`}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </div>

                      {p.question && (
                        <p className="line-clamp-3 text-[13.5px] leading-relaxed text-muted-foreground">
                          {p.question}
                        </p>
                      )}

                      <div className="space-y-2 text-xs">
                        {p.medications && (
                          <div className="flex items-start gap-2 rounded-lg bg-surface-subtle/80 px-2.5 py-2 text-muted-foreground">
                            <Pill className="mt-0.5 size-3.5 shrink-0 text-primary" />
                            <span className="line-clamp-1">
                              <strong className="font-medium text-foreground">Meds:</strong>{" "}
                              {p.medications}
                            </span>
                          </div>
                        )}

                        {p.allergies && (
                          <div
                            className={
                              nkda
                                ? "flex items-center gap-2 rounded-lg bg-success/[0.06] px-2.5 py-1.5 text-success"
                                : "flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/[0.06] px-2.5 py-2 text-destructive"
                            }
                          >
                            {nkda ? (
                              <CheckCircle2 className="size-3.5 shrink-0" />
                            ) : (
                              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                            )}
                            <span className="line-clamp-2 leading-snug font-medium">
                              {nkda ? "No known drug allergies (NKDA)" : `Allergy: ${p.allergies}`}
                            </span>
                          </div>
                        )}

                        {p.documents && p.documents.length > 0 && (
                          <span className="inline-flex items-center gap-1.5 rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                            <FileText className="size-3" /> {p.documents.length}{" "}
                            {p.documents.length === 1 ? "document" : "documents"}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 border-t border-border/70 pt-3.5">
                      <Button asChild variant="secondary" size="sm" className="w-full">
                        <Link to="/consultation" search={{ patient: String(p.id ?? "") }}>
                          <Play className="size-3.5" /> Open in workbench
                        </Link>
                      </Button>
                    </div>
                  </GlassCard>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
