import { useMemo, useState } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export const NO_TIMEZONE = "none";

const TIMEZONES: string[] = (() => {
  try {
    const supported = (
      Intl as unknown as { supportedValuesOf?: (k: string) => string[] }
    ).supportedValuesOf?.("timeZone");
    if (supported?.length) return supported;
  } catch {
    // fall through to the curated list below
  }
  return [
    "Asia/Kolkata",
    "America/Chicago",
    "America/New_York",
    "America/Los_Angeles",
    "Europe/London",
    "Europe/Berlin",
    "Asia/Dubai",
    "Asia/Singapore",
    "Australia/Sydney",
    "UTC",
  ];
})();

function tzCity(tz: string) {
  const last = tz.split("/").pop() ?? tz;
  return last.replace(/_/g, " ");
}

function tzOffset(tz: string) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      timeZoneName: "longOffset",
    }).formatToParts(new Date());
    const raw = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT";
    // "GMT+01:00" -> "UTC +1:00"
    const m = raw.match(/^GMT([+-])(\d{2}):(\d{2})$/);
    if (m) return `UTC ${m[1]}${parseInt(m[2]!, 10)}:${m[3]}`;
    if (raw === "GMT") return "UTC +0:00";
    return raw.replace("GMT", "UTC ");
  } catch {
    return "";
  }
}

function tzAbbrev(tz: string) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      timeZoneName: "short",
    }).formatToParts(new Date());
    return parts.find((p) => p.type === "timeZoneName")?.value ?? "";
  } catch {
    return "";
  }
}

export interface TimezoneOption {
  value: string;
  label: string;
  keywords: string;
}

export function buildTimezoneOptions(): TimezoneOption[] {
  return TIMEZONES.map((tz) => {
    const city = tzCity(tz);
    const offset = tzOffset(tz);
    const abbrev = tzAbbrev(tz);
    const label = abbrev ? `${city} (${offset}) / ${abbrev}` : `${city} (${offset})`;
    return { value: tz, label, keywords: `${tz} ${city} ${offset} ${abbrev}` };
  });
}

export function timezoneLabel(tz: string | null | undefined) {
  if (!tz) return "No client timezone";
  const city = tzCity(tz);
  const offset = tzOffset(tz);
  const abbrev = tzAbbrev(tz);
  return abbrev ? `${city} (${offset}) / ${abbrev}` : `${city} (${offset})`;
}

interface TimezoneSelectProps {
  value: string | null;
  onChange: (value: string | null) => void;
  className?: string;
  ariaLabel?: string;
}

export function TimezoneSelect({ value, onChange, className, ariaLabel }: TimezoneSelectProps) {
  const [open, setOpen] = useState(false);
  const options = useMemo(buildTimezoneOptions, []);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel ?? "Client timezone"}
          className={cn("h-8 min-w-0 w-full sm:w-[240px] justify-between text-xs font-normal", className)}
        >
          <span className="truncate">{timezoneLabel(value)}</span>
          <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[280px] p-0" align="start">
        <Command>
          <CommandInput placeholder="Search timezone, city or abbreviation…" />
          <CommandList>
            <CommandEmpty>No timezone found.</CommandEmpty>
            <CommandGroup>
              <CommandItem
                value={NO_TIMEZONE}
                keywords={["none", "no client timezone"]}
                onSelect={() => {
                  onChange(null);
                  setOpen(false);
                }}
              >
                <Check className={cn("mr-2 h-4 w-4", !value ? "opacity-100" : "opacity-0")} />
                No client timezone
              </CommandItem>
              {options.map((opt) => (
                <CommandItem
                  key={opt.value}
                  value={opt.value}
                  keywords={[opt.keywords]}
                  onSelect={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={cn("mr-2 h-4 w-4", value === opt.value ? "opacity-100" : "opacity-0")}
                  />
                  {opt.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
