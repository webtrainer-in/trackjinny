import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getTasks,
  createTask,
  deleteTask,
  getActiveTimeEntry,
  startTimeEntry,
  stopTimeEntry,
  getTodaySummary,
  getTaskTotals,
  getProjects,
  createProject,
  deleteProject,
  setTaskProject,
  renameProject,
  renameTask,
  pauseTimeEntry,
  extendBreak,
  resumeTimeEntry,
  setTaskCompleted,
  getWorkLimits,
  autoStopTimeEntry,
  resetContinuousWork,
  getWeeklySummary,
  setProjectTimezone,
} from "@/lib/time-tracking.functions";
import { Button } from "@/components/ui/button";
import { DeleteConfirmDialog } from "@/components/delete-confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Play,
  Square,
  Plus,
  Trash2,
  Clock,
  Calendar,
  MoreHorizontal,
  ListChecks,
  Folder,
  FolderPlus,
  Pencil,
  Check,
  X,
  Pause,
  AlertTriangle,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { format } from "date-fns";
import { toast } from "sonner";
import { TimezoneSelect } from "@/components/timezone-select";
import { getContinuousWorkSeconds } from "@/lib/time-tracking.logic";

type TaskRow = Awaited<ReturnType<typeof getTasks>>[number];
type ProjectRow = Awaited<ReturnType<typeof getProjects>>[number];

const NO_PROJECT = "none";
const DEFAULT_BREAK_KEY = "default-break-minutes";

// Shared AudioContext — created once and unlocked on the first user gesture
// (start/pause clicks) so the break alarm can ring without another gesture.
let alarmCtx: AudioContext | null = null;

function getAlarmContext(): AudioContext | null {
  try {
    if (alarmCtx) return alarmCtx;
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    alarmCtx = new Ctx();
    return alarmCtx;
  } catch {
    return null;
  }
}

/** Call from any user gesture (button click) to unlock audio playback. */
function unlockAlarmAudio() {
  const ctx = getAlarmContext();
  if (ctx && ctx.state !== "running") {
    void ctx.resume().catch(() => {});
  }
}

function playAlarmBurst() {
  try {
    const ctx = getAlarmContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      // Browser autoplay policy: resume first, then ring once running.
      void ctx
        .resume()
        .then(() => playAlarmBurst())
        .catch(() => {});
      return;
    }
    if (ctx.state !== "running") return;
    const start = ctx.currentTime;
    // Loud, traditional alarm-clock pattern: rapid alternating high-pitch square beeps
    for (let i = 0; i < 8; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.value = i % 2 === 0 ? 2093 : 2637; // C7 / E7 alternating
      const t = start + i * 0.13;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.5, t + 0.01);
      gain.gain.setValueAtTime(0.5, t + 0.1);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.13);
    }
    // Keep the shared context alive — it stays unlocked for future alarms.
  } catch {
    /* audio unavailable */
  }
}

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Time Tracker" },
      { name: "description", content: "Track your work hours and manage tasks." },
    ],
  }),
  component: DashboardPage,
});

function formatDuration(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours}h ${minutes}m ${seconds}s`;
}

function formatDurationHm(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${hours}h ${minutes}m`;
}

function DashboardPage() {
  const queryClient = useQueryClient();
  const [newTaskName, setNewTaskName] = useState("");
  const [newTaskProject, setNewTaskProject] = useState<string>(NO_PROJECT);
  const [newProjectName, setNewProjectName] = useState("");
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editingProjectName, setEditingProjectName] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState<{
    type: "task" | "project";
    id: string;
    name: string;
  } | null>(null);
  const [projectDelete, setProjectDelete] = useState<{ id: string; name: string } | null>(null);
  const [pauseOpen, setPauseOpen] = useState(false);
  const [pauseMinutes, setPauseMinutes] = useState("5");
  const [defaultBreak, setDefaultBreak] = useState("5");
  const [limitOpen, setLimitOpen] = useState(false);
  const [limitDeadline, setLimitDeadline] = useState<number | null>(null);

  useEffect(() => {
    const stored = window.localStorage.getItem(DEFAULT_BREAK_KEY);
    if (stored) {
      setDefaultBreak(stored);
      setPauseMinutes(stored);
    }
  }, []);

  const fetchTasks = useServerFn(getTasks);
  const fetchActiveEntry = useServerFn(getActiveTimeEntry);
  const fetchTodaySummary = useServerFn(getTodaySummary);
  const fetchTaskTotals = useServerFn(getTaskTotals);
  const createTaskFn = useServerFn(createTask);
  const deleteTaskFn = useServerFn(deleteTask);
  const startEntryFn = useServerFn(startTimeEntry);
  const stopEntryFn = useServerFn(stopTimeEntry);
  const fetchProjects = useServerFn(getProjects);
  const createProjectFn = useServerFn(createProject);
  const deleteProjectFn = useServerFn(deleteProject);
  const setTaskProjectFn = useServerFn(setTaskProject);
  const renameProjectFn = useServerFn(renameProject);
  const renameTaskFn = useServerFn(renameTask);
  const pauseEntryFn = useServerFn(pauseTimeEntry);
  const resumeEntryFn = useServerFn(resumeTimeEntry);
  const extendBreakFn = useServerFn(extendBreak);
  const completeTaskFn = useServerFn(setTaskCompleted);
  const fetchWorkLimits = useServerFn(getWorkLimits);
  const autoStopFn = useServerFn(autoStopTimeEntry);
  const resetContinuousWorkFn = useServerFn(resetContinuousWork);

  const tasksQuery = useQuery({
    queryKey: ["tasks"],
    queryFn: fetchTasks,
  });

  const activeEntryQuery = useQuery({
    queryKey: ["active-entry"],
    queryFn: fetchActiveEntry,
  });

  const todaySummaryQuery = useQuery({
    queryKey: ["today-summary"],
    queryFn: fetchTodaySummary,
  });

  const taskTotalsQuery = useQuery({
    queryKey: ["task-totals"],
    queryFn: fetchTaskTotals,
  });

  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
  });

  const workLimitsQuery = useQuery({
    queryKey: ["work-limits"],
    queryFn: fetchWorkLimits,
  });

  const fetchWeeklySummary = useServerFn(getWeeklySummary);
  const weeklySummaryQuery = useQuery({
    queryKey: ["weekly-summary"],
    queryFn: fetchWeeklySummary,
    refetchInterval: 60000,
  });
  const weeklyDays = weeklySummaryQuery.data ?? [];
  const weeklyTotal = weeklyDays.reduce((s, d) => s + d.seconds, 0);

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  // Unlock the alarm AudioContext on the first user gesture so the
  // break alarm can ring later without another click.
  useEffect(() => {
    const unlock = () => unlockAlarmAudio();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const createTaskMutation = useMutation({
    mutationFn: (vars: { name: string; projectId: string | null }) =>
      createTaskFn({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      setNewTaskName("");
    },
  });

  const createProjectMutation = useMutation({
    mutationFn: (vars: { name: string }) => createProjectFn({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      setNewProjectName("");
      setShowProjectForm(false);
    },
  });

  const deleteProjectMutation = useMutation({
    mutationFn: (vars: { projectId: string; deleteTasks: boolean }) =>
      deleteProjectFn({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["tasks"] });
      queryClient.invalidateQueries({ queryKey: ["task-totals"] });
      setProjectDelete(null);
    },
  });

  const moveTaskMutation = useMutation({
    mutationFn: (vars: { taskId: string; projectId: string | null }) =>
      setTaskProjectFn({ data: vars }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tasks"] }),
  });

  const renameProjectMutation = useMutation({
    mutationFn: (vars: { projectId: string; name: string }) => renameProjectFn({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      setEditingProjectId(null);
    },
  });

  const setProjectTimezoneFn = useServerFn(setProjectTimezone);
  const projectTimezoneMutation = useMutation({
    mutationFn: (vars: { projectId: string; timezone: string | null }) =>
      setProjectTimezoneFn({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      toast.success("Client timezone updated");
    },
  });

  const renameTaskMutation = useMutation({
    mutationFn: (vars: { taskId: string; name: string }) => renameTaskFn({ data: vars }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tasks"] }),
  });

  const deleteTaskMutation = useMutation({
    mutationFn: (vars: { taskId: string }) => deleteTaskFn({ data: vars }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tasks"] }),
  });

  const startEntryMutation = useMutation({
    mutationFn: (vars: { taskId: string }) => startEntryFn({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["active-entry"] });
      queryClient.invalidateQueries({ queryKey: ["today-summary"] });
      queryClient.invalidateQueries({ queryKey: ["recent-entries"] });
      queryClient.invalidateQueries({ queryKey: ["task-totals"] });
    },
  });

  const stopEntryMutation = useMutation({
    mutationFn: (vars: { entryId: string }) => stopEntryFn({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["active-entry"] });
      queryClient.invalidateQueries({ queryKey: ["today-summary"] });
      queryClient.invalidateQueries({ queryKey: ["recent-entries"] });
      queryClient.invalidateQueries({ queryKey: ["task-totals"] });
    },
  });

  const pauseMutation = useMutation({
    mutationFn: (vars: { entryId: string; minutes: number }) => pauseEntryFn({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["active-entry"] });
      queryClient.invalidateQueries({ queryKey: ["today-summary"] });
      queryClient.invalidateQueries({ queryKey: ["weekly-summary"] });
      queryClient.invalidateQueries({ queryKey: ["task-totals"] });
      setPauseOpen(false);
    },
  });

  const resumeMutation = useMutation({
    mutationFn: (vars: { entryId: string }) => resumeEntryFn({ data: vars }),
    onSuccess: () => {
      setLimitOpen(false);
      setLimitDeadline(null);
      queryClient.invalidateQueries({ queryKey: ["active-entry"] });
      queryClient.invalidateQueries({ queryKey: ["today-summary"] });
      queryClient.invalidateQueries({ queryKey: ["task-totals"] });
    },
  });

  const extendMutation = useMutation({
    mutationFn: (vars: { entryId: string; minutes: number }) => extendBreakFn({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["active-entry"] });
    },
  });

  const active = activeEntryQuery.data as unknown as
    | {
        id: string;
        started_at: string;
        continuous_work_started_at: string | null;
        break_seconds: number | null;
        paused_at: string | null;
        pause_minutes: number | null;
      }
    | null
    | undefined;

  const pausedFor = active?.paused_at
    ? Math.max(0, Math.round((now - new Date(active.paused_at).getTime()) / 1000))
    : 0;

  const pauseRemaining =
    active?.paused_at && active.pause_minutes
      ? Math.max(0, active.pause_minutes * 60 - pausedFor)
      : 0;

  const activeDuration = useMemo(() => {
    if (!active?.started_at) return 0;
    return Math.max(
      0,
      Math.round((now - new Date(active.started_at).getTime()) / 1000) -
        (active.break_seconds ?? 0) -
        pausedFor,
    );
  }, [now, active, pausedFor]);

  const breakOver = Boolean(active?.paused_at && active.pause_minutes && pauseRemaining === 0);

  const autoStopMutation = useMutation({
    mutationFn: (vars: { entryId: string }) => autoStopFn({ data: vars }),
    onSuccess: ({ stopped }) => {
      if (!stopped) {
        queryClient.invalidateQueries({ queryKey: ["active-entry"] });
        setLimitDeadline(Date.now() + 1000);
        return;
      }
      queryClient.invalidateQueries({ queryKey: ["active-entry"] });
      queryClient.invalidateQueries({ queryKey: ["today-summary"] });
      queryClient.invalidateQueries({ queryKey: ["recent-entries"] });
      queryClient.invalidateQueries({ queryKey: ["task-totals"] });
      setLimitOpen(false);
      setLimitDeadline(null);
      toast.error("Timer stopped automatically after the work limit. Check and correct the recorded hours.");
    },
  });

  const maxSessionSeconds = (workLimitsQuery.data?.maxSessionMinutes ?? 240) * 60;
  const graceSeconds = (workLimitsQuery.data?.graceMinutes ?? 5) * 60;
  const continuousSeconds = active?.started_at
    ? getContinuousWorkSeconds(
        {
          startedAt: active.started_at,
          continuousWorkStartedAt: active.continuous_work_started_at,
          pausedAt: active.paused_at,
        },
        now,
      )
    : 0;
  const limitReached = Boolean(active?.id && !active.paused_at && continuousSeconds >= maxSessionSeconds);
  const graceRemaining = limitDeadline ? Math.max(0, Math.round((limitDeadline - now) / 1000)) : 0;

  const resetContinuousWorkMutation = useMutation({
    mutationFn: (vars: { entryId: string }) => resetContinuousWorkFn({ data: vars }),
    onSuccess: ({ continuousWorkStartedAt }, vars) => {
      queryClient.setQueryData<Awaited<ReturnType<typeof getActiveTimeEntry>>>(
        ["active-entry"],
        (current) => {
        if (!current || current.id !== vars.entryId) return current;
        return { ...current, continuous_work_started_at: continuousWorkStartedAt };
        },
      );
      setLimitOpen(false);
      setLimitDeadline(null);
    },
    onError: () => toast.error("Could not save your choice to continue working."),
  });

  // Reset warning state when a new session or continuous-work interval begins.
  useEffect(() => {
    setLimitOpen(false);
    setLimitDeadline(null);
  }, [active?.id, active?.continuous_work_started_at]);

  // Warn once the configured limit is crossed, then auto-stop after the grace period.
  useEffect(() => {
    if (!limitReached) return;
    if (limitDeadline !== null) return;
    setLimitOpen(true);
    const intervalStartedAt = active?.continuous_work_started_at ?? active?.started_at;
    if (!intervalStartedAt) return;
    setLimitDeadline(
      new Date(intervalStartedAt).getTime() + (maxSessionSeconds + graceSeconds) * 1000,
    );
  }, [limitReached, limitDeadline, graceSeconds, maxSessionSeconds, active?.continuous_work_started_at, active?.started_at]);

  useEffect(() => {
    if (!limitOpen || !limitDeadline || !active?.id) return;
    if (now < limitDeadline) return;
    if (autoStopMutation.isPending) return;
    autoStopMutation.mutate({ entryId: active.id });
  }, [now, limitOpen, limitDeadline, active?.id]);

  useEffect(() => {
    if (!breakOver) return;
    playAlarmBurst();
    const interval = window.setInterval(playAlarmBurst, 1200);
    return () => window.clearInterval(interval);
  }, [breakOver]);

  function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!newTaskName.trim()) return;
    createTaskMutation.mutate({
      name: newTaskName.trim(),
      projectId: newTaskProject === NO_PROJECT ? null : newTaskProject,
    });
  }

  function handleStart(taskId: string) {
    startEntryMutation.mutate({ taskId });
  }

  function handleResume() {
    if (!active?.id) return;
    resumeMutation.mutate({ entryId: active.id });
  }

  function handleStop() {
    if (!activeEntryQuery.data?.id) return;
    stopEntryMutation.mutate({ entryId: activeEntryQuery.data.id });
  }

  const activeTaskName = activeEntryQuery.data
    ? (activeEntryQuery.data as unknown as { tasks: { name: string } | null }).tasks?.name ?? "Unknown task"
    : null;

  const completeTaskMutation = useMutation({
    mutationFn: (vars: { taskId: string; completed: boolean }) =>
      completeTaskFn({ data: vars }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tasks"] }),
  });

  const projects = projectsQuery.data ?? [];
  const tasks = (tasksQuery.data ?? []).filter(
    (t) => !(t as unknown as { completed_at: string | null }).completed_at,
  );
  const groups = useMemo(() => {
    const result: { project: ProjectRow | null; tasks: TaskRow[] }[] = projects.map((p) => ({
      project: p,
      tasks: tasks.filter((t) => (t as unknown as { project_id: string | null }).project_id === p.id),
    }));
    const ungrouped = tasks.filter(
      (t) => !(t as unknown as { project_id: string | null }).project_id,
    );
    if (ungrouped.length > 0) result.push({ project: null, tasks: ungrouped });
    return result;
  }, [projects, tasks]);

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 pb-20">
      <section className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Today</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold tracking-tight">
              {formatDuration(todaySummaryQuery.data?.totalSeconds ?? 0 + activeDuration)}
            </div>
            <p className="text-xs text-muted-foreground">
              {todaySummaryQuery.data?.entryCount ?? 0} sessions
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Date & Time</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2 text-3xl font-bold tracking-tight">
              <Calendar className="h-6 w-6 text-muted-foreground" />
              {format(now, "MMM d")}
            </div>
            <p className="text-xs text-muted-foreground">
              {format(now, "EEEE")} · <span className="font-mono tabular-nums">{format(now, "hh:mm:ss a")}</span>
            </p>
          </CardContent>
        </Card>
      </section>

      <section>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <Clock className="h-4 w-4" /> Last 7 days · {formatDurationHm(weeklyTotal)} total
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex justify-center gap-2 overflow-x-auto pb-1">
              {weeklyDays.map((day) => {
                const d = new Date(day.date + "T00:00:00");
                const isToday = format(d, "yyyy-MM-dd") === format(new Date(), "yyyy-MM-dd");
                // The server-side weekly summary already includes the active
                // session's elapsed time, so don't add it again here.
                const seconds = day.seconds;
                return (
                  <div
                    key={day.date}
                    className={
                      "flex min-w-[4.5rem] flex-col items-center justify-center rounded-lg border px-2 py-2 text-center " +
                      (isToday
                        ? "border-primary bg-primary/10"
                        : "border-muted bg-muted/40")
                    }
                  >
                    <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      {isToday ? "Today" : format(d, "EEE")}
                    </span>
                    <span className="text-sm font-bold tabular-nums">
                      {formatDurationHm(seconds)}
                    </span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </section>

      {activeEntryQuery.data && (
        <Card
          className={
            active?.paused_at
              ? breakOver
                ? "border-destructive/40 bg-destructive/10"
                : "border-accent bg-accent/40"
              : limitReached
                ? "border-destructive bg-destructive/10"
                : "border-primary/20 bg-primary/5"
          }
        >
          <CardContent className="flex items-center justify-between p-4">
            {active?.paused_at ? (
              <div className="w-full text-center">
                <p className="text-sm font-semibold uppercase tracking-[0.35em] text-muted-foreground">
                  Break
                </p>
                <h2 className="mt-1 text-lg font-semibold">{activeTaskName}</h2>
                <p className="font-mono text-5xl font-bold tabular-nums sm:text-6xl">
                  {active.pause_minutes && !breakOver
                    ? `${String(Math.floor(pauseRemaining / 60)).padStart(2, "0")}:${String(pauseRemaining % 60).padStart(2, "0")}`
                    : formatDuration(pausedFor)}
                </p>
                <p className="text-sm text-muted-foreground">
                  {breakOver
                    ? "Break is over — resume or snooze"
                    : `Break time so far ${formatDuration((active.break_seconds ?? 0) + pausedFor)} · resumes in ${Math.floor(pauseRemaining / 60)}m ${pauseRemaining % 60}s`}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <Button onClick={handleResume} disabled={resumeMutation.isPending}>
                    <Play className="mr-2 h-4 w-4 fill-current" /> Resume work
                  </Button>
                  {breakOver &&
                    [5, 10, 15].map((m) => (
                      <Button
                        key={m}
                        variant="outline"
                        disabled={extendMutation.isPending}
                        onClick={() => extendMutation.mutate({ entryId: active.id, minutes: m })}
                      >
                        Snooze +{m}m
                      </Button>
                    ))}
                </div>
              </div>
            ) : (
              <>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Tracking now</p>
                  <h2 className="text-lg font-semibold">{activeTaskName}</h2>
                  <p className="font-mono text-2xl font-bold">{formatDuration(activeDuration)}</p>
                  <p
                    className={
                      limitReached
                        ? "text-xs font-medium text-destructive"
                        : "text-xs text-muted-foreground"
                    }
                  >
                    {formatDuration(continuousSeconds)} without a break (limit{" "}
                    {Math.floor(maxSessionSeconds / 3600)}h {(maxSessionSeconds % 3600) / 60}m)
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="lg"
                    variant="secondary"
                    onClick={() => setPauseOpen(true)}
                    className="h-14 w-14 rounded-full"
                    aria-label="Pause session"
                  >
                    <Pause className="h-5 w-5 fill-current" />
                  </Button>
                  <Button
                    size="lg"
                    variant="destructive"
                    onClick={handleStop}
                    disabled={stopEntryMutation.isPending}
                    className="h-14 w-14 rounded-full"
                  >
                    <Square className="h-5 w-5 fill-current" />
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5" />
            Tasks
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleCreateTask} className="space-y-2">
            <div className="flex gap-2">
              <Input
                placeholder="Add a new task..."
                value={newTaskName}
                onChange={(e) => setNewTaskName(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" disabled={createTaskMutation.isPending || !newTaskName.trim()}>
                <Plus className="h-4 w-4" />
                <span className="ml-2 hidden sm:inline">Add</span>
              </Button>
            </div>
            <div className="flex gap-2">
              <Select value={newTaskProject} onValueChange={setNewTaskProject}>
                <SelectTrigger className="flex-1">
                  <SelectValue placeholder="No project" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_PROJECT}>No project</SelectItem>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowProjectForm((v) => !v)}
              >
                <FolderPlus className="h-4 w-4" />
                <span className="ml-2 hidden sm:inline">Project</span>
              </Button>
            </div>
          </form>

          {showProjectForm && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newProjectName.trim()) return;
                createProjectMutation.mutate({ name: newProjectName.trim() });
              }}
              className="flex gap-2"
            >
              <Input
                placeholder="New project name..."
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                className="flex-1"
              />
              <Button
                type="submit"
                disabled={createProjectMutation.isPending || !newProjectName.trim()}
              >
                Create
              </Button>
            </form>
          )}

          <Separator />

          <div className="space-y-6">
            {tasks.length === 0 && (
              <div className="py-8 text-center text-muted-foreground">
                No tasks yet. Add one above to start tracking.
              </div>
            )}
            {groups.map((group) => {
              const groupSeconds = group.tasks.reduce(
                (sum, t) => sum + (taskTotalsQuery.data?.[t.id]?.totalSeconds ?? 0),
                0,
              );
              return (
                <div key={group.project?.id ?? "ungrouped"} className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-y-2">
                    {group.project && editingProjectId === group.project.id ? (
                      <form
                        className="flex flex-1 items-center gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!editingProjectName.trim()) return;
                          renameProjectMutation.mutate({
                            projectId: group.project!.id,
                            name: editingProjectName.trim(),
                          });
                        }}
                      >
                        <Input
                          value={editingProjectName}
                          onChange={(e) => setEditingProjectName(e.target.value)}
                          className="h-8 flex-1"
                          autoFocus
                          aria-label="Project name"
                        />
                        <Button type="submit" size="icon" variant="ghost" aria-label="Save project name">
                          <Check className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          onClick={() => setEditingProjectId(null)}
                          aria-label="Cancel rename"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </form>
                    ) : (
                      <>
                        <div className="flex items-center gap-2">
                          <Folder className="h-4 w-4 text-muted-foreground" />
                          <h3 className="text-sm font-semibold">
                            {group.project?.name ?? "No project"}
                          </h3>
                          <span className="text-xs text-muted-foreground">
                            {formatDuration(groupSeconds)}
                          </span>
                        </div>
                        {group.project && (
                          <div className="flex w-full items-center gap-1 min-w-0 sm:w-auto sm:flex-1 sm:justify-end">
                            <TimezoneSelect
                              value={group.project.client_timezone}
                              onChange={(tz) =>
                                projectTimezoneMutation.mutate({
                                  projectId: group.project!.id,
                                  timezone: tz,
                                })
                              }
                              ariaLabel={`Client timezone for ${group.project.name}`}
                            />
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() => {
                                setEditingProjectId(group.project!.id);
                                setEditingProjectName(group.project!.name);
                              }}
                              aria-label={`Rename project ${group.project.name}`}
                            >
                              <Pencil className="h-4 w-4 text-muted-foreground" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              onClick={() =>
                                setProjectDelete({
                                  id: group.project!.id,
                                  name: group.project!.name,
                                })
                              }
                              aria-label={`Delete project ${group.project.name}`}
                            >
                              <Trash2 className="h-4 w-4 text-muted-foreground" />
                            </Button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                  {group.tasks.length === 0 ? (
                    <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                      No tasks in this project yet.
                    </p>
                  ) : (
                    group.tasks.map((task) => (
                    <TaskRow
                        key={task.id}
                        task={task}
                        projects={projects}
                        isActive={activeEntryQuery.data?.task_id === task.id}
                        totalSeconds={taskTotalsQuery.data?.[task.id]?.totalSeconds ?? 0}
                        entryCount={taskTotalsQuery.data?.[task.id]?.entryCount ?? 0}
                        hasAutoStopped={taskTotalsQuery.data?.[task.id]?.hasAutoStopped ?? false}
                        onStart={() => handleStart(task.id)}
                        onDelete={() =>
                          setDeleteConfirm({ type: "task", id: task.id, name: task.name })
                        }
                         onComplete={() =>
                           completeTaskMutation.mutate({ taskId: task.id, completed: true })
                         }
                         onRename={(name) => renameTaskMutation.mutate({ taskId: task.id, name })}
                        onMove={(projectId) => moveTaskMutation.mutate({ taskId: task.id, projectId })}
                        disabled={startEntryMutation.isPending || stopEntryMutation.isPending}
                      />
                    ))
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <DeleteConfirmDialog
        open={deleteConfirm !== null}
        onOpenChange={(open) => !open && setDeleteConfirm(null)}
        title="Delete task?"
        description={`Are you sure you want to delete "${deleteConfirm?.name}"? All tracked sessions for this task will be removed. This cannot be undone.`}
        isPending={deleteTaskMutation.isPending}
        onConfirm={() => {
          if (!deleteConfirm) return;
          deleteTaskMutation.mutate(
            { taskId: deleteConfirm.id },
            { onSuccess: () => setDeleteConfirm(null) },
          );
        }}
      />

      <AlertDialog
        open={projectDelete !== null}
        onOpenChange={(open) => !open && setProjectDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete project?</AlertDialogTitle>
            <AlertDialogDescription>
              Choose what happens to the tasks in "{projectDelete?.name}". This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
            <AlertDialogAction
              disabled={deleteProjectMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (!projectDelete) return;
                deleteProjectMutation.mutate({ projectId: projectDelete.id, deleteTasks: false });
              }}
            >
              Keep tasks (move to ungrouped)
            </AlertDialogAction>
            <AlertDialogAction
              disabled={deleteProjectMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (!projectDelete) return;
                deleteProjectMutation.mutate({ projectId: projectDelete.id, deleteTasks: true });
              }}
            >
              Delete project and all its tasks
            </AlertDialogAction>
            <AlertDialogCancel disabled={deleteProjectMutation.isPending}>Cancel</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={limitOpen} onOpenChange={() => {}}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>You have been working for {formatDuration(continuousSeconds)} without a break</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to keep working without a break? If you do not choose within{" "}
              {Math.floor(graceRemaining / 60)}m {graceRemaining % 60}s, the timer will stop
              automatically and the session will be flagged in red so you can correct the hours.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col gap-2 sm:flex-col sm:space-x-0">
            <AlertDialogAction
              disabled={resetContinuousWorkMutation.isPending || !active?.id}
              onClick={(e) => {
                e.preventDefault();
                if (active?.id) resetContinuousWorkMutation.mutate({ entryId: active.id });
              }}
            >
              Yes, keep working
            </AlertDialogAction>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                setLimitOpen(false);
                setLimitDeadline(null);
                setPauseOpen(true);
              }}
            >
              Take a break now
            </AlertDialogAction>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={stopEntryMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                setLimitOpen(false);
                setLimitDeadline(null);
                handleStop();
              }}
            >
              Stop the timer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={pauseOpen} onOpenChange={setPauseOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Pause session</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!active?.id) return;
              const minutes = Math.max(1, Number(pauseMinutes) || 0);
              pauseMutation.mutate({ entryId: active.id, minutes });
            }}
          >
            <div className="space-y-1">
              <Label htmlFor="pause-minutes">Break length (minutes)</Label>
              <Input
                id="pause-minutes"
                type="number"
                min={1}
                max={480}
                value={pauseMinutes}
                onChange={(e) => setPauseMinutes(e.target.value)}
              />
              <div className="flex flex-wrap gap-2 pt-1">
                {[5, 10, 15, 30].map((m) => (
                  <Button
                    key={m}
                    type="button"
                    size="sm"
                    variant={pauseMinutes === String(m) ? "default" : "outline"}
                    onClick={() => setPauseMinutes(String(m))}
                  >
                    {m}m
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                The timer keeps showing elapsed work time; the break is excluded and recorded in
                your report.
              </p>
            </div>
            <div className="space-y-1 rounded-md border p-3">
              <Label htmlFor="default-break">Default break length (minutes)</Label>
              <div className="flex gap-2">
                <Input
                  id="default-break"
                  type="number"
                  min={1}
                  max={480}
                  value={defaultBreak}
                  onChange={(e) => setDefaultBreak(e.target.value)}
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    const value = String(Math.max(1, Number(defaultBreak) || 5));
                    setDefaultBreak(value);
                    setPauseMinutes(value);
                    window.localStorage.setItem(DEFAULT_BREAK_KEY, value);
                  }}
                >
                  Save
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Pre-filled every time you start a break.
              </p>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setPauseOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pauseMutation.isPending}>
                Start break
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TaskRow({
  task,
  projects,
  isActive,
  totalSeconds,
  entryCount,
  hasAutoStopped,
  onStart,
  onDelete,
  onComplete,
  onRename,
  onMove,
  disabled,
}: {
  task: TaskRow;
  projects: ProjectRow[];
  isActive: boolean;
  totalSeconds: number;
  entryCount: number;
  hasAutoStopped: boolean;
  onStart: () => void;
  onDelete: () => void;
  onComplete: () => void;
  onRename: (name: string) => void;
  onMove: (projectId: string | null) => void;
  disabled: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(task.name);

  if (editing) {
    return (
      <form
        className="flex items-center gap-2 rounded-lg border p-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          onRename(name.trim());
          setEditing(false);
        }}
      >
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-8 flex-1"
          autoFocus
          aria-label="Task name"
        />
        <Button type="submit" size="icon" variant="ghost" aria-label="Save task name">
          <Check className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Cancel rename"
          onClick={() => {
            setName(task.name);
            setEditing(false);
          }}
        >
          <X className="h-4 w-4" />
        </Button>
      </form>
    );
  }

  return (
    <div className="flex items-center justify-between rounded-lg border p-3 transition-colors hover:bg-accent/50">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <Link
            to="/tasks/$taskId"
            params={{ taskId: task.id }}
            className="truncate font-medium hover:underline"
          >
            {task.name}
          </Link>
          {isActive && <Badge variant="default">Active</Badge>}
          {hasAutoStopped && (
            <Badge variant="destructive" className="gap-1" title="This task has an auto-stopped session that needs review">
              <AlertTriangle className="h-3 w-3" />
              <span className="hidden sm:inline">Needs review</span>
            </Badge>
          )}
        </div>
        {task.description && (
          <p className="truncate text-sm text-muted-foreground">{task.description}</p>
        )}
        <p className="mt-1 text-xs text-muted-foreground">
          Total {formatDuration(totalSeconds)} · {entryCount} session{entryCount === 1 ? "" : "s"}
        </p>
      </div>
      <div className="ml-2 flex items-center gap-1">
        {!isActive && (
          <Button size="icon" variant="ghost" onClick={onStart} disabled={disabled}>
            <Play className="h-4 w-4" />
          </Button>
        )}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" onClick={(e) => e.currentTarget.blur()}>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-w-[calc(100vw-1.5rem)]">
            <DropdownMenuItem asChild>
              <Link to="/tasks/$taskId" params={{ taskId: task.id }}>
                <ListChecks className="mr-2 h-4 w-4" />
                View details
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                setName(task.name);
                setEditing(true);
              }}
            >
              <Pencil className="mr-2 h-4 w-4" />
              Rename
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onComplete} disabled={isActive}>
              <Check className="mr-2 h-4 w-4" />
              Mark complete
            </DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Folder className="mr-2 h-4 w-4" />
                Move to project
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuItem onClick={() => onMove(null)}>No project</DropdownMenuItem>
                {projects.map((p) => (
                  <DropdownMenuItem key={p.id} onClick={() => onMove(p.id)}>
                    {p.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onDelete} className="text-destructive focus:text-destructive">
              <Trash2 className="mr-2 h-4 w-4" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
