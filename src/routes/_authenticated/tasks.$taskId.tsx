import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getTaskDetail } from "@/lib/time-tracking.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Clock } from "lucide-react";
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
  const fetchDetail = useServerFn(getTaskDetail);

  const detailQuery = useQuery({
    queryKey: ["task-detail", taskId],
    queryFn: () => fetchDetail({ data: { taskId } }),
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
                  <Badge variant="secondary" className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {formatDuration(entry.duration_seconds ?? 0)}
                  </Badge>
                ) : (
                  <Badge>Active</Badge>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
