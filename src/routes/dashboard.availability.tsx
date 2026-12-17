import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ArrowLeft, CalendarClock, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { getWorkspaceTimezone, saveWorkspaceTimezone } from "@/lib/tenant.functions";
import {
  groupRecurringBlocks,
  type RecurringBlockGroup,
  type StoredRecurringBlock,
  type StoredSpecialHours,
} from "@/lib/schedule-blocks";
import { COMMON_TIMEZONES as TIMEZONES, timezoneLabel } from "@/lib/timezone-from-address";

export const Route = createFileRoute("/dashboard/availability")({
  component: AvailabilityPage,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/onboarding" });
  },
  head: () => ({ meta: [{ title: "Availability - Dashboard" }] }),
});

type DayState = { active: boolean; start: string; end: string };

const DAYS: { dow: number; label: string }[] = [
  { dow: 1, label: "Monday" },
  { dow: 2, label: "Tuesday" },
  { dow: 3, label: "Wednesday" },
  { dow: 4, label: "Thursday" },
  { dow: 5, label: "Friday" },
  { dow: 6, label: "Saturday" },
  { dow: 0, label: "Sunday" },
];

const DEFAULT: DayState = { active: false, start: "09:00", end: "17:00" };

const dayLabel = (dow: number) => DAYS.find((d) => d.dow === dow)?.label ?? String(dow);

const specialDateLabel = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });



function AvailabilityPage() {
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [state, setState] = useState<Record<number, DayState>>(() =>
    Object.fromEntries(DAYS.map((d) => [d.dow, { ...DEFAULT }])),
  );
  const [initial, setInitial] = useState<Record<number, DayState>>(() =>
    Object.fromEntries(DAYS.map((d) => [d.dow, { ...DEFAULT }])),
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [timezone, setTimezone] = useState("UTC");
  const [savingTz, setSavingTz] = useState(false);
  const [suggestedTz, setSuggestedTz] = useState<string | null>(null);

  const [blocks, setBlocks] = useState<StoredRecurringBlock[]>([]);
  const [blockDays, setBlockDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [blockStart, setBlockStart] = useState("11:00");
  const [blockEnd, setBlockEnd] = useState("20:00");
  const [blockLabel, setBlockLabel] = useState("Work");
  const [savingBlock, setSavingBlock] = useState(false);

  const [specialHours, setSpecialHours] = useState<StoredSpecialHours[]>([]);
  const [specialDate, setSpecialDate] = useState("");
  const [specialStart, setSpecialStart] = useState("08:00");
  const [specialEnd, setSpecialEnd] = useState("20:00");
  const [specialLabel, setSpecialLabel] = useState("Special hours");
  const [savingSpecial, setSavingSpecial] = useState(false);

  const saveTimezone = async (tz: string) => {
    if (!workspaceId) return;
    const prev = timezone;
    setTimezone(tz);
    setSavingTz(true);
    try {
      await saveWorkspaceTimezone({ data: { workspaceId, timezone: tz } });
      toast.success(`Timezone set to ${tz.replace(/_/g, " ")}`);
    } catch (e: any) {
      setTimezone(prev);
      toast.error(e?.message ?? "Failed to save timezone");
    } finally {
      setSavingTz(false);
    }
  };

  useEffect(() => {
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data: mem } = await supabase
        .from("workspace_members")
        .select("id, workspace_id")
        .eq("user_id", u.user.id).eq("is_active", true).limit(1).maybeSingle();
      if (!mem) { setLoading(false); return; }
      setMemberId(mem.id);
      setWorkspaceId(mem.workspace_id);
      try {
        const tzRes = await getWorkspaceTimezone({ data: { workspaceId: mem.workspace_id } });
        setTimezone(tzRes.timezone);
        setSuggestedTz(tzRes.suggested ?? null);
      } catch {
        /* keep UTC default */
      }


      const { data: avail, error } = await supabase
        .from("provider_availability")
        .select("day_of_week, start_time, end_time")
        .eq("workspace_id", mem.workspace_id)
        .eq("member_id", mem.id);
      if (error) toast.error(error.message);

      const next: Record<number, DayState> = Object.fromEntries(DAYS.map((d) => [d.dow, { ...DEFAULT }]));
      (avail ?? []).forEach((row: any) => {
        next[row.day_of_week] = {
          active: true,
          start: (row.start_time ?? "09:00:00").slice(0, 5),
          end: (row.end_time ?? "17:00:00").slice(0, 5),
        };
      });
      setState(next);
      setInitial(JSON.parse(JSON.stringify(next)));

      const { data: blockRows, error: blockErr } = await supabase
        .from("workspace_recurring_blocks")
        .select("id, day_of_week, start_time, end_time, label, active")
        .eq("workspace_id", mem.workspace_id)
        .order("start_time", { ascending: true });
      if (blockErr) toast.error(blockErr.message);
      setBlocks((blockRows ?? []) as StoredRecurringBlock[]);

      const { data: specialRows, error: specialErr } = await supabase
        .from("workspace_special_hours")
        .select("id, date, start_time, end_time, label, active")
        .eq("workspace_id", mem.workspace_id)
        .order("date", { ascending: true });
      if (specialErr) toast.error(specialErr.message);
      setSpecialHours((specialRows ?? []) as StoredSpecialHours[]);

      setLoading(false);
    })();
  }, []);

  const dirty = useMemo(() => JSON.stringify(state) !== JSON.stringify(initial), [state, initial]);

  const update = (dow: number, patch: Partial<DayState>) =>
    setState((prev) => ({ ...prev, [dow]: { ...prev[dow], ...patch } }));

  const save = async () => {
    if (!workspaceId || !memberId) return;
    // Validate
    for (const { dow, label } of DAYS) {
      const s = state[dow];
      if (s.active && s.start >= s.end) {
        return toast.error(`${label}: end time must be after start time`);
      }
    }
    setSaving(true);
    try {
      // Replace-strategy: delete all rows for this member, insert active ones
      const { error: delErr } = await supabase
        .from("provider_availability")
        .delete()
        .eq("workspace_id", workspaceId)
        .eq("member_id", memberId);
      if (delErr) throw delErr;

      const rows = DAYS.filter(({ dow }) => state[dow].active).map(({ dow }) => ({
        workspace_id: workspaceId,
        member_id: memberId,
        day_of_week: dow,
        start_time: `${state[dow].start}:00`,
        end_time: `${state[dow].end}:00`,
      }));
      if (rows.length) {
        const { error: insErr } = await supabase.from("provider_availability").insert(rows);
        if (insErr) throw insErr;
      }
      setInitial(JSON.parse(JSON.stringify(state)));
      toast.success("Availability saved");
    } catch (e: any) {
      toast.error(e.message ?? "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const groupedBlocks = useMemo(() => groupRecurringBlocks(blocks), [blocks]);

  const toggleBlockDay = (dow: number) =>
    setBlockDays((prev) =>
      prev.includes(dow) ? prev.filter((d) => d !== dow) : [...prev, dow].sort((a, b) => a - b),
    );

  const addBlock = async () => {
    if (!workspaceId) return;
    if (!blockDays.length) return toast.error("Pick at least one day");
    if (!blockStart || !blockEnd) return toast.error("Pick a start and end time");
    if (blockStart >= blockEnd) return toast.error("End time must be after start time");
    setSavingBlock(true);
    const rows = blockDays.map((dow) => ({
      workspace_id: workspaceId,
      day_of_week: dow,
      start_time: `${blockStart}:00`,
      end_time: `${blockEnd}:00`,
      label: blockLabel.trim() || "Blocked",
    }));
    const { data, error } = await supabase
      .from("workspace_recurring_blocks")
      .insert(rows)
      .select("id, day_of_week, start_time, end_time, label, active");
    setSavingBlock(false);
    if (error) return toast.error(error.message);
    setBlocks((prev) => [...prev, ...((data ?? []) as StoredRecurringBlock[])]);
    toast.success("Repeating block added");
  };

  const removeBlock = async (group: RecurringBlockGroup) => {
    const { error } = await supabase
      .from("workspace_recurring_blocks")
      .delete()
      .in("id", group.ids);
    if (error) return toast.error(error.message);
    setBlocks((prev) => prev.filter((b) => !group.ids.includes(b.id)));
    toast.success("Block removed");
  };

  const addSpecialHours = async () => {
    if (!workspaceId) return;
    if (!specialDate) return toast.error("Pick a date");
    if (!specialStart || !specialEnd) return toast.error("Pick a start and end time");
    if (specialStart >= specialEnd) return toast.error("End time must be after start time");
    setSavingSpecial(true);
    const { data, error } = await supabase
      .from("workspace_special_hours")
      .insert({
        workspace_id: workspaceId,
        date: specialDate,
        start_time: `${specialStart}:00`,
        end_time: `${specialEnd}:00`,
        label: specialLabel.trim() || "Special hours",
      })
      .select("id, date, start_time, end_time, label, active")
      .single();
    setSavingSpecial(false);
    if (error) return toast.error(error.message);
    setSpecialHours((prev) =>
      [...prev, data as StoredSpecialHours].sort((a, b) => a.date.localeCompare(b.date)),
    );
    setSpecialDate("");
    toast.success("Special hours added");
  };

  const removeSpecialHours = async (id: string) => {
    const { error } = await supabase.from("workspace_special_hours").delete().eq("id", id);
    if (error) return toast.error(error.message);
    setSpecialHours((prev) => prev.filter((r) => r.id !== id));
    toast.success("Special hours removed");
  };

  if (loading) {
    return <div className="min-h-screen grid place-items-center bg-background"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="min-h-screen bg-background pb-28">
      <div className="mx-auto max-w-3xl px-6 py-10">
        <div className="flex items-start justify-between gap-4">
          <div>
            <Link to="/dashboard/home" className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to home
            </Link>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-foreground">Weekly availability</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Set the recurring hours when clients can book you. Use exceptions on the calendar for one-off changes.
            </p>
          </div>
          <div className="hidden sm:block">
            <Button onClick={save} disabled={!dirty || saving} className="bg-primary hover:bg-primary">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save changes
            </Button>
          </div>
        </div>

        <div className="mt-8 rounded-2xl border bg-card p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Booking timezone</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                All hours, slots, reminders and texts use this timezone. Current time here:{" "}
                <span className="text-foreground">
                  {new Date().toLocaleTimeString("en-US", {
                    hour: "numeric",
                    minute: "2-digit",
                    timeZone: timezone,
                  })}
                </span>
              </p>
            </div>
            <select
              value={timezone}
              onChange={(e) => saveTimezone(e.target.value)}
              disabled={savingTz}
              className="h-10 rounded-md border bg-background px-3 text-sm text-foreground"
              aria-label="Booking timezone"
            >
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz.replace(/_/g, " ")}
                </option>
              ))}
            </select>
          </div>
          {suggestedTz && suggestedTz !== timezone && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
              <p className="text-xs text-muted-foreground">
                Your business address looks like {timezoneLabel(suggestedTz)}, but bookings are running on{" "}
                {timezone.replace(/_/g, " ")}.
              </p>
              <Button size="sm" variant="outline" disabled={savingTz} onClick={() => saveTimezone(suggestedTz)}>
                Use {suggestedTz.replace(/_/g, " ")}
              </Button>
            </div>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Changing this does not move appointments that are already booked, so double-check upcoming bookings
            on your calendar after you switch.
          </p>
        </div>

        <div className="mt-6 overflow-hidden rounded-2xl border bg-card shadow-sm">

          {DAYS.map(({ dow, label }, idx) => {
            const s = state[dow];
            return (
              <div
                key={dow}
                className={`flex flex-wrap items-center gap-4 px-5 py-4 ${idx !== DAYS.length - 1 ? "border-b" : ""} ${s.active ? "" : "bg-background/40"}`}
              >
                <div className="flex min-w-[160px] items-center gap-3">
                  <Switch checked={s.active} onCheckedChange={(v) => update(dow, { active: v })} />
                  <span className={`text-sm font-medium ${s.active ? "text-foreground" : "text-muted-foreground"}`}>{label}</span>
                </div>
                {s.active ? (
                  <div className="flex flex-1 flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs uppercase tracking-wider text-muted-foreground">Start</span>
                      <Input
                        type="time"
                        value={s.start}
                        onChange={(e) => update(dow, { start: e.target.value })}
                        className="w-[120px]"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs uppercase tracking-wider text-muted-foreground">End</span>
                      <Input
                        type="time"
                        value={s.end}
                        onChange={(e) => update(dow, { end: e.target.value })}
                        className="w-[120px]"
                      />
                    </div>
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">Unavailable</span>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-6 rounded-2xl border bg-card p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-foreground">Repeating blocks</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Close the same hours every week, like a work schedule. Clients can still book before and after them.
          </p>

          {groupedBlocks.length > 0 && (
            <ul className="mt-4 space-y-2">
              {groupedBlocks.map((group) => (
                <li
                  key={group.key}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background/40 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-medium text-foreground">{group.days.map(dayLabel).join(", ")}</p>
                    <p className="text-xs text-muted-foreground">
                      {group.start} to {group.end} - {group.label}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => removeBlock(group)}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <Trash2 className="h-4 w-4" /> Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 rounded-xl border border-dashed p-4">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Days</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {DAYS.map(({ dow, label }) => {
                const on = blockDays.includes(dow);
                return (
                  <button
                    key={dow}
                    type="button"
                    onClick={() => toggleBlockDay(dow)}
                    aria-pressed={on}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                      on ? "bg-primary text-primary-foreground" : "border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {label.slice(0, 3)}
                  </button>
                );
              })}
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase tracking-wider text-muted-foreground">Start</span>
                <Input
                  type="time"
                  value={blockStart}
                  onChange={(e) => setBlockStart(e.target.value)}
                  className="w-[120px]"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase tracking-wider text-muted-foreground">End</span>
                <Input
                  type="time"
                  value={blockEnd}
                  onChange={(e) => setBlockEnd(e.target.value)}
                  className="w-[120px]"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase tracking-wider text-muted-foreground">Label</span>
                <Input
                  value={blockLabel}
                  onChange={(e) => setBlockLabel(e.target.value)}
                  placeholder="Work"
                  className="w-[140px]"
                />
              </div>
              <Button onClick={addBlock} disabled={savingBlock} className="bg-primary hover:bg-primary">
                {savingBlock ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Add block
              </Button>
            </div>
          </div>
        </div>

        <div className="mt-6 rounded-2xl border bg-card p-5 shadow-sm">
          <h2 className="text-sm font-semibold text-foreground">Special hours</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Open one specific date with its own hours, like a holiday. On that day these hours replace the
            week's availability, and your repeating blocks are paused.
          </p>

          {specialHours.length > 0 && (
            <ul className="mt-4 space-y-2">
              {specialHours.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background/40 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-medium text-foreground">{specialDateLabel(row.date)}</p>
                    <p className="text-xs text-muted-foreground">
                      {row.start_time.slice(0, 5)} to {row.end_time.slice(0, 5)} - {row.label}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => removeSpecialHours(row.id)}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <Trash2 className="h-4 w-4" /> Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 rounded-xl border border-dashed p-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase tracking-wider text-muted-foreground">Date</span>
                <Input
                  type="date"
                  value={specialDate}
                  onChange={(e) => setSpecialDate(e.target.value)}
                  className="w-[160px]"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase tracking-wider text-muted-foreground">Open</span>
                <Input
                  type="time"
                  value={specialStart}
                  onChange={(e) => setSpecialStart(e.target.value)}
                  className="w-[120px]"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase tracking-wider text-muted-foreground">Close</span>
                <Input
                  type="time"
                  value={specialEnd}
                  onChange={(e) => setSpecialEnd(e.target.value)}
                  className="w-[120px]"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs uppercase tracking-wider text-muted-foreground">Label</span>
                <Input
                  value={specialLabel}
                  onChange={(e) => setSpecialLabel(e.target.value)}
                  placeholder="Special hours"
                  className="w-[150px]"
                />
              </div>
              <Button onClick={addSpecialHours} disabled={savingSpecial} className="bg-primary hover:bg-primary">
                {savingSpecial ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Add special hours
              </Button>
            </div>
          </div>
        </div>

        <div className="mt-6 flex items-start gap-3 rounded-2xl border bg-foreground/5 p-4 text-sm text-foreground">
          <CalendarClock className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            These hours repeat every week, and so do the repeating blocks above. Need to block a specific date instead?
            Use the blocks on the calendar.
          </p>
        </div>
      </div>

      {/* Floating save bar (mobile + sticky reminder when dirty) */}
      {dirty && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/90 backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-6 py-3">
            <p className="text-xs text-muted-foreground">You have unsaved changes.</p>
            <div className="flex gap-2">
              <Button
                variant="ghost"
                onClick={() => setState(JSON.parse(JSON.stringify(initial)))}
                disabled={saving}
              >
                Discard
              </Button>
              <Button onClick={save} disabled={saving} className="bg-primary hover:bg-primary">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Save changes
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
