"use client";

import { useLayoutEffect, useRef } from "react";
import { ChevronDown, Map as MapIcon, Plus, Magnet, X } from "lucide-react";
import type { EmbedderStatus } from "@/lib/semantic/embedder";
import { embedder } from "@/lib/semantic/embedder";
import type { LoadStage } from "@/lib/semantic/protocol";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DAY_OPTIONS, folderLabel, type Scope } from "./scope";

export function AxisInput({
  value,
  onChange,
  label,
  placeholder,
  autoFocus,
  maxRows = 6,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
  placeholder: string;
  autoFocus?: boolean;
  maxRows?: number;
  className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    const line = parseFloat(getComputedStyle(el).lineHeight) || 20;
    el.style.height = `${Math.min(el.scrollHeight, line * maxRows + 4)}px`;
  }, [value, maxRows]);

  return (
    <div className={cn("flex items-start gap-2 px-2.5 py-2", className)}>
      {label ? (
        <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded bg-primary/15 text-[11px] font-bold text-primary">
          {label}
        </span>
      ) : (
        <Magnet className="mt-0.5 size-4 shrink-0 text-primary" />
      )}
      <textarea
        ref={ref}
        rows={2}
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label ? `${label} axis` : "Sort by meaning"}
        className="min-w-0 flex-1 resize-none bg-transparent text-sm leading-5 outline-none placeholder:text-muted-foreground"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear"
          className="mt-0.5 rounded-full p-0.5 text-muted-foreground hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

const STAGE_TEXT: Record<LoadStage, string> = {
  start: "Starting on-device model…",
  gpu: "Checking for WebGPU…",
  download: "Fetching model files…",
  session: "Setting up the model on your GPU…",
  warmup: "Warming up the model…",
};

const mb = (b: number) => `${Math.round(b / 1e6)} MB`;

export type SemanticProblem = { text: string; retry: () => void } | null;

export function SemanticStatus({
  status,
  indexing,
  pending,
  problem = null,
  className,
}: {
  status: EmbedderStatus;
  indexing: number;
  pending: boolean;
  /** Something failed after the model loaded (sorting, or reading notes). */
  problem?: SemanticProblem;
  className?: string;
}) {
  let text: React.ReactNode;
  let progress: number | null = null;
  if (status.state === "ready" && problem) {
    text = (
      <>
        {problem.text}{" "}
        <button className="font-medium text-primary hover:underline" onClick={problem.retry}>
          Retry
        </button>
      </>
    );
  } else if (status.state === "loading") {
    if (status.stage === "download" && status.total > 0 && (status.progress ?? 0) < 100) {
      progress = status.progress ?? 0;
      text = `Downloading on-device model · ${Math.round(progress)}% of ${mb(status.total)}`;
    } else text = STAGE_TEXT[status.stage];
  } else if (status.state === "crashed") {
    text = (
      <>
        The page ran out of memory setting up the model last time.{" "}
        <button className="font-medium text-primary hover:underline" onClick={() => embedder.load(true).catch(() => {})}>
          Try again
        </button>
      </>
    );
  } else if (status.state === "unsupported") {
    text = "Semantic sort needs WebGPU. Try a recent Chrome, Edge or Safari.";
  } else if (status.state === "error") {
    text = (
      <>
        Couldn’t load the model ({status.message.slice(0, 160)}).{" "}
        <button className="font-medium text-primary hover:underline" onClick={() => embedder.load().catch(() => {})}>
          Retry
        </button>
      </>
    );
  } else if (status.state === "ready") {
    text =
      indexing > 0
        ? `Reading your notes… ${indexing} left`
        : pending
          ? "Thinking…"
          : "Sorted by meaning · runs on your device";
  } else return null;

  return (
    <div className={cn("space-y-1.5 text-[11px] text-muted-foreground", className)} aria-live="polite">
      <div className="flex items-center gap-1.5">
        {(status.state === "loading" || indexing > 0 || pending) && (
          <span className="size-1.5 animate-pulse rounded-full bg-primary" />
        )}
        <span
          className={
            status.state === "error" || status.state === "crashed" || (status.state === "ready" && problem)
              ? "break-words"
              : "truncate"
          }
        >
          {text}
        </span>
      </div>
      {progress !== null && (
        <div className="h-1 overflow-hidden rounded-full bg-primary/15">
          <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${progress}%` }} />
        </div>
      )}
    </div>
  );
}

/** Narrow semantic sort (and the map, and which notes get read) to recent notes or some folders. */
export function ScopeControls({
  scope,
  setScope,
  folders,
  inScope,
}: {
  scope: Scope;
  setScope: (s: Scope) => void;
  folders: { folder: string; count: number }[];
  inScope: number;
}) {
  const all = folders.map((f) => f.folder);
  const chosen = scope.folders ?? all;
  const toggle = (folder: string, on: boolean) => {
    const next = on ? [...new Set([...chosen, folder])] : chosen.filter((f) => f !== folder);
    setScope({ ...scope, folders: next.length === all.length ? null : next });
  };
  const folderText =
    scope.folders === null
      ? "All folders"
      : scope.folders.length === 1
        ? folderLabel(scope.folders[0])
        : `${scope.folders.length} folders`;

  return (
    <div className="flex flex-wrap items-center gap-1.5 px-1 text-xs text-muted-foreground">
      <select
        aria-label="Time range"
        value={scope.days ?? ""}
        onChange={(e) => setScope({ ...scope, days: e.target.value ? Number(e.target.value) : null })}
        className="h-6 rounded-md border bg-background px-1.5 text-xs text-foreground"
      >
        {DAY_OPTIONS.map((o) => (
          <option key={o.label} value={o.days ?? ""}>
            {o.label}
          </option>
        ))}
      </select>
      {folders.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="xs" variant="outline" className="h-6 max-w-40 font-normal">
              <span className="truncate">{folderText}</span>
              <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-72 w-60 overflow-y-auto">
            <DropdownMenuCheckboxItem
              checked={scope.folders === null}
              onSelect={(e) => e.preventDefault()}
              onCheckedChange={(on) => setScope({ ...scope, folders: on ? null : [] })}
            >
              All folders
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            {folders.map(({ folder, count }) => (
              <DropdownMenuCheckboxItem
                key={folder}
                checked={chosen.includes(folder)}
                onSelect={(e) => e.preventDefault()}
                onCheckedChange={(on) => toggle(folder, on === true)}
              >
                <span className="truncate">{folderLabel(folder)}</span>
                <span className="ml-auto pl-2 text-xs text-muted-foreground">{count}</span>
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <span>
        {inScope} note{inScope === 1 ? "" : "s"}
      </span>
    </div>
  );
}

export function SemanticPanel({
  xText,
  setXText,
  yText,
  setYText,
  showY,
  setShowY,
  status,
  indexing,
  pending,
  loadError,
  onRetryLoad,
  problem,
  scope,
  setScope,
  folders,
  inScope,
  onOpenMap,
}: {
  xText: string;
  setXText: (v: string) => void;
  yText: string;
  setYText: (v: string) => void;
  showY: boolean;
  setShowY: (v: boolean) => void;
  status: EmbedderStatus;
  indexing: number;
  pending: boolean;
  loadError: boolean;
  onRetryLoad: () => void;
  problem: SemanticProblem;
  scope: Scope;
  setScope: (s: Scope) => void;
  folders: { folder: string; count: number }[];
  inScope: number;
  onOpenMap: () => void;
}) {
  const twoAxes = showY;
  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-lg bg-muted ring-primary/40 transition-shadow focus-within:ring-2">
        <AxisInput
          value={xText}
          onChange={setXText}
          label={twoAxes ? "X" : undefined}
          placeholder="Sort by meaning: a word, a sentence, a paragraph…"
        />
        {twoAxes && (
          <AxisInput
            value={yText}
            onChange={setYText}
            label="Y"
            autoFocus
            placeholder="Second axis…"
            className="border-t border-background/70"
          />
        )}
      </div>
      {xText.trim() && <ScopeControls scope={scope} setScope={setScope} folders={folders} inScope={inScope} />}
      {loadError ? (
        <p className="px-1 text-[11px] text-muted-foreground">
          Couldn’t load your notes’ saved meanings.{" "}
          <button className="font-medium text-primary hover:underline" onClick={onRetryLoad}>
            Retry
          </button>
        </p>
      ) : (
        (xText.trim() || ["loading", "error", "unsupported", "crashed"].includes(status.state)) && (
          <SemanticStatus status={status} indexing={indexing} pending={pending} problem={problem} className="px-1" />
        )
      )}
      {xText.trim() && (
        <div className="flex items-center gap-1">
          {twoAxes ? (
            <>
              <Button size="xs" onClick={onOpenMap} disabled={!yText.trim()}>
                <MapIcon />
                Open map
              </Button>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  setShowY(false);
                  setYText("");
                }}
              >
                Remove axis
              </Button>
            </>
          ) : (
            <Button size="xs" variant="ghost" className="text-primary hover:text-primary" onClick={() => setShowY(true)}>
              <Plus />
              Add a second axis for a map
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
