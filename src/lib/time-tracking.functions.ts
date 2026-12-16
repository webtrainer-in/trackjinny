import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  getAutoStopDetails,
  getLiveWorkedSeconds,
} from "@/lib/time-tracking.logic";

const taskSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(500).optional(),
  projectId: z.string().uuid().nullable().optional(),
});

const projectSchema = z.object({
  name: z.string().min(1).max(120),
  color: z.string().max(30).optional(),
});

const deleteProjectSchema = z.object({
  projectId: z.string().uuid(),
  deleteTasks: z.boolean().optional(),
});

const renameTaskSchema = z.object({
  taskId: z.string().uuid(),
  name: z.string().min(1).max(200),
});

const renameProjectSchema = z.object({
  projectId: z.string().uuid(),
  name: z.string().min(1).max(120),
});

const updateEntrySchema = z.object({
  entryId: z.string().uuid(),
  durationSeconds: z.number().int().min(0).max(24 * 3600 * 31),
  note: z.string().max(500).optional(),
});

const assignTaskSchema = z.object({
  taskId: z.string().uuid(),
  projectId: z.string().uuid().nullable(),
});

const taskIdSchema = z.object({
  taskId: z.string().uuid(),
});

const startEntrySchema = z.object({
  taskId: z.string().uuid(),
  note: z.string().max(500).optional(),
});

const stopEntrySchema = z.object({
  entryId: z.string().uuid(),
});

const pauseEntrySchema = z.object({
  entryId: z.string().uuid(),
  minutes: z.number().int().min(1).max(480),
});

const entryIdSchema = z.object({
  entryId: z.string().uuid(),
});

const extendBreakSchema = z.object({
  entryId: z.string().uuid(),
  minutes: z.number().int().min(1).max(480),
});

const manualEntrySchema = z.object({
  taskId: z.string().uuid(),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime(),
  breakMinutes: z.number().int().min(0).max(24 * 60).optional(),
  note: z.string().max(500).optional(),
});

const editEntryTimesSchema = z.object({
  entryId: z.string().uuid(),
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime(),
  breakMinutes: z.number().int().min(0).max(24 * 60).optional(),
  note: z.string().max(500).optional(),
});

const dateRangeSchema = z.object({
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export const getTasks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("tasks")
      .select("*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false });

    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => taskSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { data: task, error } = await context.supabase
      .from("tasks")
      .insert({
        user_id: context.userId,
        name: data.name,
        description: data.description ?? null,
        project_id: data.projectId ?? null,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return task;
  });

export const getProjects = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("projects")
      .select("*")
      .eq("user_id", context.userId)
      .order("created_at", { ascending: true });

    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => projectSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { data: project, error } = await context.supabase
      .from("projects")
      .insert({
        user_id: context.userId,
        name: data.name,
        color: data.color ?? null,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return project;
  });

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => deleteProjectSchema.parse(data))
  .handler(async ({ context, data }) => {
    if (data.deleteTasks) {
      const { error: tasksError } = await context.supabase
        .from("tasks")
        .delete()
        .eq("project_id", data.projectId)
        .eq("user_id", context.userId);
      if (tasksError) throw new Error(tasksError.message);
    }

    const { error } = await context.supabase
      .from("projects")
      .delete()
      .eq("id", data.projectId)
      .eq("user_id", context.userId);

    if (error) throw new Error(error.message);
    return { success: true };
  });

export const renameTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => renameTaskSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("tasks")
      .update({ name: data.name })
      .eq("id", data.taskId)
      .eq("user_id", context.userId);

    if (error) throw new Error(error.message);
    return { success: true };
  });

export const setTaskProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => assignTaskSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("tasks")
      .update({ project_id: data.projectId })
      .eq("id", data.taskId)
      .eq("user_id", context.userId);

    if (error) throw new Error(error.message);
    return { success: true };
  });

export const renameProject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => renameProjectSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("projects")
      .update({ name: data.name })
      .eq("id", data.projectId)
      .eq("user_id", context.userId);

    if (error) throw new Error(error.message);
    return { success: true };
  });

export const updateTimeEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => updateEntrySchema.parse(data))
  .handler(async ({ context, data }) => {
    const { data: entry, error: fetchError } = await context.supabase
      .from("time_entries")
      .select("started_at")
      .eq("id", data.entryId)
      .eq("user_id", context.userId)
      .single();

    if (fetchError) throw new Error(fetchError.message);
    if (!entry) throw new Error("Entry not found");

    const endedAt = new Date(
      new Date(entry.started_at).getTime() + data.durationSeconds * 1000,
    ).toISOString();

    const { error } = await context.supabase
      .from("time_entries")
      .update({
        duration_seconds: data.durationSeconds,
        ended_at: endedAt,
        note: data.note ?? null,
      })
      .eq("id", data.entryId)
      .eq("user_id", context.userId);

    if (error) throw new Error(error.message);
    return { success: true };
  });

export const setTaskCompleted = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) =>
    z.object({ taskId: z.string().uuid(), completed: z.boolean() }).parse(data),
  )
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("tasks")
      .update({ completed_at: data.completed ? new Date().toISOString() : null })
      .eq("id", data.taskId)
      .eq("user_id", context.userId);

    if (error) throw new Error(error.message);
    return { success: true };
  });

export const deleteTask = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => taskIdSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("tasks")
      .delete()
      .eq("id", data.taskId)
      .eq("user_id", context.userId);

    if (error) throw new Error(error.message);
    return { success: true };
  });

export const getActiveTimeEntry = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("time_entries")
      .select("*, tasks(name)") // type inference for joined tables is limited; cast in UI
      .eq("user_id", context.userId)
      .is("ended_at", null)
      .order("started_at", { ascending: false })
      .limit(1)
      .single();

    if (error && error.code !== "PGRST116") throw new Error(error.message);
    if (!data) return null;

    // Safety net: if the browser was closed while a timer kept running past the
    // configured continuous-work limit (plus grace), stop it retroactively and
    // flag it so the user can correct the hours.
    if (!data.paused_at) {
      const { data: settings } = await context.supabase
        .from("app_settings")
        .select("max_session_minutes, grace_minutes")
        .eq("id", true)
        .maybeSingle();

      const autoStop = getAutoStopDetails(
        {
          startedAt: data.started_at,
          continuousWorkStartedAt: data.continuous_work_started_at,
          breakSeconds: data.break_seconds,
          pausedAt: data.paused_at,
        },
        (settings?.max_session_minutes ?? 240) * 60,
        (settings?.grace_minutes ?? 5) * 60,
      );

      if (autoStop) {
        const { data: stoppedEntry, error: stopError } = await context.supabase
          .from("time_entries")
          .update({
            ended_at: autoStop.endedAt,
            duration_seconds: autoStop.durationSeconds,
            paused_at: null,
            pause_minutes: null,
            auto_stopped: true,
          })
          .eq("id", data.id)
          .eq("user_id", context.userId)
          .is("ended_at", null)
          .is("paused_at", null)
          .select("id")
          .maybeSingle();
        if (stopError) throw new Error(stopError.message);
        if (stoppedEntry) return null;

        const { data: refreshed, error: refreshError } = await context.supabase
          .from("time_entries")
          .select("*, tasks(name)")
          .eq("user_id", context.userId)
          .is("ended_at", null)
          .order("started_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (refreshError) throw new Error(refreshError.message);
        return refreshed;
      }
    }

    return data;
  });


export const getRecentTimeEntries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data) => dateRangeSchema.parse(data))
  .handler(async ({ context, data }) => {
    let query = context.supabase
      .from("time_entries")
      .select("*, tasks(name)") // cast in UI
      .eq("user_id", context.userId)
      .order("started_at", { ascending: false });

    if (data.from) {
      query = query.gte("started_at", data.from);
    }
    if (data.to) {
      query = query.lt("started_at", data.to);
    }

    const { data: entries, error } = await query.limit(100);
    if (error) throw new Error(error.message);
    return entries ?? [];
  });

export const startTimeEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => startEntrySchema.parse(data))
  .handler(async ({ context, data }) => {
    // Stop any currently active entry first
    const { data: active } = await context.supabase
      .from("time_entries")
      .select("id, started_at, break_seconds, paused_at")
      .eq("user_id", context.userId)
      .is("ended_at", null)
      .limit(1)
      .single();

    if (active) {
      const endedAt = new Date().toISOString();
      let breakSeconds = active.break_seconds ?? 0;
      if (active.paused_at) {
        breakSeconds += Math.max(
          0,
          Math.round((Date.now() - new Date(active.paused_at).getTime()) / 1000),
        );
      }
      const duration = Math.max(
        0,
        Math.round((new Date(endedAt).getTime() - new Date(active.started_at).getTime()) / 1000) -
          breakSeconds,
      );
      await context.supabase
        .from("time_entries")
        .update({
          ended_at: endedAt,
          duration_seconds: duration,
          break_seconds: breakSeconds,
          paused_at: null,
          pause_minutes: null,
        })
        .eq("id", active.id);
    }

    const startedAt = new Date().toISOString();
    const { data: entry, error } = await context.supabase
      .from("time_entries")
      .insert({
        user_id: context.userId,
        task_id: data.taskId,
        note: data.note ?? null,
        started_at: startedAt,
        continuous_work_started_at: startedAt,
      })
      .select("*, tasks(name)") // cast in UI
      .single();

    if (error) throw new Error(error.message);
    return entry;
  });

export const stopTimeEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => stopEntrySchema.parse(data))
  .handler(async ({ context, data }) => {
    const { data: entry, error: fetchError } = await context.supabase
      .from("time_entries")
      .select("started_at, break_seconds, paused_at")
      .eq("id", data.entryId)
      .eq("user_id", context.userId)
      .single();

    if (fetchError) throw new Error(fetchError.message);
    if (!entry) throw new Error("Entry not found");

    const endedAt = new Date().toISOString();
    let breakSeconds = entry.break_seconds ?? 0;
    if (entry.paused_at) {
      breakSeconds += Math.max(
        0,
        Math.round((Date.now() - new Date(entry.paused_at).getTime()) / 1000),
      );
    }
    const duration = Math.max(
      0,
      Math.round((new Date(endedAt).getTime() - new Date(entry.started_at).getTime()) / 1000) -
        breakSeconds,
    );

    const { data: updated, error } = await context.supabase
      .from("time_entries")
      .update({
        ended_at: endedAt,
        duration_seconds: duration,
        break_seconds: breakSeconds,
        paused_at: null,
        pause_minutes: null,
      })
      .eq("id", data.entryId)
      .select("*, tasks(name)") // cast in UI
      .single();

    if (error) throw new Error(error.message);
    return updated;
  });

export const getTodaySummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).toISOString();

    const { data, error } = await context.supabase
      .from("time_entries")
      .select("duration_seconds, task_id, tasks(name)") // cast in UI
      .eq("user_id", context.userId)
      .gte("started_at", startOfDay)
      .lt("started_at", endOfDay);

    if (error) throw new Error(error.message);

    const completedSeconds = (data ?? []).reduce(
      (sum, entry) => sum + (entry.duration_seconds ?? 0),
      0,
    );

    // Include active entry duration
    const { data: active } = await context.supabase
      .from("time_entries")
      .select("started_at, break_seconds, paused_at")
      .eq("user_id", context.userId)
      .is("ended_at", null)
      .limit(1)
      .single();

    const activeSeconds = active
      ? getLiveWorkedSeconds(
          {
            startedAt: active.started_at,
            breakSeconds: active.break_seconds,
            pausedAt: active.paused_at,
          },
          now.getTime(),
        )
      : 0;

    return {
      totalSeconds: completedSeconds + activeSeconds,
      entryCount: (data ?? []).length + (active ? 1 : 0),
    };
  });

export const getWeeklySummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

    const { data, error } = await context.supabase
      .from("time_entries")
      .select("started_at, ended_at, duration_seconds, break_seconds, paused_at")
      .eq("user_id", context.userId)
      .gte("started_at", start.toISOString())
      .lt("started_at", end.toISOString());

    if (error) throw new Error(error.message);

    const days: { date: string; seconds: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      days.push({
        date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
        seconds: 0,
      });
    }

    for (const entry of data ?? []) {
      const started = new Date(entry.started_at);
      const key = `${started.getFullYear()}-${String(started.getMonth() + 1).padStart(2, "0")}-${String(started.getDate()).padStart(2, "0")}`;
      const seconds = Math.max(
        0,
        (entry.duration_seconds ??
          (entry.ended_at
            ? 0
            : getLiveWorkedSeconds(
                {
                  startedAt: entry.started_at,
                  breakSeconds: entry.break_seconds,
                  pausedAt: entry.paused_at,
                },
                Date.now(),
              ))),
      );
      const day = days.find((d) => d.date === key);
      if (day) day.seconds += seconds;
    }
    return days;
  });

export const getTaskTotals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("time_entries")
      .select("task_id, duration_seconds, started_at, ended_at, break_seconds, paused_at, auto_stopped")
      .eq("user_id", context.userId);

    if (error) throw new Error(error.message);

    const totals: Record<string, { totalSeconds: number; entryCount: number; hasAutoStopped: boolean }> = {};
    for (const entry of data ?? []) {
      const seconds = entry.duration_seconds ??
        (entry.ended_at
          ? 0
          : getLiveWorkedSeconds(
              {
                startedAt: entry.started_at,
                breakSeconds: entry.break_seconds,
                pausedAt: entry.paused_at,
              },
              Date.now(),
            ));
      const current = totals[entry.task_id] ?? { totalSeconds: 0, entryCount: 0, hasAutoStopped: false };
      current.totalSeconds += seconds;
      current.entryCount += 1;
      if (entry.auto_stopped) current.hasAutoStopped = true;
      totals[entry.task_id] = current;
    }
    return totals;
  });

export const getTaskDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data) => taskIdSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { data: task, error: taskError } = await context.supabase
      .from("tasks")
      .select("*")
      .eq("id", data.taskId)
      .eq("user_id", context.userId)
      .single();

    if (taskError) throw new Error(taskError.message);

    const { data: entries, error } = await context.supabase
      .from("time_entries")
      .select("*")
      .eq("user_id", context.userId)
      .eq("task_id", data.taskId)
      .order("started_at", { ascending: false })
      .limit(200);

    if (error) throw new Error(error.message);

    const nowMs = Date.now();
    const totalSeconds = (entries ?? []).reduce((sum, entry) => {
      const seconds = entry.duration_seconds ??
        (entry.ended_at
          ? 0
          : getLiveWorkedSeconds(
              {
                startedAt: entry.started_at,
                breakSeconds: entry.break_seconds,
                pausedAt: entry.paused_at,
              },
              nowMs,
            ));
      return sum + seconds;
    }, 0);

    return { task, entries: entries ?? [], totalSeconds };
  });

export const getDailyReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data) => dateRangeSchema.parse(data))
  .handler(async ({ context, data }) => {
    let query = context.supabase
      .from("time_entries")
      .select("started_at, ended_at, duration_seconds, break_seconds, paused_at, task_id, tasks(name, project_id)")
      .eq("user_id", context.userId)
      .order("started_at", { ascending: false });

    if (data.from) query = query.gte("started_at", data.from);
    if (data.to) query = query.lt("started_at", data.to);

    const { data: entries, error } = await query.limit(1000);
    if (error) throw new Error(error.message);

    const { data: projects } = await context.supabase
      .from("projects")
      .select("id, name")
      .eq("user_id", context.userId);
    const projectNames = new Map((projects ?? []).map((p) => [p.id, p.name]));

    const days = new Map<
      string,
      { date: string; totalSeconds: number; breakSeconds: number; tasks: Map<string, { taskId: string; taskName: string; projectName: string | null; totalSeconds: number; breakSeconds: number; entryCount: number }> }
    >();

    const nowMs = Date.now();
    for (const entry of entries ?? []) {
      const started = new Date(entry.started_at);
      const date = `${started.getFullYear()}-${String(started.getMonth() + 1).padStart(2, "0")}-${String(started.getDate()).padStart(2, "0")}`;
      const seconds =
        entry.duration_seconds ??
        (entry.ended_at
          ? 0
          : getLiveWorkedSeconds(
              {
                startedAt: entry.started_at,
                breakSeconds: entry.break_seconds,
                pausedAt: entry.paused_at,
              },
              nowMs,
            ));

      const joined = entry as unknown as { tasks: { name: string; project_id: string | null } | null };
      const taskName = joined.tasks?.name ?? "Unknown task";
      const projectName = joined.tasks?.project_id
        ? projectNames.get(joined.tasks.project_id) ?? null
        : null;

      const breakSeconds =
        (entry.break_seconds ?? 0) +
        (!entry.ended_at && entry.paused_at
          ? Math.max(0, Math.round((nowMs - new Date(entry.paused_at).getTime()) / 1000))
          : 0);
      const day = days.get(date) ?? { date, totalSeconds: 0, breakSeconds: 0, tasks: new Map() };
      day.totalSeconds += seconds;
      day.breakSeconds += breakSeconds;
      const task = day.tasks.get(entry.task_id) ?? {
        taskId: entry.task_id,
        taskName,
        projectName,
        totalSeconds: 0,
        breakSeconds: 0,
        entryCount: 0,
      };
      task.totalSeconds += seconds;
      task.breakSeconds += breakSeconds;
      task.entryCount += 1;
      day.tasks.set(entry.task_id, task);
      days.set(date, day);
    }

    return Array.from(days.values())
      .map((day) => ({
        date: day.date,
        totalSeconds: day.totalSeconds,
        breakSeconds: day.breakSeconds,
        tasks: Array.from(day.tasks.values()).sort((a, b) => b.totalSeconds - a.totalSeconds),
      }))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  });

export const pauseTimeEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => pauseEntrySchema.parse(data))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("time_entries")
      .update({ paused_at: new Date().toISOString(), pause_minutes: data.minutes })
      .eq("id", data.entryId)
      .eq("user_id", context.userId)
      .is("ended_at", null);

    if (error) throw new Error(error.message);
    return { success: true };
  });

export const resumeTimeEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => entryIdSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { data: entry, error: fetchError } = await context.supabase
      .from("time_entries")
      .select("break_seconds, paused_at")
      .eq("id", data.entryId)
      .eq("user_id", context.userId)
      .single();

    if (fetchError) throw new Error(fetchError.message);
    if (!entry?.paused_at) return { success: true };

    const resumedAt = new Date();
    const breakSeconds =
      (entry.break_seconds ?? 0) +
      Math.max(0, Math.round((resumedAt.getTime() - new Date(entry.paused_at).getTime()) / 1000));

    const { error } = await context.supabase
      .from("time_entries")
      .update({
        break_seconds: breakSeconds,
        paused_at: null,
        pause_minutes: null,
        continuous_work_started_at: resumedAt.toISOString(),
      })
      .eq("id", data.entryId)
      .eq("user_id", context.userId);

    if (error) throw new Error(error.message);
    return { success: true, breakSeconds };
  });

export const extendBreak = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => extendBreakSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { data: entry, error: fetchError } = await context.supabase
      .from("time_entries")
      .select("pause_minutes, paused_at")
      .eq("id", data.entryId)
      .eq("user_id", context.userId)
      .single();

    if (fetchError) throw new Error(fetchError.message);
    if (!entry?.paused_at) throw new Error("Session is not paused");

    const minutes = Math.min(480, (entry.pause_minutes ?? 0) + data.minutes);
    const { error } = await context.supabase
      .from("time_entries")
      .update({ pause_minutes: minutes })
      .eq("id", data.entryId)
      .eq("user_id", context.userId);

    if (error) throw new Error(error.message);
    return { success: true, pauseMinutes: minutes };
  });


export const createManualTimeEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => manualEntrySchema.parse(data))
  .handler(async ({ context, data }) => {
    const start = new Date(data.startedAt).getTime();
    const end = new Date(data.endedAt).getTime();
    if (end <= start) throw new Error("End time must be after start time");

    const breakSeconds = (data.breakMinutes ?? 0) * 60;
    const duration = Math.round((end - start) / 1000) - breakSeconds;
    if (duration < 0) throw new Error("Break is longer than the session");

    const { data: entry, error } = await context.supabase
      .from("time_entries")
      .insert({
        user_id: context.userId,
        task_id: data.taskId,
        started_at: data.startedAt,
        ended_at: data.endedAt,
        duration_seconds: duration,
        break_seconds: breakSeconds,
        note: data.note ?? null,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return entry;
  });

export const updateTimeEntryTimes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => editEntryTimesSchema.parse(data))
  .handler(async ({ context, data }) => {
    const start = new Date(data.startedAt).getTime();
    const end = new Date(data.endedAt).getTime();
    if (end <= start) throw new Error("End time must be after start time");

    const breakSeconds = (data.breakMinutes ?? 0) * 60;
    const duration = Math.round((end - start) / 1000) - breakSeconds;
    if (duration < 0) throw new Error("Break is longer than the session");

    const { error } = await context.supabase
      .from("time_entries")
      .update({
        started_at: data.startedAt,
        ended_at: data.endedAt,
        duration_seconds: duration,
        break_seconds: breakSeconds,
        note: data.note ?? null,
        paused_at: null,
        pause_minutes: null,
      })
      .eq("id", data.entryId)
      .eq("user_id", context.userId);

    if (error) throw new Error(error.message);
    return { success: true };
  });

export const deleteTimeEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => entryIdSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("time_entries")
      .delete()
      .eq("id", data.entryId)
      .eq("user_id", context.userId);

    if (error) throw new Error(error.message);
    return { success: true };
  });

const workLimitSchema = z.object({
  maxSessionMinutes: z.number().int().min(15).max(24 * 60),
  graceMinutes: z.number().int().min(1).max(120),
});

export const getIsAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (error) throw new Error(error.message);
    return Boolean(data);
  });

export const getWorkLimits = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("app_settings")
      .select("max_session_minutes, grace_minutes")
      .eq("id", true)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return {
      maxSessionMinutes: data?.max_session_minutes ?? 240,
      graceMinutes: data?.grace_minutes ?? 5,
    };
  });

export const updateWorkLimits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => workLimitSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Only admins can change work limits");

    const { error } = await context.supabase
      .from("app_settings")
      .update({
        max_session_minutes: data.maxSessionMinutes,
        grace_minutes: data.graceMinutes,
      })
      .eq("id", true);

    if (error) throw new Error(error.message);
    return { success: true };
  });

export const resetContinuousWork = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => entryIdSchema.parse(data))
  .handler(async ({ context, data }) => {
    const continuousWorkStartedAt = new Date().toISOString();
    const { data: updated, error } = await context.supabase
      .from("time_entries")
      .update({ continuous_work_started_at: continuousWorkStartedAt })
      .eq("id", data.entryId)
      .eq("user_id", context.userId)
      .is("ended_at", null)
      .is("paused_at", null)
      .select("id")
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!updated) throw new Error("Active session is no longer available");
    return { continuousWorkStartedAt };
  });

export const autoStopTimeEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => entryIdSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { data: entry, error: fetchError } = await context.supabase
      .from("time_entries")
      .select("started_at, continuous_work_started_at, break_seconds, paused_at")
      .eq("id", data.entryId)
      .eq("user_id", context.userId)
      .is("ended_at", null)
      .maybeSingle();

    if (fetchError) throw new Error(fetchError.message);
    if (!entry || entry.paused_at) return { success: true, stopped: false };

    const { data: settings } = await context.supabase
      .from("app_settings")
      .select("max_session_minutes, grace_minutes")
      .eq("id", true)
      .maybeSingle();
    const autoStop = getAutoStopDetails(
      {
        startedAt: entry.started_at,
        continuousWorkStartedAt: entry.continuous_work_started_at,
        breakSeconds: entry.break_seconds,
        pausedAt: entry.paused_at,
      },
      (settings?.max_session_minutes ?? 240) * 60,
      (settings?.grace_minutes ?? 5) * 60,
    );
    if (!autoStop) return { success: true, stopped: false };

    const { data: stoppedEntry, error } = await context.supabase
      .from("time_entries")
      .update({
        ended_at: autoStop.endedAt,
        duration_seconds: autoStop.durationSeconds,
        paused_at: null,
        pause_minutes: null,
        auto_stopped: true,
      })
      .eq("id", data.entryId)
      .eq("user_id", context.userId)
      .is("ended_at", null)
      .is("paused_at", null)
      .select("id")
      .maybeSingle();

    if (error) throw new Error(error.message);
    return { success: true, stopped: Boolean(stoppedEntry) };
  });

export const clearAutoStopFlag = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => entryIdSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("time_entries")
      .update({ auto_stopped: false })
      .eq("id", data.entryId)
      .eq("user_id", context.userId);

    if (error) throw new Error(error.message);
    return { success: true };
  });

const projectTimezoneSchema = z.object({
  projectId: z.string().uuid(),
  timezone: z.string().max(80).nullable(),
});

export const setProjectTimezone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => projectTimezoneSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("projects")
      .update({ client_timezone: data.timezone })
      .eq("id", data.projectId)
      .eq("user_id", context.userId);

    if (error) throw new Error(error.message);
    return { success: true };
  });

const sessionScheduleSchema = z.object({
  taskId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

export const getSessionSchedule = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((data) => sessionScheduleSchema.parse(data))
  .handler(async ({ context, data }) => {
    const { data: tasks, error: tasksError } = await context.supabase
      .from("tasks")
      .select("id, name, project_id")
      .eq("user_id", context.userId);
    if (tasksError) throw new Error(tasksError.message);

    const { data: projects, error: projectsError } = await context.supabase
      .from("projects")
      .select("id, name, client_timezone")
      .eq("user_id", context.userId);
    if (projectsError) throw new Error(projectsError.message);

    const projectMap = new Map((projects ?? []).map((p) => [p.id, p]));
    let taskList = tasks ?? [];
    if (data.taskId) taskList = taskList.filter((t) => t.id === data.taskId);
    if (data.projectId) taskList = taskList.filter((t) => t.project_id === data.projectId);
    const taskMap = new Map(taskList.map((t) => [t.id, t]));
    if (taskMap.size === 0) return [];

    let query = context.supabase
      .from("time_entries")
      .select("id, task_id, started_at, ended_at, duration_seconds, break_seconds, note")
      .eq("user_id", context.userId)
      .in("task_id", Array.from(taskMap.keys()))
      .not("ended_at", "is", null)
      .order("started_at", { ascending: true });

    if (data.from) query = query.gte("started_at", data.from);
    if (data.to) query = query.lt("started_at", data.to);

    const { data: entries, error } = await query.limit(2000);
    if (error) throw new Error(error.message);

    let cumulative = 0;
    return (entries ?? []).map((entry, index) => {
      const task = taskMap.get(entry.task_id);
      const project = task?.project_id ? projectMap.get(task.project_id) ?? null : null;
      const seconds = Math.max(entry.duration_seconds ?? 0, 0);
      cumulative += seconds;
      return {
        index: index + 1,
        entryId: entry.id,
        taskId: entry.task_id,
        taskName: task?.name ?? "Unknown task",
        projectName: project?.name ?? null,
        clientTimezone: project?.client_timezone ?? null,
        startedAt: entry.started_at,
        endedAt: entry.ended_at,
        durationSeconds: seconds,
        cumulativeSeconds: cumulative,
        note: entry.note ?? null,
      };
    });
  });
