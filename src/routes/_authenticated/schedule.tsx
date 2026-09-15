import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getSessionSchedule, getTasks, getProjects } from "@/lib/time-tracking.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CalendarClock, Download } from "lucide-react";

export const Route = createFileRoute("/_authenticated/schedule")({
  head: () => ({
    meta: [
      { title: "Session Schedule Report — Time Tracker" },
      {
        name: "description",
        content:
          "Session-by-session schedule report with local and client timezone times, duration and cumulative hours.",
      },
      { property: "og:title", content: "Session Schedule Report — Time Tracker" },
      {
        property: "og:description",
        content:
          "Session-by-session schedule report with local and client timezone times, duration and cumulative hours.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SchedulePage,
});

const localTz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";

function fmtDate(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));
}

function fmtDay(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long" }).format(new Date(iso));
}

function fmtTime(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

function tzAbbrev(iso: string, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" }).formatToParts(
    new Date(iso),
  );
  return parts.find((p) => p.type === "timeZoneName")?.value ?? "";
}

function hours(seconds: number) {
  return (seconds / 3600).toFixed(2);
}

function SchedulePage() {
  const fetchSchedule = useServerFn(getSessionSchedule);
  const fetchTasks = useServerFn(getTasks);
  const fetchProjects = useServerFn(getProjects);

  const [projectId, setProjectId] = useState<string>("all");
  const [taskId, setTaskId] = useState<string>("all");
  const [from, setFrom] = useState<string>("");
  const [to, setTo] = useState<string>("");

  const tasksQuery = useQuery({ queryKey: ["tasks"], queryFn: fetchTasks });
  const projectsQuery = useQuery({ queryKey: ["projects"], queryFn: fetchProjects });

  const filteredTasks = (tasksQuery.data ?? []).filter(
    (t) => projectId === "all" || t.project_id === projectId,
  );

  const params = {
    ...(taskId !== "all" ? { taskId } : {}),
    ...(projectId !== "all" ? { projectId } : {}),
    ...(from ? { from: new Date(`${from}T00:00:00`).toISOString() } : {}),
    ...(to ? { to: new Date(`${to}T23:59:59`).toISOString() } : {}),
  };

  const scheduleQuery = useQuery({
    queryKey: ["session-schedule", projectId, taskId, from, to],
    queryFn: () => fetchSchedule({ data: params }),
  });

  const rows = scheduleQuery.data ?? [];
  const totalSeconds = rows.reduce((sum, r) => sum + r.durationSeconds, 0);

  const clientTz = useMemo(() => {
    const tz = rows.find((r) => r.clientTimezone)?.clientTimezone;
    return tz ?? null;
  }, [rows]);

  function exportCsv() {
    const header = [
      "Day",
      `Date (${localTz})`,
      "Day",
      `Schedule (${localTz})`,
      "Date (client)",
      "Day (client)",
      "Schedule (client)",
      "Duration (Hrs)",
      "Cumulative Hours",
      "Task",
      "Discussion",
    ];
    const lines = rows.map((r) => {
      const tz = r.clientTimezone ?? localTz;
      return [
        r.index,
        fmtDate(r.startedAt, localTz),
        fmtDay(r.startedAt, localTz),
        `${fmtTime(r.startedAt, localTz)} - ${fmtTime(r.endedAt!, localTz)}`,
        fmtDate(r.startedAt, tz),
        fmtDay(r.startedAt, tz),
        `${fmtTime(r.startedAt, tz)} - ${fmtTime(r.endedAt!, tz)}`,
        hours(r.durationSeconds),
        hours(r.cumulativeSeconds),
        r.taskName,
        r.note ?? "",
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(",");
    });
    const csv = [header.map((h) => `"${h}"`).join(","), ...lines].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "session-schedule.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 pb-20">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5" />
            Session schedule report
          </CardTitle>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={rows.length === 0}>
            <Download className="mr-2 h-4 w-4" />
            CSV
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label>Project</Label>
              <Select
                value={projectId}
                onValueChange={(v) => {
                  setProjectId(v);
                  setTaskId("all");
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="All projects" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All projects</SelectItem>
                  {(projectsQuery.data ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Task</Label>
              <Select value={taskId} onValueChange={setTaskId}>
                <SelectTrigger>
                  <SelectValue placeholder="All tasks" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All tasks</SelectItem>
                  {filteredTasks.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="from">From</Label>
              <Input id="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="to">To</Label>
              <Input id="to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 rounded-lg border bg-card p-4 text-sm">
            <div>
              <p className="text-muted-foreground">Sessions</p>
              <p className="text-lg font-semibold">{rows.length}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Total hours</p>
              <p className="text-lg font-semibold">{hours(totalSeconds)}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Client timezone</p>
              <p className="text-lg font-semibold">{clientTz ?? "Not set"}</p>
            </div>
          </div>

          {scheduleQuery.isLoading && <p className="py-8 text-center text-muted-foreground">Loading…</p>}

          {!scheduleQuery.isLoading && rows.length === 0 && (
            <p className="py-8 text-center text-muted-foreground">
              No completed sessions for this selection.
            </p>
          )}

          {rows.length > 0 && (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Day</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Day</TableHead>
                    <TableHead>Schedule ({tzAbbrev(rows[0]!.startedAt, localTz)})</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Day</TableHead>
                    <TableHead>Schedule (client)</TableHead>
                    <TableHead className="text-right">Duration (Hrs)</TableHead>
                    <TableHead className="text-right">Cumulative</TableHead>
                    <TableHead>Discussion</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => {
                    const tz = r.clientTimezone ?? localTz;
                    return (
                      <TableRow key={r.entryId}>
                        <TableCell>{r.index}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          {fmtDate(r.startedAt, localTz)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{fmtDay(r.startedAt, localTz)}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          {fmtTime(r.startedAt, localTz)} - {fmtTime(r.endedAt!, localTz)}{" "}
                          {tzAbbrev(r.startedAt, localTz)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{fmtDate(r.startedAt, tz)}</TableCell>
                        <TableCell className="whitespace-nowrap">{fmtDay(r.startedAt, tz)}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          {fmtTime(r.startedAt, tz)} - {fmtTime(r.endedAt!, tz)} {tzAbbrev(r.startedAt, tz)}
                        </TableCell>
                        <TableCell className="text-right font-mono">{hours(r.durationSeconds)}</TableCell>
                        <TableCell className="text-right font-mono">
                          {hours(r.cumulativeSeconds)}
                        </TableCell>
                        <TableCell className="min-w-[200px]">
                          <span className="font-medium">{r.taskName}</span>
                          {r.note ? <span className="text-muted-foreground"> — {r.note}</span> : null}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
