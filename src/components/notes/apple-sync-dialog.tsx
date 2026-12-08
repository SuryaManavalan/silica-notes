"use client";

import { useEffect, useState } from "react";
import { Apple, Check, Copy, KeyRound, Link2, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { createSyncToken, getSyncStatus, revokeSyncToken, type SyncStatus } from "@/app/actions/sync";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { listDate } from "./format";

export const SHORTCUT_NAME = "Sync to Silica";
/** iCloud link of the published "Sync to Silica" shortcut (see docs/apple-notes-shortcut.md). */
export const SHORTCUT_ICLOUD_URL = "";

/**
 * Runs the shortcut, then comes back to Silica (`/?synced=1`). With a key, the shortcut stores
 * it first: that's how Connect hands the key over without the user copying anything.
 */
export function shortcutRunUrl(key?: string) {
  const back = `${window.location.origin}/?synced=1`;
  const input = key ? `&input=text&text=${encodeURIComponent(key)}` : "";
  return `shortcuts://x-callback-url/run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}${input}&x-success=${encodeURIComponent(back)}`;
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
        {n}
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="text-sm font-medium">{title}</div>
        {children}
      </div>
    </li>
  );
}

function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-md border bg-muted/50 py-1 pr-1 pl-3">
      <code className="min-w-0 flex-1 truncate font-mono text-xs select-all">{value}</code>
      <Button
        size="icon"
        variant="ghost"
        className="size-7 shrink-0"
        aria-label="Copy"
        onClick={async () => {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </Button>
    </div>
  );
}

function DailyStep({ n }: { n: number }) {
  return (
    <Step n={n} title="Keep it in sync daily (optional)">
      <p className="text-sm text-muted-foreground">
        Shortcuts → <B>Automation</B> → <B>+</B> → <B>Time of Day</B> → <B>Daily</B> → <B>Run Immediately</B> →{" "}
        <B>{SHORTCUT_NAME}</B>. Or tap <B>Sync now</B> whenever you like.
      </p>
    </Step>
  );
}

const B = ({ children }: { children: React.ReactNode }) => (
  <span className="font-medium text-foreground">{children}</span>
);

export function AppleSyncDialog({
  open,
  onOpenChange,
  onConnectedChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConnectedChange: (connected: boolean) => void;
}) {
  const [status, setStatus] = useState<SyncStatus | null>(null);
  /** Set after Connect, in case the browser didn't follow the redirect into Shortcuts. */
  const [connectUrl, setConnectUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Key for a self-built shortcut, shown once. */
  const [manualKey, setManualKey] = useState<string | null>(null);

  useEffect(() => {
    if (open) getSyncStatus().then(setStatus, () => toast.error("Couldn’t load sync status."));
  }, [open]);
  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setConnectUrl(null);
      setManualKey(null);
    }
    onOpenChange(next);
  };

  /** A fresh key goes straight to the shortcut, which saves it and syncs every note. */
  const connect = async () => {
    setBusy(true);
    try {
      const key = await createSyncToken();
      onConnectedChange(true);
      setStatus(await getSyncStatus());
      const url = shortcutRunUrl(key);
      setConnectUrl(url);
      window.location.href = url;
    } catch {
      toast.error("Couldn’t connect. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const makeManualKey = async () => {
    setBusy(true);
    try {
      setManualKey(await createSyncToken());
      onConnectedChange(true);
      setStatus(await getSyncStatus());
    } catch {
      toast.error("Couldn’t make a key. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      await revokeSyncToken();
      setStatus(await getSyncStatus());
      onConnectedChange(false);
      toast.success("Apple Notes disconnected. Imported notes were kept.");
    } finally {
      setBusy(false);
    }
  };

  const connected = status?.connected;
  const endpoint = typeof window === "undefined" ? "" : `${window.location.origin}/api/import/apple-notes`;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-x-hidden overflow-y-auto sm:max-w-md [&>*]:min-w-0">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Apple className="size-5" /> Apple Notes sync
          </DialogTitle>
          <DialogDescription>
            Copies all your Apple Notes into Silica from your iPhone, and keeps them up to date. It’s
            one-way: edits in Apple Notes replace the Silica copy.
          </DialogDescription>
        </DialogHeader>

        {status && connected && (
          <div className="flex items-center gap-3 rounded-lg border p-3 text-sm">
            <div className="min-w-0 flex-1">
              <div className="font-medium">Connected</div>
              <div className="text-xs text-muted-foreground">
                {status.appleNotes} note{status.appleNotes === 1 ? "" : "s"} from Apple Notes
                {status.lastUsedAt ? ` · last sync ${listDate(status.lastUsedAt)}` : " · not synced yet"}
              </div>
            </div>
            <Button size="sm" asChild>
              <a href={shortcutRunUrl()}>
                <RefreshCw /> Sync now
              </a>
            </Button>
          </div>
        )}

        {SHORTCUT_ICLOUD_URL ? (
          <ol className="space-y-5">
            <Step n={1} title="Add the shortcut">
              <Button variant="outline" size="sm" asChild>
                <a href={SHORTCUT_ICLOUD_URL} target="_blank" rel="noreferrer">
                  <Plus /> Add “{SHORTCUT_NAME}”
                </a>
              </Button>
              <p className="text-xs text-muted-foreground">
                Opens the Shortcuts app: tap <B>Add Shortcut</B>.
              </p>
            </Step>
            <Step n={2} title={connected ? "Reconnect (if the shortcut was reinstalled)" : "Connect and sync everything"}>
              <Button size="sm" variant={connected ? "outline" : "default"} onClick={connect} disabled={busy}>
                <Link2 /> {connected ? "Reconnect" : "Connect & sync"}
              </Button>
              {connectUrl && (
                <p className="text-xs text-muted-foreground">
                  Nothing happened?{" "}
                  <a className="font-medium text-primary underline" href={connectUrl}>
                    Open Shortcuts
                  </a>
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                Hands Silica’s key to the shortcut and copies over every note. Allow access to Notes and
                silicanotes.com when asked (<B>Always Allow</B>).
              </p>
            </Step>
            <DailyStep n={3} />
          </ol>
        ) : (
          <ol className="space-y-5">
            <Step n={1} title="Get your sync key">
              {manualKey ? (
                <>
                  <CopyField value={`Bearer ${manualKey}`} />
                  <p className="text-xs text-muted-foreground">
                    Paste this into the shortcut’s <B>Authorization</B> header. It’s shown once; making a new
                    key stops the old one.
                  </p>
                </>
              ) : (
                <Button size="sm" variant={connected ? "outline" : "default"} onClick={makeManualKey} disabled={busy}>
                  <KeyRound /> {connected ? "Make a new key" : "Make a key"}
                </Button>
              )}
            </Step>
            <Step n={2} title={`Build “${SHORTCUT_NAME}” in the Shortcuts app`}>
              <p className="text-sm text-muted-foreground">
                Five actions: <B>Find Notes</B> → <B>Repeat with Each</B> → <B>Dictionary</B> → <B>Text</B> →{" "}
                <B>Get Contents of URL</B> (POST to this address, header <B>Authorization</B> = your key, Request
                Body <B>File</B> = the Text).
              </p>
              <CopyField value={endpoint} />
              <p className="text-xs text-muted-foreground">
                “Can’t share notes”? Turn on iPhone Settings → Apps → Shortcuts → Advanced →{" "}
                <B>Allow Sharing Large Amounts of Data</B>.
              </p>
            </Step>
            <DailyStep n={3} />
          </ol>
        )}

        {connected && (
          <Button
            variant="ghost"
            size="sm"
            className="justify-self-start text-muted-foreground"
            onClick={disconnect}
            disabled={busy}
          >
            Disconnect
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
