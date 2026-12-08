"use client";

import { useEffect, useState } from "react";
import { Apple, Check, ClipboardCopy, Copy, Link2, Plus, RefreshCw } from "lucide-react";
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
/** iCloud link of a published "Sync to Silica" shortcut (see docs/apple-notes-shortcut.md). */
export const SHORTCUT_ICLOUD_URL = "";

/**
 * Runs the shortcut, then comes back to Silica (`/?synced=1`). With a key, the shortcut stores
 * it first: that's how Connect hands the key to a published shortcut.
 */
export function shortcutRunUrl(key?: string) {
  // Also rendered on the server (no window there); the link only matters in the browser.
  const origin = typeof window === "undefined" ? "https://silicanotes.com" : window.location.origin;
  const back = `${origin}/?synced=1`;
  const input = key ? `&input=text&text=${encodeURIComponent(key)}` : "";
  return `shortcuts://x-callback-url/run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}${input}&x-success=${encodeURIComponent(back)}`;
}

/** A description for the Shortcuts app's AI, with everything it needs to build the shortcut. */
function setupPrompt(endpoint: string, key: string) {
  return `Create a shortcut named "${SHORTCUT_NAME}" that sends all of my Apple Notes to my notes app. Build exactly these actions, in this order, and nothing else:

1. "Find Notes": find ALL notes. No filters, no sorting, and turn the limit off.
2. "Repeat with Each": repeat with each item in the notes from step 1.
3. Inside the repeat: a "Dictionary" action with exactly five Text items:
   - key "title": the Repeat Item's Name
   - key "body": the Repeat Item's Body
   - key "folder": the Repeat Item's Folder
   - key "created": the Repeat Item's Creation Date, formatted as ISO 8601 with the time included
   - key "modified": the Repeat Item's Last Modified Date, formatted as ISO 8601 with the time included
4. End the repeat.
5. After the repeat (not inside it): a "Text" action whose only content is the Repeat Results variable.
6. "Get Contents of URL":
   - URL: ${endpoint} (typed exactly like this, not a variable)
   - Method: POST
   - Headers: one header with key "Authorization" and value "Bearer ${key}"
   - Request Body: File, set to the Text from step 5

Do not add notifications, questions, filters, limits or any other actions.`;
}

/** Copies text produced by an async step, keeping Safari's "user gesture" alive across the await. */
async function copyAsync(make: () => Promise<string>): Promise<string> {
  const pending = make();
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ "text/plain": pending.then((t) => new Blob([t], { type: "text/plain" })) }),
      ]);
      return pending;
    } catch {
      /* fall through */
    }
  }
  const text = await pending;
  await navigator.clipboard.writeText(text);
  return text;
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
const Code = ({ children }: { children: React.ReactNode }) => (
  <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] break-all text-foreground">{children}</code>
);

const ALLOW_TIP = (
  <>
    “Can’t share notes”? Turn on iPhone <B>Settings → Apps → Shortcuts → Advanced → Allow Sharing Large
    Amounts of Data</B>, then run it again.
  </>
);

function DailyStep({ n }: { n: number }) {
  return (
    <Step n={n} title="Keep it in sync daily (optional)">
      <p className="text-sm text-muted-foreground">
        Shortcuts → <B>Automation</B> → <B>+</B> → <B>Time of Day</B> → <B>Daily</B> → <B>Run Immediately</B> →{" "}
        <B>{SHORTCUT_NAME}</B>. Or use <B>Sync now</B> whenever you like.
      </p>
    </Step>
  );
}

/** The full by-hand walkthrough, for when the AI gets it wrong. */
function ManualGuide({ endpoint, auth }: { endpoint: string; auth: string | null }) {
  return (
    <details className="group rounded-lg border px-3 py-2 text-sm text-muted-foreground">
      <summary className="cursor-pointer font-medium text-foreground">Set it up by hand instead</summary>
      <ol className="mt-3 space-y-3 text-xs leading-relaxed [&>li]:space-y-1">
        <li>
          <div className="text-foreground">
            <B>0.</B> In the Shortcuts app tap <B>+</B> and name the shortcut <B>{SHORTCUT_NAME}</B>. Add each
            action below by tapping <B>Search</B> at the bottom and tapping the result.
          </div>
        </li>
        <li>
          <div>
            <B>1. Find Notes.</B> No filters, and <B>Limit</B> off.
          </div>
        </li>
        <li>
          <div>
            <B>2. Repeat with Each.</B> It should say “Repeat with each item in <B>Notes</B>”, with an{" "}
            <B>End Repeat</B> under it.
          </div>
        </li>
        <li>
          <div>
            <B>3. Dictionary, inside the repeat.</B> It lands below End Repeat: long-press its title and drag it
            up between “Repeat with each” and “End Repeat”. Tap <B>Add New Item → Text</B> five times:
          </div>
          <ul className="space-y-0.5 pl-3">
            <li>
              <Code>title</Code>: tap the value, tap <B>Repeat Item</B> above the keyboard, then tap the blue chip →{" "}
              <B>Name</B>
            </li>
            <li>
              <Code>body</Code>: Repeat Item → <B>Body</B>
            </li>
            <li>
              <Code>folder</Code>: Repeat Item → <B>Folder</B>
            </li>
            <li>
              <Code>created</Code>: Repeat Item → <B>Creation Date</B>; tap the chip again → Date Format{" "}
              <B>ISO 8601</B>, <B>Include ISO 8601 Time</B> on
            </li>
            <li>
              <Code>modified</Code>: same, with <B>Last Modified Date</B>
            </li>
          </ul>
          <div>
            No “Repeat Item” above the keyboard? Tap <B>Select Variable</B> and pick it.
          </div>
        </li>
        <li>
          <div>
            <B>4. Text, after End Repeat.</B> Tap inside it and tap <B>Repeat Results</B>. Leave its settings as they
            are (Type Dictionary, Get Dictionary).
          </div>
        </li>
        <li>
          <div>
            <B>5. Get Contents of URL.</B> Shortcuts fills the URL with the Text: tap that chip →{" "}
            <B>Clear Variable</B>, then type:
          </div>
          <CopyField value={endpoint} />
          <div>
            Tap the <B>⌄</B> to show more. <B>Method</B> POST. <B>Headers → Add new header</B>: key{" "}
            <Code>Authorization</Code>, value:
          </div>
          {auth ? <CopyField value={auth} /> : <div>your key from step 1 (“Bearer sn_…”)</div>}
          <div>
            <B>Request Body</B>: change JSON to <B>File</B>, then tap the File row and choose the <B>Text</B>{" "}
            variable.
          </div>
        </li>
        <li>
          <div>
            <B>6. Run it (▶)</B> and choose <B>Always Allow</B> for Notes and silicanotes.com. It ends with
            something like <Code>{`{"ok":true,"created":…}`}</Code>. {ALLOW_TIP}
          </div>
        </li>
      </ol>
    </details>
  );
}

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
  /** The key made for this setup, shown (and put in the prompt) while the dialog stays open. */
  const [key, setKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) getSyncStatus().then(setStatus, () => toast.error("Couldn’t load sync status."));
  }, [open]);
  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setConnectUrl(null);
      setKey(null);
      setCopied(false);
    }
    onOpenChange(next);
  };

  const endpoint = typeof window === "undefined" ? "" : `${window.location.origin}/api/import/apple-notes`;

  const newKey = async () => {
    const k = await createSyncToken();
    setKey(k);
    onConnectedChange(true);
    getSyncStatus().then(setStatus, () => {});
    return k;
  };

  /** Makes a key (once per dialog session) and copies the AI prompt with it filled in. */
  const copyPrompt = async () => {
    setBusy(true);
    try {
      await copyAsync(async () => setupPrompt(endpoint, key ?? (await newKey())));
      setCopied(true);
      toast.success("Prompt copied. Paste it into the Shortcuts app.");
    } catch {
      toast.error("Couldn’t copy. Use “Show prompt” and copy it from there.");
    } finally {
      setBusy(false);
    }
  };

  /** Published shortcut: a fresh key goes straight to the shortcut, which saves it and syncs. */
  const connect = async () => {
    setBusy(true);
    try {
      const url = shortcutRunUrl(await newKey());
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
      setKey(null);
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
              <p className="text-xs text-muted-foreground">{ALLOW_TIP}</p>
            </Step>
            <DailyStep n={3} />
          </ol>
        ) : (
          <>
            <ol className="space-y-5">
              <Step n={1} title="Copy the setup prompt">
                <Button size="sm" onClick={copyPrompt} disabled={busy}>
                  {copied ? <Check /> : <ClipboardCopy />} {copied ? "Copied" : "Copy prompt for Shortcuts"}
                </Button>
                <p className="text-xs text-muted-foreground">
                  It includes your private sync key, so don’t share it.
                  {connected && !key && " Copying makes a new key, so an existing Sync to Silica shortcut stops working until you rebuild it."}
                </p>
                {key && (
                  <details className="text-xs text-muted-foreground">
                    <summary className="cursor-pointer">Show prompt</summary>
                    <textarea
                      readOnly
                      value={setupPrompt(endpoint, key)}
                      onFocus={(e) => e.currentTarget.select()}
                      className="mt-2 h-40 w-full resize-none rounded-md border bg-muted/50 p-2 font-mono text-[11px] leading-snug"
                    />
                  </details>
                )}
              </Step>
              <Step n={2} title="Let Shortcuts build it">
                <p className="text-sm text-muted-foreground">
                  Open the <B>Shortcuts</B> app, tap <B>+</B>, and paste the prompt where it asks you to describe
                  your shortcut. Check that it has the actions from the prompt, then tap <B>▶</B> and choose{" "}
                  <B>Always Allow</B> for Notes and silicanotes.com.
                </p>
                <p className="text-xs text-muted-foreground">{ALLOW_TIP}</p>
              </Step>
              <DailyStep n={3} />
            </ol>
            <ManualGuide endpoint={endpoint} auth={key ? `Bearer ${key}` : null} />
          </>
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
