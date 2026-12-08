# The "Sync to Silica" shortcut

Apple has no Notes API, so an iOS Shortcut does the sync: it reads every note with **Find Notes**
and POSTs them to `https://silicanotes.com/api/import/apple-notes` in one request. Silica matches
notes by their Apple creation time, so re-running it updates notes instead of duplicating them.

Users never handle the sync key: Silica's **Connect & sync** button runs the shortcut with the key as
its input (`shortcuts://x-callback-url/run-shortcut?name=Sync%20to%20Silica&input=text&text=<key>`),
and the shortcut saves it to `iCloud Drive/Shortcuts/silica-key.txt` for later runs.

## Build it (once, on an iPhone or Mac)

Name it exactly **Sync to Silica**.

1. Shortcut details (ⓘ) → turn on **Show in Share Sheet** only if you like; make sure it **receives
   Text** input (and "If there's no input: Continue").
2. **If** `Shortcut Input` **has any value**
   - **Save File**: `Shortcut Input` → destination `Shortcuts`, subpath `silica-key.txt`,
     **Ask Where to Save** off, **Overwrite If File Exists** on.
   - **End If**
3. **Get File** from folder `Shortcuts`, path `silica-key.txt` (Error If Not Found on).
4. **Find All Notes**: no filters, Limit off.
5. **Repeat with Each** item in Notes
   - **Dictionary** with Text values:
     | key | value |
     | --- | --- |
     | `title` | Repeat Item → Name |
     | `body` | Repeat Item → Body |
     | `folder` | Repeat Item → Folder |
     | `created` | Repeat Item → Creation Date (tap it → Date Format **ISO 8601**, Include Time on) |
     | `modified` | Repeat Item → Last Modified Date (same format) |
   - **End Repeat**
6. **Text**: `Repeat Results`
7. **Get Contents of URL**
   - URL `https://silicanotes.com/api/import/apple-notes`, Method **POST**
   - Header `Authorization` = `Bearer ` followed by the **File** from step 3
   - Request Body **File** = the **Text** from step 6
8. (Optional) **Show Notification** "Synced to Silica".

The server accepts the Text as JSON objects one after another (that's how a list of dictionaries
turns into text), a JSON array, or `{ "notes": [...] }`.

## Publish it

Share → **Copy iCloud Link**, then put the link in `SHORTCUT_ICLOUD_URL` in
`src/components/notes/apple-sync-dialog.tsx` and deploy. The sync key is never part of the shared
shortcut; each user's Silica hands over their own on Connect.
