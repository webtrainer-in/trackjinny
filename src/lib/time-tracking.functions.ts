import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const taskSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(500).optional(),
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
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return task;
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
    return data ?? null;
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
      .select("id, started_at")
      .eq("user_id", context.userId)
      .is("ended_at", null)
      .limit(1)
      .single();

    if (active) {
      const endedAt = new Date().toISOString();
      const duration = Math.round(
        (new Date(endedAt).getTime() - new Date(active.started_at).getTime()) / 1000,
      );
      await context.supabase
        .from("time_entries")
        .update({ ended_at: endedAt, duration_seconds: duration })
        .eq("id", active.id);
    }

    const { data: entry, error } = await context.supabase
      .from("time_entries")
      .insert({
        user_id: context.userId,
        task_id: data.taskId,
        note: data.note ?? null,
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
      .select("started_at")
      .eq("id", data.entryId)
      .eq("user_id", context.userId)
      .single();

    if (fetchError) throw new Error(fetchError.message);
    if (!entry) throw new Error("Entry not found");

    const endedAt = new Date().toISOString();
    const duration = Math.round(
      (new Date(endedAt).getTime() - new Date(entry.started_at).getTime()) / 1000,
    );

    const { data: updated, error } = await context.supabase
      .from("time_entries")
      .update({ ended_at: endedAt, duration_seconds: duration })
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
      .select("started_at")
      .eq("user_id", context.userId)
      .is("ended_at", null)
      .limit(1)
      .single();

    const activeSeconds = active
      ? Math.round((now.getTime() - new Date(active.started_at).getTime()) / 1000)
      : 0;

    return {
      totalSeconds: completedSeconds + activeSeconds,
      entryCount: (data ?? []).length + (active ? 1 : 0),
    };
  });

export const getTaskTotals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("time_entries")
      .select("task_id, duration_seconds, started_at, ended_at")
      .eq("user_id", context.userId);

    if (error) throw new Error(error.message);

    const totals: Record<string, { totalSeconds: number; entryCount: number }> = {};
    for (const entry of data ?? []) {
      const seconds =
        entry.duration_seconds ??
        (entry.ended_at
          ? 0
          : Math.round((Date.now() - new Date(entry.started_at).getTime()) / 1000));
      const current = totals[entry.task_id] ?? { totalSeconds: 0, entryCount: 0 };
      current.totalSeconds += seconds;
      current.entryCount += 1;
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

    const totalSeconds = (entries ?? []).reduce(
      (sum, e) =>
        sum +
        (e.duration_seconds ??
          (e.ended_at ? 0 : Math.round((Date.now() - new Date(e.started_at).getTime()) / 1000))),
      0,
    );

    return { task, entries: entries ?? [], totalSeconds };
  });
