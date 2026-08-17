import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getTaskDetail, updateTimeEntry } from "@/lib/time-tracking.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowLeft, Clock, Pencil } from "lucide-react";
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
      { name: "description", content: "See every tracked session and total hours for this task." },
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

function TaskDetailPage() {
  const { taskId } = Route.useParams();
  const queryClient = useQueryClient();
  const fetchDetail = useServerFn(getTaskDetail);
  const updateEntryFn = useServerFn(updateTimeEntry);

  const [editing, setEditing] = useState<{ id: string; hours: string; minutes: string; note: string } | null>(
    null,
  );

  const detailQuery = useQuery({
    queryKey: ["task-detail", taskId],
    queryFn: () => fetchDetail({ data: { taskId } }),
  });

  const updateMutation = useMutation({
    mutationFn: (vars: { entryId: string; durationSeconds: number; note?: string }) =>
      updateEntryFn({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["task-detail", taskId] });
      queryClient.invalidateQueries({ queryKey: ["task-totals"] });
      queryClient.invalidateQueries({ queryKey: ["today-summary"] });
      queryClient.invalidateQueries({ queryKey: ["recent-entries"] });
      setEditing(null);
    },
  });

  const detail = detailQuery.data;

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 pb-20">
      <Button asChild variant="ghost" size="sm">
        <Link to="/dashboard">
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to dashboard
        </Link>
      </Button>

      <Card>
        <CardHeader>
          <CardTitle>{detail?.task?.name ?? "Task"}</CardTitle>
          {detail?.task?.description && (
            <p className="text-sm text-muted-foreground">{detail.task.description}</p>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border p-4">
              <p className="text-sm text-muted-foreground">Total time</p>
              <p className="text-2xl font-bold">{formatDuration(detail?.totalSeconds ?? 0)}</p>
            </div>
            <div className="rounded-lg border p-4">
              <p className="text-sm text-muted-foreground">Sessions</p>
              <p className="text-2xl font-bold">{detail?.entries.length ?? 0}</p>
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
            {detail?.entries.map((entry) => (
              <div key={entry.id} className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <p className="font-medium">
                    {format(new Date(entry.started_at), "EEE, MMM d")}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {format(new Date(entry.started_at), "h:mm a")}
                    {entry.ended_at && ` – ${format(new Date(entry.ended_at), "h:mm a")}`}
                  </p>
                  {entry.note && <p className="mt-1 text-sm text-muted-foreground">{entry.note}</p>}
                </div>
                {entry.ended_at ? (
                  <div className="flex items-center gap-1">
                    <Badge variant="secondary" className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatDuration(entry.duration_seconds ?? 0)}
                    </Badge>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Edit logged hours"
                      onClick={() => {
                        const total = entry.duration_seconds ?? 0;
                        setEditing({
                          id: entry.id,
                          hours: String(Math.floor(total / 3600)),
                          minutes: String(Math.floor((total % 3600) / 60)),
                          note: entry.note ?? "",
                        });
                      }}
                    >
                      <Pencil className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  </div>
                ) : (
                  <Badge>Active</Badge>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit logged hours</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!editing) return;
              const hours = Math.max(0, Number(editing.hours) || 0);
              const minutes = Math.max(0, Number(editing.minutes) || 0);
              const note = editing.note.trim();
              updateMutation.mutate({
                entryId: editing.id,
                durationSeconds: Math.round(hours * 3600 + minutes * 60),
                ...(note ? { note } : {}),
              });
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="edit-hours">Hours</Label>
                <Input
                  id="edit-hours"
                  type="number"
                  min={0}
                  value={editing?.hours ?? ""}
                  onChange={(e) =>
                    setEditing((prev) => (prev ? { ...prev, hours: e.target.value } : prev))
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-minutes">Minutes</Label>
                <Input
                  id="edit-minutes"
                  type="number"
                  min={0}
                  max={59}
                  value={editing?.minutes ?? ""}
                  onChange={(e) =>
                    setEditing((prev) => (prev ? { ...prev, minutes: e.target.value } : prev))
                  }
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="edit-note">Note</Label>
              <Input
                id="edit-note"
                placeholder="Optional note"
                value={editing?.note ?? ""}
                onChange={(e) =>
                  setEditing((prev) => (prev ? { ...prev, note: e.target.value } : prev))
                }
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateMutation.isPending}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
