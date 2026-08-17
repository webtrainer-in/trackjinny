import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getDailyReport } from "@/lib/time-tracking.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BarChart3, Folder } from "lucide-react";
import {
  format,
  startOfDay,
  endOfDay,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  parseISO,
} from "date-fns";

export const Route = createFileRoute("/_authenticated/report")({
  head: () => ({
    meta: [
      { title: "Daily Report — Time Tracker" },
      {
        name: "description",
        content: "Day-wise breakdown of hours spent on each task and project.",
      },
      { property: "og:title", content: "Daily Report — Time Tracker" },
      {
        property: "og:description",
        content: "Day-wise breakdown of hours spent on each task and project.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReportPage,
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

function ReportPage() {
  const [range, setRange] = useState<(typeof ranges)[number]["value"]>("week");
  const fetchReport = useServerFn(getDailyReport);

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

  const reportQuery = useQuery({
    queryKey: ["daily-report", range],
    queryFn: () => fetchReport({ data: { from, to } }),
  });

  const days = reportQuery.data ?? [];
  const periodTotal = days.reduce((sum, d) => sum + d.totalSeconds, 0);

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 pb-20">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5" />
            Day-wise report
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
            <p className="text-sm text-muted-foreground">Total in period</p>
            <p className="text-2xl font-bold">{formatDuration(periodTotal)}</p>
          </div>

          {reportQuery.isLoading && (
            <p className="py-8 text-center text-muted-foreground">Loading…</p>
          )}

          {!reportQuery.isLoading && days.length === 0 && (
            <p className="py-8 text-center text-muted-foreground">
              No tracked time in this period.
            </p>
          )}

          <div className="space-y-4">
            {days.map((day) => {
              const dayMax = Math.max(...day.tasks.map((t) => t.totalSeconds), 1);
              return (
                <div key={day.date} className="rounded-lg border p-4">
                  <div className="mb-3 flex items-baseline justify-between">
                    <h3 className="font-semibold">
                      {format(parseISO(day.date), "EEEE, MMMM d")}
                    </h3>
                    <span className="font-mono text-sm font-medium">
                      {formatDuration(day.totalSeconds)}
                    </span>
                  </div>
                  <div className="space-y-3">
                    {day.tasks.map((task) => (
                      <div key={task.taskId} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <Link
                            to="/tasks/$taskId"
                            params={{ taskId: task.taskId }}
                            className="truncate font-medium hover:underline"
                          >
                            {task.taskName}
                          </Link>
                          <div className="flex shrink-0 items-center gap-2">
                            {task.projectName && (
                              <Badge variant="outline" className="gap-1">
                                <Folder className="h-3 w-3" />
                                {task.projectName}
                              </Badge>
                            )}
                            <span className="font-mono text-muted-foreground">
                              {formatDuration(task.totalSeconds)}
                            </span>
                          </div>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${(task.totalSeconds / dayMax) * 100}%` }}
                          />
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {task.entryCount} session{task.entryCount === 1 ? "" : "s"}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}