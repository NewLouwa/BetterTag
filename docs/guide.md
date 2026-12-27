# Better Filter 0.14.0 user guide

[Quick start](../README.md) · [Français](../fr/guide.md)

[Navigation](#navigation) · [Tag management](#tag-management) · [Collection library](#collection-library) · [Device sync and tabs](#device-sync-and-tabs) · [Use](#use) · [Scope](#scope) · [Smart collections](#smart-collections) · [Tag logic](#tag-logic) · [Tag weights](#tag-weights) · [Tests](#tests)

## Navigation

Better Filter replaces the Tags menu entry. Open **Management** for the dashboard, **Collections** for saved smart filters, **Manage tags** for native Stash tools and **Rank by tags** for ranking. Native `/tags` links and **G T** stay available. Refresh open tabs after updating.

## Tag management

- Click a tag below the player or on a Scenes card to open the native Scenes list for that exact tag. The first five are visible. Expand the remaining tags with **+N**. A regular click starts a new view and clears the previous Better Filter filter state for this tab. The tags displayed in the native details panel remain available.
- Overview reads indexed tags in batches. Counts include scenes, markers, images, galleries, performers, studios and groups. Browse favorites, recent tags, common tags and scene coverage. Use **Refresh** after external edits. Cleanup includes missing metadata, rare and unused tags, conflicts, unusual names and hierarchy checks. No cleanup runs automatically.
- Select tags to change favorites, name, description, aliases or parents. Use `{name}` for batch renaming or alias templates. Export the selection or current results in CSV or JSON. The files can contain private metadata.
- Duplicates uses case, accents, punctuation, simple English plurals, aliases and a small set of variants and translations. Scores are heuristic. Review direct scene overlap, aliases and hierarchy before merging. Ignore suggestions temporarily or hide them in this browser. You can also compare two arbitrary tags or merge a selection into an explicit destination. Native merge turns source names into aliases.
- In Hierarchy, drop a tag onto a parent to add a link, or use the selection controls to add or remove parents. Existing parents remain. A multi-parent tag is displayed once with all parent names. Σ counts scenes including descendants on demand. The scene link lists direct matches.
- Statistics reads direct matches on demand. It counts unique indexed files for size, duration and resolution. Charts cover associated tags and new scenes by month. Watch percentage uses the shared Stash play count.
- From Scenes, select cards, open **Edit tags** and preview an addition, removal or replacement. To add or remove several tags at once, choose one under **+ Another tag** and press **+** for the next. Other tags stay in place. Operations write one item at a time with a pause every ten items. Stop prevents later changes. Earlier changes remain.

### Before editing

All edits need a preview and confirmation. Stash has no atomic comparison across an entire batch. Avoid concurrent editors. A detected change stops the batch. **History** stores the last 20 operations locally in this browser, including private metadata. Restore reviews successful tag edits and scene associations and checks their current values and update timestamps. Reload after network errors and check Stash before retrying. Browser storage limits apply.

**Merges and deletions are permanent. Back up Stash first.** A JSON snapshot is downloaded before the first write. It cannot restore original IDs, images or every relationship. Merge keeps destination image and custom fields. Source tags with parents or children are blocked. Only unlinked tags without hierarchy can be deleted here. The others in the selection are skipped and named in the preview. Local Better Filter collection and shortcut references are checked, but other browsers, external tools and native saved searches cannot all be checked. Review those separately. No background process edits tags or media.

## Collection library

Open **Better Filter → Collections** from the category menu or **Manage collections** in Scenes. Star a collection, filter by folder, drag to reorder or use arrows. The arrows move a card among those shown. **Edit** changes the name, folder, description and cover. The cover is the ID of a scene from the last result, any other scene is refused. Random opens one scene from that result. **Delete** removes the collection after confirmation, never its scenes. Chips remove individual active filters.

The grid caches the last open view (including temporary changes), matching IDs across all pages, the sum of known scene sizes and a timestamp in this browser. The first result sets the baseline. Mark new matches seen to replace it. This does not change play history. Closed collections do not run background queries. Browser storage limits apply.

Export JSON transfers rules and presentation metadata between browsers using the same Stash database. It can contain private searches. Only import trusted files. A file with a malformed collection is refused as a whole. Import adds copies and renames conflicts. Restore undoes the last library edit. Device sync is optional.

## Device sync and tabs

1. Open **Better Filter → Collections** from Stash's navigation using HTTPS or localhost. Press **Enable sync**, then **Show code**. Keep this code private.
2. On another browser on the same Stash server, paste the code and click **Pair**. Export the second browser's library first if needed. Pairing replaces its collections after confirmation.
3. Open Scenes or Collections on either device. Changes sync automatically while the tab is visible, after edits, on return and every minute. **Sync now** checks immediately. When both copies changed, select the version to keep. Avoid editing simultaneously. Stash settings do not provide atomic conflict protection.

Only collection rules and presentation are synced. Shortcuts, seen IDs, snapshots, language and active tabs remain local. The browser encrypts the library (up to 512,000 bytes) using AES-GCM before saving it in Better Filter's Stash plugin configuration. The random code is stored in this browser profile. Anyone with the code and access to the instance can pair. Use trusted browsers and plugins. Disconnect keeps the local library. It leaves the encrypted server copy available for other devices unless you accept the second question, which deletes it for all of them. A copy whose code is lost can only be removed by hand, under `plugins` in Stash's `config.yml`. Enabling sync again creates a new code and a new copy. To return to an existing copy, pair with its code instead. No account is created. Without HTTPS or localhost, use JSON transfer.

The Scenes panel has three tabs. **Filters** holds the quick filter, Stash filters, size, date added, performer age, sorting and shortcuts. **Rank by tags** sorts by tag weights. **Collections** saves and reopens searches.

The saved filter and filter buttons of the Stash toolbar are in this panel too. The **Saved filters** row lists your native saved filters as buttons: select one to apply it. **Manage** saves, renames and deletes them. The **Criteria** row opens Stash's editor for tags, performers, studio, rating, duration, resolution or path, and highlights those in use. The funnel button, **Advanced Stash filters**, opens the full Stash filter window. These contain Stash criteria only, not the Better Filter ones. The search field stays in the toolbar.

Version 0.11.0 removes the editors for video rules, AND / OR groups and storage analysis. Shortcuts and collections that already use them keep working, and their chips can still be removed. Use **Advanced Stash filters** for codec, resolution, duration or play count.

Switching tabs preserves active criteria, and a dot marks the tabs in use. Active criteria, Stash's own included, appear as chips at the top. Select × to remove one, select the name of a Stash criterion to edit it, or use **Reset** to clear them all. Collapse with **Better Filter**.

## Use

- Set an inclusive minimum, maximum or both, choose MB/GB (decimal) or MiB/GiB (binary), then Apply. Clear removes only the size limits. The two arrows select the native file size sort.
- **New, not organized** shows scenes that are not marked as organized, newest added first. It combines with the other criteria, so add a period to limit it. Select it again to remove it.
- Newest added first selects descending scene creation time. Editing a scene does not change its creation date. The Added menu sets the native creation date criterion for today, the current month or the last 7, 30 or 90 calendar days including today. Selecting a period replaces an existing creation date criterion. Any time removes it. Relative periods advance when the tab becomes visible or within 30 seconds of midnight while open. Choose dates for a fixed inclusive interval. The native Stash criterion may show the following date as the upper boundary because timestamps include the time of day.
- Grid cards show the scene creation date and combined size. A single read fetches the visible page's dates.
- Use quick buttons for common periods and sizes. Set size, period, performer age, tag weights and sort, enter a unique name, then select ☆ Save. Click the shortcut to restore it or × to delete it after confirmation. A shortcut does not store the search or other Stash criteria, and leaves the current ones in place. A note next to the name field says so when any are active. Create a collection to keep them too. Reset clears every active criterion, preserving search and sort.
- Select Better Filter to collapse or expand the panel. Shortcuts, language and panel visibility are saved in this browser.
- **FR**, in the panel and at the top of the Better Filter pages, switches the plugin to French in this browser. **EN** switches back.

## Performer age

In **Filters**, enter a minimum, a maximum or both under **Performer age**, then choose **Apply age**. Bounds are inclusive whole years and start at 18. Age is calculated on the scene's production date, or its release date if there is no production date. A scene matches when at least one performer is in the range.

Scenes without either date, without a performer or without a known birthdate are left out while the filter is active. The status line counts them as *without known age excluded*. Dates limited to a year or month count from their first day, as in Stash. Shortcuts and collections save the age range. This filter requires Stash 0.32 or later.

## Scope

File size is the sum of distinct indexed video files per scene. It can lag behind disk changes until a scan. Missing sizes are counted separately and omitted when limits apply. Card badges are rounded. Bounds are compared in bytes.

Size, performer age and tag weight filters persist across navigation and reloads in the current tab. Clear them before starting an unrelated search. Saved filters, URLs, queues, global operations and external clients do not carry them. During size filtering the duration aggregate is omitted. The browser reads the native query in batches of 2,000 before pagination and caches one set of sizes for up to 60 seconds. Use Refresh after library changes. Concurrent updates may require a retry.

## Smart collections

Open **Collections** in Scenes. Choose a built-in collection or set a search, Stash filters, size, date, performer age and tag weights, then enter a collection name and click **Create**. The checkboxes add conditions to the collection you save: **4K+**, **No tags**, **Multi-audio** and **French subs**. A collection stores its rules in this browser. No Stash group is created. Other plugins’ temporary selections are outside the saved rules.

- **Added in the last 7 days** includes today. **4K+ added this month** starts on the first day of the current month and requires a video file at least 3840 × 2160 in either orientation.
- **Unplayed over 10 GB** and **Untagged over 2 GB** use strict lower bounds. Editing the minimum or unit restores inclusive size filtering. Untagged means no direct scene tags.
- **Multiple audio tracks** uses the primary MKV summary supplied by BetterPlayer. **French subtitles** combines its embedded track index with Stash caption language codes. Missing or partial indexes only return known matches. Better Filter does not trigger a media scan.
- **Potential savings at 5 Mb/s** estimates the space saved per file at a 5 Mb/s target, audio included. It never writes media.

Opening a collection replaces the current list criteria. **Exit collection** restores your previous filters. A named collection can be updated or renamed with **Update collection**. The × button deletes only that local definition after confirmation. Create a named copy to customize a built-in collection. Names, search terms and filters are stored locally on this browser profile.

Results are recalculated on opening and periodically while the list is visible (default 5 minutes, adjustable to 1, 5, 15 or 30 minutes). The timer checks every 10 seconds and on return to the tab. Selecting cards pauses periodic refresh. **Refresh** forces an immediate check. Changes made to active filters affect the open view. Save them to keep changes on reopening. Closed collections recalculate the next time you open them. Results depend on the latest Stash and BetterPlayer indexes.

## Tag logic

Use **Add tag** to expand to ten slots. **Prefer** adds points. **AND** requires a match. **OR A** and **OR B** each require one match in their own group if populated. **EXCEPT** always rejects a match. **Penalty** subtracts its weight. For example, assign A to AND, B and C to OR A, D to EXCEPT. This gives A AND (B OR C) EXCEPT D.

## Tag weights

In Scenes, open **Rank by tags** and select up to ten tags by name or alias. Use the arrow keys and Enter or select a suggestion. The chosen tag is shown under its canonical name. Each tag ID may appear once. Change any weight, set an inclusive minimum score and select **Apply ranking**.

- Weights start at 60, 30 and 10. Weights and threshold accept whole numbers from 0 to 100. The sum of positive-role weights must exceed zero when those roles are present. Score = 100 × max(0, matched positive weight − penalties) / total positive weight. With exclusions and penalties alone the starting score is 100. With three tags, matching the first and third gives 70%. With only the first two selected, matching the first gives 66.67%. The filter compares the exact score before rounding. A zero threshold still enforces mandatory and exclusion rules.
- **Require all tags** requires every positive-role tag, even with zero weight. **Include subtags** follows all descendant levels. A selected tag earns its weight once per scene, even when multiple descendants match. If you select a parent and its child separately, the same child can satisfy both.
- Relevance sorts by descending score, then file size in your chosen direction, then ascending scene ID. Unknown sizes come last within each tie. The native sort menu shows file size while this ranking is active. **Keep Stash sort** retains the threshold and score badges without score ordering. Use the size arrows for size ordering or **Clear weights** to remove the score filter entirely.
- Scores use scene tags only. Native filters, size limits and performer age still apply across the full list before pagination. Shortcuts include tag IDs, names and ranking settings in browser storage. After editing tags, refresh the list. Remove or replace a deleted tag in a saved shortcut.

## Tests

The tests are for contributors and need Node 22.13 or later. The repository has no dependencies to install for the unit tests: run `npm test`.

The browser tests start their own Stash with synthetic videos, tags and collections. Set `STASH_EXE` to a local Stash executable, then run `npm run test:browser`, or one suite with `npm run test:lab` (Scenes panel, collections and sync) or `npm run test:manager` (tag management).

- **Linux**: put `ffmpeg` and `ffprobe` on the PATH, or set `FFMPEG_EXE` and `FFPROBE_EXE`. Install Playwright outside this repository and point `NODE_PATH` to its `node_modules` folder. Run `npx playwright install chromium` once.
- **Windows**: Edge is used, with playwright-core, @ffmpeg-installer/win32-x64 and @ffprobe-installer/win32-x64 on `NODE_PATH`.

```bash
STASH_EXE=~/bin/stash NODE_PATH=~/bt-tests/node_modules npm run test:browser
```

Each run creates a new lab folder with its own database, videos and logs, in a temporary directory when started from the repository and in the current directory otherwise. The tests modify only that database and stop their own server. The folder is removed after a successful run and kept after a failure. Screenshots stay next to it. Set `BT_KEEP=1` to always keep it, `BT_CHANNEL` to use another installed browser such as `chrome`, and `BT_TEST_UI` to a folder of trusted UI plugins to test Better Filter next to them.

Installation of 0.7.1 and the update to 0.8.0 were verified on Stash 0.32.1 in Docker using an isolated copy of the catalog and the published archives.

The 0.8.0 to 0.9.0 upgrade was tested on Stash 0.32.1 for Windows with a local catalog and nine other plugins loaded.

The 0.14.0 panel was tested on Stash 0.32.1 for Linux with synthetic scenes.
