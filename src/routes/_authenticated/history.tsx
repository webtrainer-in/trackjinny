import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getRecentTimeEntries } from "@/lib/time-tracking.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CalendarDays, Clock } from "lucide-react";
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfDay, endOfDay } from "date-fns";
import { Button } from "@/components/ui/button";
import { useState } from "react";

type EntryRow = Awaited<ReturnType<typeof getRecentTimeEntries>>[number];

export const Route = createFileRoute("/_authenticated/history")({
  head: () => ({
    meta: [
      { title: "History — Time Tracker" },
      { name: "description", content: "Review your tracked work hours." },
    ],
  }),
  component: HistoryPage,
});

const ranges = [
  { label: "Today", value: "today" },
  { label: "This week", value: "week" },
  { label: "This month", value: "month" },
] as const;

function formatDuration(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours === 0) return `${minutes}m`;
  return `${hours}h ${minutes}m`;
}

function HistoryPage() {
  const [range, setRange] = useState<(typeof ranges)[number]["value"]>("today");
  const fetchEntries = useServerFn(getRecentTimeEntries);

  const { from, to } = (() => {
    const now = new Date();
    switch (range) {
      case "today":
        return { from: startOfDay(now).toISOString(), to: endOfDay(now).toISOString() };
      case "week":
        return { from: startOfWeek(now).toISOString(), to: endOfWeek(now).toISOString() };
      case "month":
        return { from: startOfMonth(now).toISOString(), to: endOfMonth(now).toISOString() };
    }
  })();

  const entriesQuery = useQuery({
    queryKey: ["recent-entries", range],
    queryFn: () => fetchEntries({ data: { from, to } }),
  });

  const grouped = groupByDay(entriesQuery.data ?? []);
  const totalSeconds = (entriesQuery.data ?? []).reduce(
    (sum, entry) => sum + (entry.duration_seconds ?? 0),
    0,
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 pb-20">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5" />
            History
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {ranges.map((r) => (
              <Button
                key={r.value}
                variant={range === r.value ? "default" : "outline"}
                size="sm"
                onClick={() => setRange(r.value)}
              >
                {r.label}
              </Button>
            ))}
          </div>

          <div className="rounded-lg border bg-card p-4">
            <p className="text-sm text-muted-foreground">Total time</p>
            <p className="text-2xl font-bold">{formatDuration(totalSeconds)}</p>
          </div>

          <div className="space-y-4">
            {Object.entries(grouped).length === 0 && (
              <div className="py-8 text-center text-muted-foreground">
                No tracked time in this period.
              </div>
            )}
            {Object.entries(grouped).map(([day, entries]) => (
              <div key={day}>
                <h3 className="mb-2 text-sm font-semibold text-muted-foreground">
                  {format(new Date(day), "EEEE, MMMM d")}
                </h3>
                <div className="space-y-2">
                  {entries.map((entry) => (
                    <EntryCard key={entry.id} entry={entry} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function EntryCard({ entry }: { entry: EntryRow }) {
  const taskName = (entry as unknown as { tasks: { name: string } | null }).tasks?.name ?? "Unknown task";
  const startedAt = new Date(entry.started_at);
  const endedAt = entry.ended_at ? new Date(entry.ended_at) : null;
  const duration = entry.duration_seconds ?? 0;
  const autoStopped = Boolean((entry as unknown as { auto_stopped: boolean | null }).auto_stopped);

  return (
    <div
      className={
        autoStopped
          ? "flex items-center justify-between rounded-lg border border-destructive bg-destructive/10 p-3"
          : "flex items-center justify-between rounded-lg border p-3"
      }
    >
      <div>
        <p className="font-medium">{taskName}</p>
        <p className="text-sm text-muted-foreground">
          {format(startedAt, "h:mm a")}
          {endedAt && ` – ${format(endedAt, "h:mm a")}`}
        </p>
        {autoStopped && (
          <p className="mt-1 text-xs font-medium text-destructive">
            Stopped automatically — no break was taken. Please check the hours.
          </p>
        )}
        {entry.note && <p className="mt-1 text-sm text-muted-foreground">{entry.note}</p>}
      </div>
      <div className="text-right">
        {endedAt ? (
          <Badge variant="secondary" className="flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {formatDuration(duration)}
          </Badge>
        ) : (
          <Badge>Active</Badge>
        )}
      </div>
    </div>
  );
}

function groupByDay(entries: EntryRow[]) {
  const groups: Record<string, EntryRow[]> = {};
  for (const entry of entries) {
    const day = format(new Date(entry.started_at), "yyyy-MM-dd");
    if (!groups[day]) groups[day] = [];
    groups[day].push(entry);
  }
  return groups;
}
