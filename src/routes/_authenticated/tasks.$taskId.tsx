import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getTaskDetail,
  createManualTimeEntry,
  updateTimeEntryTimes,
  deleteTimeEntry,
  setTaskCompleted,
  clearAutoStopFlag,
} from "@/lib/time-tracking.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DeleteConfirmDialog } from "@/components/delete-confirm-dialog";
import { ArrowLeft, Clock, Pencil, Plus, Trash2, Coffee } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { format } from "date-fns";

export const Route = createFileRoute("/_authenticated/tasks/$taskId")({
  head: () => ({
    meta: [
      { title: "Task details — Time Tracker" },
      {
        name: "description",
        content: "See, add and edit every tracked session and total hours for this task.",
      },
      { property: "og:title", content: "Task details — Time Tracker" },
      {
        property: "og:description",
        content: "See, add and edit every tracked session and total hours for this task.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TaskDetailPage,
});

function formatDuration(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours === 0) return `${minutes}m`;
  return `${hours}h ${minutes}m`;
}

function toLocalInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

type SessionForm = {
  entryId: string | null;
  startedAt: string;
  endedAt: string;
  breakMinutes: string;
  note: string;
  autoStopped?: boolean;
};

function TaskDetailPage() {
  const { taskId } = Route.useParams();
  const queryClient = useQueryClient();
  const fetchDetail = useServerFn(getTaskDetail);
  const createEntryFn = useServerFn(createManualTimeEntry);
  const updateEntryFn = useServerFn(updateTimeEntryTimes);
  const deleteEntryFn = useServerFn(deleteTimeEntry);
  const completeTaskFn = useServerFn(setTaskCompleted);
  const clearFlagFn = useServerFn(clearAutoStopFlag);

  const [form, setForm] = useState<SessionForm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ["task-detail", taskId],
    queryFn: () => fetchDetail({ data: { taskId } }),
  });

  function invalidateAll() {
    queryClient.invalidateQueries({ queryKey: ["task-detail", taskId] });
    queryClient.invalidateQueries({ queryKey: ["task-totals"] });
    queryClient.invalidateQueries({ queryKey: ["today-summary"] });
    queryClient.invalidateQueries({ queryKey: ["recent-entries"] });
    queryClient.invalidateQueries({ queryKey: ["daily-report"] });
  }

  const saveMutation = useMutation({
    mutationFn: async (vars: SessionForm) => {
      const payload = {
        startedAt: new Date(vars.startedAt).toISOString(),
        endedAt: new Date(vars.endedAt).toISOString(),
        breakMinutes: Math.max(0, Number(vars.breakMinutes) || 0),
        ...(vars.note.trim() ? { note: vars.note.trim() } : {}),
      };
      if (vars.entryId) {
        await updateEntryFn({ data: { entryId: vars.entryId, ...payload } });
        if (vars.autoStopped) {
          await clearFlagFn({ data: { entryId: vars.entryId } });
        }
      } else {
        await createEntryFn({ data: { taskId, ...payload } });
      }
      return { success: true as const };
    },
    onSuccess: () => {
      invalidateAll();
      setForm(null);
      setError(null);
    },
    onError: (e: Error) => setError(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (entryId: string) => deleteEntryFn({ data: { entryId } }),
    onSuccess: () => {
      invalidateAll();
      setDeleteTarget(null);
    },
  });

  const detail = detailQuery.data;
  const isCompleted = Boolean(
    (detail?.task as unknown as { completed_at: string | null } | undefined)?.completed_at,
  );

  const reopenMutation = useMutation({
    mutationFn: (completed: boolean) => completeTaskFn({ data: { taskId, completed } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["task-detail", taskId] });
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
    },
  });
  const totalBreak = (detail?.entries ?? []).reduce(
    (sum, e) => sum + ((e as unknown as { break_seconds: number | null }).break_seconds ?? 0),
    0,
  );

  function openNew() {
    const now = new Date();
    const start = new Date(now.getTime() - 60 * 60 * 1000);
    setError(null);
    setForm({
      entryId: null,
      startedAt: toLocalInput(start),
      endedAt: toLocalInput(now),
      breakMinutes: "0",
      note: "",
    });
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 pb-20">
      <Button asChild variant="ghost" size="sm">
        <Link to="/dashboard">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to dashboard
        </Link>
      </Button>

      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              {detail?.task?.name ?? "Task"}
              {isCompleted && <Badge variant="secondary">Completed</Badge>}
            </CardTitle>
            {detail?.task?.description && (
              <p className="text-sm text-muted-foreground">{detail.task.description}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isCompleted && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => reopenMutation.mutate(false)}
                disabled={reopenMutation.isPending}
              >
                Reopen task
              </Button>
            )}
            <Button size="sm" onClick={openNew}>
              <Plus className="mr-1 h-4 w-4" />
              Add session
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border p-4">
              <p className="text-sm text-muted-foreground">Total time</p>
              <p className="text-2xl font-bold">{formatDuration(detail?.totalSeconds ?? 0)}</p>
            </div>
            <div className="rounded-lg border p-4">
              <p className="text-sm text-muted-foreground">Sessions</p>
              <p className="text-2xl font-bold">{detail?.entries.length ?? 0}</p>
            </div>
            <div className="rounded-lg border p-4">
              <p className="text-sm text-muted-foreground">Breaks</p>
              <p className="text-2xl font-bold">{formatDuration(totalBreak)}</p>
            </div>
          </div>

          <div className="space-y-2">
            {detailQuery.isLoading && (
              <p className="py-6 text-center text-muted-foreground">Loading…</p>
            )}
            {detail && detail.entries.length === 0 && (
              <p className="py-6 text-center text-muted-foreground">
                No sessions tracked for this task yet.
              </p>
            )}
            {detail?.entries.map((entry) => {
              const breakSeconds =
                (entry as unknown as { break_seconds: number | null }).break_seconds ?? 0;
              const autoStopped = Boolean(
                (entry as unknown as { auto_stopped: boolean | null }).auto_stopped,
              );
              return (
                <div
                  key={entry.id}
                  className={
                    autoStopped
                      ? "flex items-center justify-between rounded-lg border border-destructive bg-destructive/10 p-3"
                      : "flex items-center justify-between rounded-lg border p-3"
                  }
                >
                  <div>
                    <p className="font-medium">{format(new Date(entry.started_at), "EEE, MMM d")}</p>
                    <p className="text-sm text-muted-foreground">
                      {format(new Date(entry.started_at), "h:mm a")}
                      {entry.ended_at && ` – ${format(new Date(entry.ended_at), "h:mm a")}`}
                    </p>
                    {breakSeconds > 0 && (
                      <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                        <Coffee className="h-3 w-3" />
                        Break {formatDuration(breakSeconds)}
                      </p>
                    )}
                    {autoStopped && (
                      <p className="mt-1 text-xs font-medium text-destructive">
                        Stopped automatically — no break was taken. Please check the hours.
                      </p>
                    )}
                    {entry.note && (
                      <p className="mt-1 text-sm text-muted-foreground">{entry.note}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {entry.ended_at ? (
                      <Badge variant="secondary" className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatDuration(entry.duration_seconds ?? 0)}
                      </Badge>
                    ) : (
                      <Badge>Active</Badge>
                    )}
                    {entry.ended_at && (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Edit session"
                        onClick={() => {
                          setError(null);
                          setForm({
                            entryId: entry.id,
                            startedAt: toLocalInput(new Date(entry.started_at)),
                            endedAt: toLocalInput(new Date(entry.ended_at!)),
                            breakMinutes: String(Math.round(breakSeconds / 60)),
                            note: entry.note ?? "",
                            autoStopped,
                          });
                        }}
                      >
                        <Pencil className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Delete session"
                      onClick={() => setDeleteTarget(entry.id)}
                    >
                      <Trash2 className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form?.entryId ? "Edit session" : "Add session"}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!form) return;
              if (new Date(form.endedAt) <= new Date(form.startedAt)) {
                setError("End time must be after start time");
                return;
              }
              saveMutation.mutate(form);
            }}
          >
            <div className="space-y-1">
              <Label htmlFor="session-start">Start</Label>
              <Input
                id="session-start"
                type="datetime-local"
                value={form?.startedAt ?? ""}
                onChange={(e) =>
                  setForm((prev) => (prev ? { ...prev, startedAt: e.target.value } : prev))
                }
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="session-end">End</Label>
              <Input
                id="session-end"
                type="datetime-local"
                value={form?.endedAt ?? ""}
                onChange={(e) =>
                  setForm((prev) => (prev ? { ...prev, endedAt: e.target.value } : prev))
                }
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="session-break">Break (minutes)</Label>
              <Input
                id="session-break"
                type="number"
                min={0}
                value={form?.breakMinutes ?? "0"}
                onChange={(e) =>
                  setForm((prev) => (prev ? { ...prev, breakMinutes: e.target.value } : prev))
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="session-note">Note</Label>
              <Input
                id="session-note"
                placeholder="Optional note"
                value={form?.note ?? ""}
                onChange={(e) =>
                  setForm((prev) => (prev ? { ...prev, note: e.target.value } : prev))
                }
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setForm(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete session?"
        description="This tracked session will be permanently removed and its hours deducted from your totals."
        isPending={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget)}
      />
    </div>
  );
}
