# The "Sync to Silica" shortcut

Apple has no Notes API, so an iOS Shortcut does the sync: it reads every note with **Find Notes**
and POSTs them all to `https://silicanotes.com/api/import/apple-notes` in one request. Silica
matches notes by their Apple creation time (to the second), so re-running it updates notes instead
of duplicating them. One-way: Apple Notes → Silica.

## Build it (this is the version that's in use)

In Silica: account menu → **Apple Notes…** → **Make a key**, and copy `Bearer sn_…`.

In the Shortcuts app, a new shortcut named exactly **Sync to Silica**:

1. **Find Notes**: no filters, Limit off.
2. **Repeat with Each** (item in Notes).
3. **Dictionary**, dragged *inside* the repeat, with five Text items:
   | key | value |
   | --- | --- |
   | `title` | Repeat Item → Name |
   | `body` | Repeat Item → Body |
   | `folder` | Repeat Item → Folder |
   | `created` | Repeat Item → Creation Date (tap it → Date Format **ISO 8601**, Include ISO 8601 Time on) |
   | `modified` | Repeat Item → Last Modified Date (same format) |
4. **Text**, after End Repeat, containing **Repeat Results** (type Dictionary, get Dictionary: the defaults).
5. **Get Contents of URL**
   - URL `https://silicanotes.com/api/import/apple-notes`. Shortcuts pre-fills this with the Text
     variable: tap it → **Clear Variable** first.
   - Method **POST**; header `Authorization` = `Bearer sn_…`; Request Body **File** = the Text.

Run it once and **Always Allow** access to Notes and silicanotes.com. If it says "Can't share
notes", turn on iPhone **Settings → Apps → Shortcuts → Advanced → Allow Sharing Large Amounts of
Data**.

Daily: Shortcuts → **Automation** → **+** → **Time of Day** → **Daily** → **Run Immediately** →
Sync to Silica. Silica's **Sync now** runs it via
`shortcuts://x-callback-url/run-shortcut?name=Sync%20to%20Silica&x-success=…` and returns.

The server accepts the Text as JSON objects one after another (what a list of dictionaries turns
into), a JSON array, or `{ "notes": [...] }`.

## One-tap setup for other people (not set up yet)

The shortcut above has the key typed into it, so it can't be shared as is. To publish one:
replace the header's key with a key read from a file the shortcut saves on its first run
(`If Shortcut Input has any value → Save File to Shortcuts/silica-key.txt`; `Get File` → use it
in the header), turn on Text input in the shortcut's details, share → **Copy iCloud Link**, and
put the link in `SHORTCUT_ICLOUD_URL` in `src/components/notes/apple-sync-dialog.tsx`. Silica's
**Connect & sync** button then passes each user's key as the shortcut's input.
