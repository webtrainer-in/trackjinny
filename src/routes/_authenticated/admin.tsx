import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getIsAdmin, getWorkLimits, updateWorkLimits } from "@/lib/time-tracking.functions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Admin settings — Time Tracker" },
      {
        name: "description",
        content: "Set the maximum continuous working time allowed before a break is required.",
      },
      { property: "og:title", content: "Admin settings — Time Tracker" },
      {
        property: "og:description",
        content: "Set the maximum continuous working time allowed before a break is required.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  const queryClient = useQueryClient();
  const fetchIsAdmin = useServerFn(getIsAdmin);
  const fetchLimits = useServerFn(getWorkLimits);
  const saveLimits = useServerFn(updateWorkLimits);

  const adminQuery = useQuery({ queryKey: ["is-admin"], queryFn: fetchIsAdmin });
  const limitsQuery = useQuery({ queryKey: ["work-limits"], queryFn: fetchLimits });

  const [maxMinutes, setMaxMinutes] = useState("240");
  const [graceMinutes, setGraceMinutes] = useState("5");

  useEffect(() => {
    if (limitsQuery.data) {
      setMaxMinutes(String(limitsQuery.data.maxSessionMinutes));
      setGraceMinutes(String(limitsQuery.data.graceMinutes));
    }
  }, [limitsQuery.data]);

  const saveMutation = useMutation({
    mutationFn: (vars: { maxSessionMinutes: number; graceMinutes: number }) =>
      saveLimits({ data: vars }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["work-limits"] });
      toast.success("Work limit saved");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (adminQuery.isLoading) {
    return <div className="mx-auto max-w-2xl p-4 text-muted-foreground">Loading…</div>;
  }

  if (!adminQuery.data) {
    return (
      <div className="mx-auto max-w-2xl p-4">
        <Card>
          <CardContent className="p-6 text-center text-muted-foreground">
            You do not have permission to view this page.
          </CardContent>
        </Card>
      </div>
    );
  }

  const hours = Math.floor(Number(maxMinutes) / 60);
  const mins = Number(maxMinutes) % 60;

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4 pb-20">
      <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
        <ShieldCheck className="h-6 w-6 text-primary" />
        Admin settings
      </h1>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Maximum working time without a break</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate({
                maxSessionMinutes: Math.max(15, Number(maxMinutes) || 240),
                graceMinutes: Math.max(1, Number(graceMinutes) || 5),
              });
            }}
          >
            <div className="space-y-1">
              <Label htmlFor="max-minutes">Limit (minutes)</Label>
              <Input
                id="max-minutes"
                type="number"
                min={15}
                max={1440}
                value={maxMinutes}
                onChange={(e) => setMaxMinutes(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                That is {hours}h {mins}m of continuous tracking before everyone is warned.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {[120, 180, 240, 360, 480].map((m) => (
                  <Button
                    key={m}
                    type="button"
                    size="sm"
                    variant={maxMinutes === String(m) ? "default" : "outline"}
                    onClick={() => setMaxMinutes(String(m))}
                  >
                    {m / 60}h
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="grace-minutes">Time to respond before auto-stop (minutes)</Label>
              <Input
                id="grace-minutes"
                type="number"
                min={1}
                max={120}
                value={graceMinutes}
                onChange={(e) => setGraceMinutes(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                If nobody answers the warning within this time, the timer stops on its own and the
                session is flagged in red for review.
              </p>
            </div>

            <Button type="submit" disabled={saveMutation.isPending}>
              Save
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
