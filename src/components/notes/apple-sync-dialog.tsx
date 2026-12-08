"use client";

import { useEffect, useState } from "react";
import { Apple, Link2, Plus, RefreshCw } from "lucide-react";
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

  useEffect(() => {
    if (open) getSyncStatus().then(setStatus, () => toast.error("Couldn’t load sync status."));
  }, [open]);
  const handleOpenChange = (next: boolean) => {
    if (!next) setConnectUrl(null);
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

        <ol className="space-y-5">
          <Step n={1} title="Add the shortcut">
            {SHORTCUT_ICLOUD_URL ? (
              <Button variant="outline" size="sm" asChild>
                <a href={SHORTCUT_ICLOUD_URL} target="_blank" rel="noreferrer">
                  <Plus /> Add “{SHORTCUT_NAME}”
                </a>
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">
                The shared shortcut isn’t published yet. Build <B>{SHORTCUT_NAME}</B> from the recipe below.
              </p>
            )}
            {SHORTCUT_ICLOUD_URL && (
              <p className="text-xs text-muted-foreground">
                Opens the Shortcuts app: tap <B>Add Shortcut</B>.
              </p>
            )}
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

          <Step n={3} title="Keep it in sync daily (optional)">
            <p className="text-sm text-muted-foreground">
              Shortcuts → <B>Automation</B> → <B>+</B> → <B>Time of Day</B> → <B>Daily</B> →{" "}
              <B>Run Immediately</B> → <B>{SHORTCUT_NAME}</B>. Or tap <B>Sync now</B> whenever you like.
            </p>
          </Step>
        </ol>

        <details className="rounded-lg border px-3 py-2 text-sm text-muted-foreground [&[open]>summary]:mb-2">
          <summary className="cursor-pointer font-medium text-foreground">Build the shortcut yourself</summary>
          <ol className="list-decimal space-y-1.5 pl-5 text-xs leading-relaxed">
            <li>
              New shortcut named <B>{SHORTCUT_NAME}</B>. In its details (ⓘ), turn on receiving <B>Text</B> input.
            </li>
            <li>
              <B>If</B> Shortcut Input <B>has any value</B> → <B>Save File</B> (Shortcut Input) to{" "}
              <B>Shortcuts/silica-key.txt</B>, <B>Ask Where to Save</B> off, <B>Overwrite If File Exists</B> on.
              End If.
            </li>
            <li>
              <B>Get File</B> from the Shortcuts folder, path <B>silica-key.txt</B>.
            </li>
            <li>
              <B>Find All Notes</B> (no filters, no limit), then <B>Repeat with Each</B>.
            </li>
            <li>
              Inside: <B>Dictionary</B> with Text values <B>title</B> = Name, <B>body</B> = Body,{" "}
              <B>folder</B> = Folder, <B>created</B> = Creation Date, <B>modified</B> = Last Modified Date (tap
              each date → Date Format <B>ISO 8601</B>, include time). End Repeat.
            </li>
            <li>
              <B>Text</B> containing Repeat Results.
            </li>
            <li>
              <B>Get Contents of URL</B>: <B>https://silicanotes.com/api/import/apple-notes</B>, Method POST,
              Header <B>Authorization</B> = “Bearer ” followed by the File from step 3, Request Body <B>File</B>{" "}
              = the Text.
            </li>
          </ol>
        </details>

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
