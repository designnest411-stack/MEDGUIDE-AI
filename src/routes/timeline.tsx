import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { query, orderBy, where, addDoc, doc, deleteDoc } from "firebase/firestore";
import { useAuthState } from "react-firebase-hooks/auth";
import {
  AlertCircle,
  CheckCircle,
  FileSearch,
  Filter,
  Image as ImageIcon,
  Pill,
  PlusCircle,
  StickyNote,
  Timer,
  Trash2,
  User,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { EmptyState, GlassCard, SectionTitle } from "@/components/medical-ui";
import { FormArea, FormField } from "@/components/form-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  getCollections,
  useTypedCollection,
  type PatientRecord,
  type TimelineEvent,
} from "@/lib/db";
import { auth } from "@/lib/firebase";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/timeline")({
  head: () => ({
    meta: [
      { title: "Timeline : MEDGUIDE AI" },
      {
        name: "description",
        content:
          "Track symptoms, tests, medications, imaging and clinical outcomes chronologically.",
      },
      {
        property: "og:description",
        content:
          "Track symptoms, tests, medications, imaging and clinical outcomes chronologically.",
      },
    ],
  }),
  errorComponent: ({ error, reset }) => (
    <AppShell title="Timeline" subtitle="Patient trajectory">
      <GlassCard className="p-8 text-center">
        <h2 className="text-lg font-semibold text-destructive">Timeline error</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {(error as Error)?.message || "Failed to load clinical timeline events."}
        </p>
        <Button onClick={reset} className="mt-4" size="sm">
          Retry timeline
        </Button>
      </GlassCard>
    </AppShell>
  ),
  component: TimelinePage,
});

const kinds: Array<{
  value: TimelineEvent["kind"];
  label: string;
  shortLabel: string;
  icon: typeof AlertCircle;
  badgeCls: string;
  dotCls: string;
}> = [
  {
    value: "symptom",
    label: "Symptom",
    shortLabel: "Symptom",
    icon: AlertCircle,
    badgeCls: "border-warning/30 bg-warning/10 text-warning",
    dotCls: "border-warning/40 bg-warning/10 text-warning",
  },
  {
    value: "test",
    label: "Laboratory & diagnostic",
    shortLabel: "Labs",
    icon: FileSearch,
    badgeCls: "border-info/30 bg-info/10 text-info",
    dotCls: "border-info/40 bg-info/10 text-info",
  },
  {
    value: "medication",
    label: "Medication & Rx",
    shortLabel: "Medication",
    icon: Pill,
    badgeCls: "border-success/30 bg-success/10 text-success",
    dotCls: "border-success/40 bg-success/10 text-success",
  },
  {
    value: "imaging",
    label: "Imaging & radiology",
    shortLabel: "Imaging",
    icon: ImageIcon,
    badgeCls: "border-primary/30 bg-secondary text-primary",
    dotCls: "border-primary/40 bg-secondary text-primary",
  },
  {
    value: "outcome",
    label: "Clinical outcome",
    shortLabel: "Outcome",
    icon: CheckCircle,
    badgeCls: "border-success/35 bg-success/10 text-success",
    dotCls: "border-success/45 bg-success/10 text-success",
  },
  {
    value: "note",
    label: "Clinical note",
    shortLabel: "Note",
    icon: StickyNote,
    badgeCls: "border-border bg-muted text-muted-foreground",
    dotCls: "border-border bg-muted text-muted-foreground",
  },
];

function TimelinePage() {
  const [user] = useAuthState(auth);
  const cols = user ? getCollections(user.uid) : null;

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [selectedPatient, setSelectedPatient] = useState<string>("all");
  const [kindFilter, setKindFilter] = useState<string>("all");

  const [patients] = useTypedCollection<PatientRecord>(
    cols ? query(cols.patients, orderBy("createdAt", "desc")) : null,
  );

  const [events] = useTypedCollection<TimelineEvent>(
    cols && selectedPatient && selectedPatient !== "all"
      ? query(cols.timeline, where("patientId", "==", selectedPatient), orderBy("date", "desc"))
      : cols
        ? query(cols.timeline, orderBy("date", "desc"))
        : null,
  );

  const [intakePatientId, setIntakePatientId] = useState<string>("all");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [kind, setKind] = useState<TimelineEvent["kind"]>("symptom");
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");

  const add = async () => {
    if (!title.trim()) {
      toast.error("Add a short title for the event.");
      return;
    }
    if (cols) {
      const assignedPatientId =
        intakePatientId !== "all"
          ? intakePatientId
          : selectedPatient !== "all"
            ? selectedPatient
            : undefined;

      await addDoc(cols.timeline, {
        date,
        kind,
        title: title.trim(),
        detail: detail.trim(),
        ...(assignedPatientId ? { patientId: assignedPatientId } : {}),
        createdAt: Date.now(),
      });
    }
    setTitle("");
    setDetail("");
    setIsFormOpen(false);
    toast.success("Event added to timeline");
  };

  const filteredEvents = events.filter((e) => {
    if (kindFilter !== "all" && e.kind !== kindFilter) return false;
    return true;
  });

  const counts = {
    all: events.length,
    symptom: events.filter((e) => e.kind === "symptom").length,
    test: events.filter((e) => e.kind === "test").length,
    medication: events.filter((e) => e.kind === "medication").length,
    imaging: events.filter((e) => e.kind === "imaging").length,
    outcome: events.filter((e) => e.kind === "outcome").length,
    note: events.filter((e) => e.kind === "note").length,
  };

  return (
    <AppShell
      title="Timeline"
      subtitle="Chronological trajectory of symptoms, diagnostics, treatments and outcomes."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Select value={selectedPatient} onValueChange={setSelectedPatient}>
            <SelectTrigger aria-label="Filter by patient" className="h-8.5 w-[200px] text-xs">
              <SelectValue placeholder="All patients" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All patients</SelectItem>
              {patients.map((p) => (
                <SelectItem key={p.id} value={String(p.id)}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {!isFormOpen && (
            <Button
              size="sm"
              onClick={() => {
                setIntakePatientId(selectedPatient !== "all" ? selectedPatient : "all");
                setIsFormOpen(true);
              }}
            >
              <PlusCircle className="size-3.5" /> Add event
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        {isFormOpen && (
          <GlassCard className="border-primary/30">
            <CardHeader className="border-b border-border/70 pb-3.5">
              <SectionTitle
                icon={Timer}
                title="Record clinical event"
                right={
                  <Button size="sm" variant="ghost" onClick={() => setIsFormOpen(false)}>
                    <X className="size-4" /> Close
                  </Button>
                }
              />
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <div className="grid gap-3 sm:grid-cols-3">
                {patients.length > 0 && (
                  <div>
                    <Label className="text-xs font-medium text-muted-foreground">
                      Patient (optional)
                    </Label>
                    <Select value={intakePatientId} onValueChange={setIntakePatientId}>
                      <SelectTrigger aria-label="Patient" className="mt-1.5 h-9.5 text-xs">
                        <SelectValue placeholder="All timeline (no patient)" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Unassigned</SelectItem>
                        {patients.map((p) => (
                          <SelectItem key={p.id} value={String(p.id)}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div>
                  <Label htmlFor="event-date" className="text-xs font-medium text-muted-foreground">
                    Event date
                  </Label>
                  <Input
                    type="date"
                    id="event-date"
                    className="mt-1.5 h-9.5 text-xs"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
                <div>
                  <Label className="text-xs font-medium text-muted-foreground">Category</Label>
                  <Select value={kind} onValueChange={(v) => setKind(v as TimelineEvent["kind"])}>
                    <SelectTrigger aria-label="Event type" className="mt-1.5 h-9.5 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {kinds.map((k) => (
                        <SelectItem key={k.value} value={k.value}>
                          {k.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <FormField
                label="Event title"
                placeholder="e.g. Acute onset dyspnea, Elevated troponin I (1.8 ng/mL)"
                value={title}
                onChange={setTitle}
              />

              <FormArea
                label="Clinical observations"
                placeholder="Physical findings, lab values, dosages, or response to therapy…"
                value={detail}
                onChange={setDetail}
              />

              <div className="flex items-center justify-end gap-2 border-t border-border/70 pt-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setIsFormOpen(false);
                    setTitle("");
                    setDetail("");
                  }}
                >
                  Cancel
                </Button>
                <Button size="sm" onClick={add}>
                  <PlusCircle className="size-3.5" /> Save event
                </Button>
              </div>
            </CardContent>
          </GlassCard>
        )}

        <GlassCard>
          <CardHeader className="border-b border-border/70 pb-3.5">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
              <SectionTitle
                icon={Timer}
                title="Event history"
                hint={
                  selectedPatient !== "all"
                    ? `${filteredEvents.length} events for ${patients.find((p) => String(p.id) === selectedPatient)?.name || "selected patient"}`
                    : `${filteredEvents.length} of ${events.length} events`
                }
              />

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={kindFilter === "all"}
                  onClick={() => setKindFilter("all")}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                    kindFilter === "all"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:border-primary/35 hover:text-foreground",
                  )}
                >
                  All ({counts.all})
                </button>
                {kinds.map((k) => {
                  const c = counts[k.value] || 0;
                  if (c === 0 && kindFilter !== k.value) return null;
                  const active = kindFilter === k.value;
                  return (
                    <button
                      key={k.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setKindFilter(active ? "all" : k.value)}
                      className={cn(
                        "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:border-primary/35 hover:text-foreground",
                      )}
                    >
                      {k.shortLabel} ({c})
                    </button>
                  );
                })}
              </div>
            </div>
          </CardHeader>

          <CardContent className="pt-6">
            {events.length === 0 ? (
              <EmptyState
                icon={Timer}
                title="No timeline events recorded"
                description="Log symptoms, diagnostic results, medications, or outcomes to track progression."
                action={
                  !isFormOpen ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        setIntakePatientId(selectedPatient !== "all" ? selectedPatient : "all");
                        setIsFormOpen(true);
                      }}
                    >
                      <PlusCircle className="size-3.5" /> Add first event
                    </Button>
                  ) : undefined
                }
              />
            ) : filteredEvents.length === 0 ? (
              <div className="py-10 text-center">
                <Filter className="mx-auto size-7 text-muted-foreground" />
                <p className="mt-2 text-sm font-medium text-foreground">
                  No events in this category
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setKindFilter("all")}
                  className="mt-3"
                >
                  Show all events
                </Button>
              </div>
            ) : (
              <ol className="relative ml-3.5 space-y-5 border-l border-border pl-7">
                {filteredEvents.map((e) => {
                  const kindMeta = kinds.find((k) => k.value === e.kind) || kinds[0]!;
                  const Icon = kindMeta.icon;
                  const patientObj = e.patientId
                    ? patients.find((p) => String(p.id) === String(e.patientId))
                    : null;

                  return (
                    <li key={e.id} className="group relative">
                      <span
                        className={cn(
                          "absolute -left-[43px] top-0.5 flex size-7 items-center justify-center rounded-lg border bg-card",
                          kindMeta.dotCls,
                        )}
                      >
                        <Icon className="size-3.5" />
                      </span>

                      <div className="rounded-xl border border-border/80 bg-card p-4 transition-[border-color] hover:border-primary/30">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-medium text-muted-foreground tabular-nums">
                              {e.date}
                            </span>
                            <Badge
                              variant="outline"
                              className={cn("text-[11px]", kindMeta.badgeCls)}
                            >
                              {kindMeta.label}
                            </Badge>
                            {patientObj && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-surface-subtle px-2 py-0.5 text-xs font-medium text-foreground">
                                <User className="size-3 text-primary" />
                                {patientObj.name}
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              if (cols && e.id) {
                                deleteDoc(doc(cols.timeline, e.id));
                                toast.success("Timeline event deleted");
                              }
                            }}
                            title="Delete timeline event"
                            aria-label="Delete timeline event"
                            className="shrink-0 rounded-md p-1.5 text-muted-foreground/70 hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>

                        <h3 className="mt-2 text-[15px] font-semibold text-foreground">
                          {e.title}
                        </h3>

                        {e.detail && (
                          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                            {e.detail}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </CardContent>
        </GlassCard>
      </div>
    </AppShell>
  );
}
