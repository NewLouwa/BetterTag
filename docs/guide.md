# Better Tag 0.11.0 user guide

[Quick start](../README.md) · [Français](../fr/guide.md)

[Navigation](#navigation) · [Tag management](#tag-management) · [Collection library](#collection-library) · [Device sync and tabs](#device-sync-and-tabs) · [Use](#use) · [Scope](#scope) · [Smart collections](#smart-collections) · [Advanced video filters](#advanced-video-filters) · [Tag logic](#tag-logic) · [Tag weights](#tag-weights) · [Storage](#storage) · [Tests](#tests)

## Navigation

Better Tag replaces the Tags menu entry. Open **Management** for the dashboard, **Collections** for saved smart filters, **Manage tags** for native Stash tools and **Rank by tags** for ranking. Native `/tags` links and **G T** stay available. Refresh open tabs after updating.

## Tag management

- Click a tag below the player or on a Scenes card to open the native Scenes list for that exact tag. The first five are visible. Expand the remaining tags with **+N**. A regular click starts a new view and clears the previous Better Tag filter state for this tab. The tags displayed in the native details panel remain available.
- Overview reads indexed tags in batches. Counts include scenes, markers, images, galleries, performers, studios and groups. Browse favorites, recent tags, common tags and scene coverage. Use **Refresh** after external edits. Cleanup includes missing metadata, rare and unused tags, conflicts, unusual names and hierarchy checks. No cleanup runs automatically.
- Select tags to change favorites, name, description, aliases or parents. Use `{name}` for batch renaming or alias templates. Export the selection or current results in CSV or JSON. The files can contain private metadata.
- Duplicates uses spelling, punctuation, simple English plurals, aliases and a small set of variants and translations. Scores are heuristic. Review direct scene overlap, aliases and hierarchy before merging. Ignore suggestions temporarily or hide them in this browser. You can also compare two arbitrary tags or merge a selection into an explicit destination. Native merge turns source names into aliases.
- In Hierarchy, drop a tag onto a parent to add a link, or use the selection controls to add or remove parents. Existing parents remain. A multi-parent tag is displayed once with all parent names. Σ counts scenes including descendants on demand. The scene link lists direct matches.
- Statistics reads direct matches on demand. It counts unique indexed files for size, duration and resolution. Charts cover associated tags and new scenes by month. Watch percentage uses the shared Stash play count.
- From Scenes, select cards, open **Edit tags** and preview an addition, removal or replacement. Other tags stay in place. Operations write one item at a time with a pause every ten items. Stop prevents later changes. Earlier changes remain.

### Before editing

All edits need a preview and confirmation. Stash has no atomic comparison across an entire batch. Avoid concurrent editors. A detected change stops the batch. **History** stores the last 20 operations locally in this browser, including private metadata. Restore reviews successful tag edits and scene associations and checks their current values and update timestamps. Reload after network errors and check Stash before retrying. Browser storage limits apply.

**Merges and deletions are permanent. Back up Stash first.** A JSON snapshot is offered before the first write. It cannot restore original IDs, images or every relationship. Merge keeps destination image and custom fields. Source tags with parents or children are blocked. Only unlinked tags without hierarchy can be deleted here. Local Better Tag collection and shortcut references are checked, but other browsers, external tools and native saved searches cannot all be checked. Review those separately. No background process edits tags or media.

## Collection library

Open **Better Tag → Collections** from the category menu or **Manage collections** in Scenes. Star a collection, filter by folder, drag to reorder or use arrows. Edit the description or enter the ID of a matching scene for the cover. Random opens one scene from the last result. Chips remove individual active filters.

The grid caches the last open view (including temporary changes), matching IDs across all pages, the sum of known scene sizes and a timestamp in this browser. The first result sets the baseline. Mark new matches seen to replace it. This does not change play history. Closed collections do not run background queries. Browser storage limits apply.

Export JSON transfers rules and presentation metadata between browsers using the same Stash database. It can contain private searches. Only import trusted files. Import adds copies and renames conflicts. Restore undoes the last library edit. Device sync is optional.

## Device sync and tabs

1. Open **Better Tag → Collections** from Stash's navigation using HTTPS or localhost. Press **Enable sync**, then **Show code**. Keep this code private.
2. On another browser on the same Stash server, paste the code and click **Pair**. Export the second browser's library first if needed. Pairing replaces its collections after confirmation.
3. Open Scenes or Collections on either device. Changes sync automatically while the tab is visible, after edits, on return and every minute. **Sync now** checks immediately. When both copies changed, select the version to keep. Avoid editing simultaneously. Stash settings do not provide atomic conflict protection.

Only collection rules and presentation are synced. Shortcuts, seen IDs, snapshots, language and active tabs remain local. The browser encrypts the library (up to 512,000 bytes) using AES-GCM before saving it in Better Tag's Stash plugin configuration. The random code is stored in this browser profile. Anyone with the code and access to the instance can pair. Use trusted browsers and plugins. Disconnect keeps the local library and leaves the encrypted server copy available for other devices. No account is created. Without HTTPS or localhost, use JSON transfer.

The Scenes panel has three tabs. **Filters** holds size, date added, performer age, sorting and shortcuts. Its **More criteria** row opens **Video file**, **AND / OR groups** and **Storage analysis**. **Rank by tags** sorts by tag weights. **Collections** saves and reopens searches.

The saved filter and filter buttons of the Stash toolbar are in this panel too. **All Stash criteria** in **More criteria** opens the full Stash filter window. **Stash filters** in **Shortcuts** opens, saves, renames and deletes native saved filters. These contain Stash criteria only, not the Better Tag ones. The search field stays in the toolbar.

Switching tabs preserves active criteria, and a dot marks the tabs and sections in use. Active criteria appear as chips at the top. Select a chip to remove one or **Reset** to clear them all. Collapse with **Better Tag**.

## Use

- Set an inclusive minimum, maximum or both, choose MB/GB (decimal) or MiB/GiB (binary), then Apply. Clear removes only the size limits. The two arrows select the native file size sort.
- Newest added first selects descending scene creation time. The Added menu sets the native creation date criterion for today or the last 7, 30 or 90 calendar days including today. Selecting a period replaces an existing creation date criterion. Any time removes it. Relative periods advance when the tab becomes visible or within 30 seconds of midnight while open. Choose dates for a fixed inclusive interval. The native Stash criterion may show the following date as the upper boundary because timestamps include the time of day.
- Grid cards show the scene creation date and combined size. A single read fetches the visible page's dates.
- Use quick buttons for common periods and sizes. Set size, period and sort, enter a unique name, then select ☆ Save. Click the shortcut to restore it or × to delete it. Other native criteria remain in place. Reset clears size and creation date, preserving search and sort.
- Select Better Tag to collapse or expand the panel. Shortcuts, language and panel visibility are saved in this browser.
- FR switches the plugin to French in this browser.

## Performer age

In **Filters**, enter a minimum, a maximum or both under **Performer age**, then choose **Apply age**. Bounds are inclusive whole years and start at 18. Age is calculated on the scene's production date, or its release date if there is no production date. A scene matches when at least one performer is in the range.

Scenes without either date, without a performer or without a known birthdate are left out while the filter is active. Dates limited to a year or month count from their first day, as in Stash. Shortcuts and collections save the age range. This filter requires Stash 0.32 or later.

## Scope

File size is the sum of distinct indexed video files per scene. It can lag behind disk changes until a scan. Missing sizes are counted separately and omitted when limits apply. Card badges are rounded. Bounds are compared in bytes.

Size limits persist across navigation and reloads in the current tab. Clear them before starting an unrelated search. Saved filters, URLs, queues, global operations and external clients do not carry them. During size filtering the duration aggregate is omitted. The browser reads the native query in batches of 500 before pagination and caches one set of sizes for up to 60 seconds. Use Refresh after library changes. Concurrent updates may require a retry. The optional BT_TEST_UI test variable points to a directory of trusted UI plugins for the coexistence fixtures.

## Smart collections

Open **Collections** in Scenes. Choose a built-in collection or set a search, filters, size, date, tag weights and storage criteria, then enter a collection name and click **Create**. Only select the additional checkboxes you want to require. A collection stores its rules in this browser. No Stash group is created. Other plugins’ temporary selections are outside the saved rules.

- **Added in the last 7 days** includes today. **4K+ added this month** starts on the first day of the current month and requires a video file at least 3840 × 2160 in either orientation.
- **Unplayed over 10 GB** and **Untagged over 2 GB** use strict lower bounds. Editing the minimum or unit restores inclusive size filtering. Untagged means no direct scene tags.
- **Multiple audio tracks** uses the primary MKV summary supplied by BetterPlayer. **French subtitles** combines its embedded track index with Stash caption language codes. Missing or partial indexes only return known matches. Better Tag does not trigger a media scan.
- **Potential savings at 5 Mb/s** uses the storage estimator below. It never writes media.

Opening a collection replaces the current list criteria. **Exit collection** restores your previous filters. A named collection can be updated or renamed with **Update collection**. The × button deletes only that local definition after confirmation. Create a named copy to customize a built-in collection. Names, search terms and filters are stored locally on this browser profile.

Results are recalculated on opening and periodically while the list is visible (default 5 minutes, adjustable to 1, 5, 15 or 30 minutes). The timer checks every 10 seconds and on return to the tab. Selecting cards pauses periodic refresh. **Refresh** forces an immediate check. Changes made to active filters affect the open view. Save them to keep changes on reopening. Closed collections recalculate the next time you open them. Results depend on the latest Stash and BetterPlayer indexes.

## Nested groups

To find unplayed HEVC or AV1 scenes of at least 5 GB, open **Scenes → Better Tag → Filters → AND / OR groups**.

1. Keep **AND** at the root. Choose **+ Rule** and set **Size (GB) ≥ 5**.
2. At the root, choose **+ Group**. Inside this **OR** group, add two **Video codec** rules for `HEVC` and `AV1`.
3. Add a second group at the root, select **EXCEPT** and add **Playback → Played**. Partial playback counts too.
4. Choose **Preview counts**. Each group counts its own matches after native filters and other criteria. Groups can overlap. The root shows the final total before pagination.
5. Choose **Apply groups** and save a shortcut or collection. Refresh all devices before syncing new rules.

**AND** requires all conditions, **OR** at least one, and **EXCEPT** none. To exclude only scenes meeting two conditions together, put an AND group inside EXCEPT. Use arrows or the drag handle to reorder siblings. Copy or pause any branch. Empty groups and paused items are ignored. The tree allows six group levels and 80 items including the root.

Size sums distinct files. Unknown size fails size rules. Each video rule can match a different file in the scene. Use **Video file** to require the same file. Tags use exact IDs. Performer and studio names match in full, ignoring case. The builder detects some direct contradictions in AND groups, including reversed size bounds. Preview can take time on large libraries and can be cancelled.

## Advanced video filters

In **Filters → More criteria**, open **Video file**. Add up to twenty conditions for orientation, width, height, aspect ratio, frame rate, video/audio codec, file extension, duration in minutes or bitrate in Mb/s. Choose **Apply rules**. Numeric bounds include their endpoints. Ratios accept 16:9 or 1.78 with 1% tolerance. Codec aliases such as H.265 and HEVC are equivalent. The 60 fps shortcut includes 59.94 fps. For HDR use a verified tag. Stash 0.32.1 has no dedicated HDR field.

One file must meet every AND rule and at least one OR rule when any are present. Any file matching EXCEPT removes the whole scene. Missing metadata cannot satisfy a positive condition or trigger an exclusion. For example, select AND landscape, OR H.264, OR HEVC, EXCEPT extension AVI. Results combine with native filters and tag logic before pagination. Size still covers the whole scene.

Save the result as a shortcut or smart collection. Existing 0.6 collections keep their original behavior. Refresh all paired browsers before sharing new rules so older clients do not ignore them.

## Tag logic

Use **Add tag** to expand to ten slots. **Prefer** adds points. **AND** requires a match. **OR A** and **OR B** each require one match in their own group if populated. **EXCEPT** always rejects a match. **Penalty** subtracts its weight. For example, assign A to AND, B and C to OR A, D to EXCEPT. This gives A AND (B OR C) EXCEPT D. Video and tag OR groups are independent.

## Tag weights

In Scenes, open **Rank by tags** and select up to ten tags by name or alias. Use the arrow keys and Enter or select a suggestion. The chosen tag is shown under its canonical name. Each tag ID may appear once. Change any weight, set an inclusive minimum score and select **Apply ranking**.

- Weights start at 60, 30 and 10. Weights and threshold accept whole numbers from 0 to 100. The sum of positive-role weights must exceed zero when those roles are present. Score = 100 × max(0, matched positive weight − penalties) / total positive weight. With exclusions and penalties alone the starting score is 100. With three tags, matching the first and third gives 70%. With only the first two selected, matching the first gives 66.67%. The filter compares the exact score before rounding. A zero threshold still enforces mandatory and exclusion rules.
- **Require all tags** requires every positive-role tag, even with zero weight. **Include subtags** follows all descendant levels. A selected tag earns its weight once per scene, even when multiple descendants match. If you select a parent and its child separately, the same child can satisfy both.
- Relevance sorts by descending score, then file size in your chosen direction, then ascending scene ID. Unknown sizes come last within each tie. The native sort menu shows file size while this ranking is active. **Keep Stash sort** retains the threshold and score badges without score ordering. Use the size arrows for size ordering or **Clear weights** to remove the score filter entirely.
- Scores use scene tags only. Native filters, size limits and Storage criteria still apply across the full list before pagination. Named shortcuts include tag IDs, names and ranking settings in browser storage. After editing tags, refresh the list. Remove or replace a deleted tag in a saved shortcut.

## Storage

Open **Filters → More criteria → Storage analysis** in Scenes to analyze the full filtered list. Remove the Storage chip to return to the lightweight query. The analysis uses Stash metadata and never scans, converts, moves or deletes files. Large lists may take a few seconds. Click Calculate after changing the thresholds. Save a named shortcut to reuse those settings.

- Filter by decimal MB per minute and total file bitrate in Mb/s. For a multi-file scene, sizes and durations are summed. File bitrates are weighted by duration. A missing measurement excludes a scene only when that measurement is required.
- Never played requires a zero play count and no positive resume time or play duration in Stash. External players may not report activity. The large unplayed shortcut sets the minimum to 5 GB. You can change it.
- The total counts each known file ID once. The mean uses complete scene sizes. The never-played total counts distinct files linked to unplayed scenes. A file can be associated with more than one scene or performer. Group totals overlap. Select a studio or performer to narrow the results, then remove the group with ×.
- Enter a total target bitrate including audio (default 5 Mb/s). Estimated saving per file is the positive difference between its size and its duration in seconds multiplied by the target in bits/s divided by eight. Only known sizes and positive durations qualify. Positive savings only retains scenes with at least one qualifying file that would shrink. The result is a scenario, not a measured encoding outcome or a quality recommendation.
- The grid details show per-scene measurements. Results use indexed file lengths. Actual filesystem allocation, hard links and encoder overhead can differ. Saved shortcuts are local to this browser and may include a selected group name.

## Tests

For isolated management tests set `BT_MANAGER_ONLY=1` when running the browser test below. The manager tests create, merge, edit and delete synthetic tags in the disposable database.

Run `node --test tests/core.cjs`. For the isolated Windows browser test, use Node 26, Edge, playwright-core, @ffmpeg-installer/win32-x64 and @ffprobe-installer/win32-x64. Set STASH_EXE to a local Stash executable and run `node tests/lab.cjs` from a writable scratch directory with the test dependencies available. Each run creates a new lab folder with its own database, synthetic videos and logs. The test modifies only that fixture database and stops its own server.

Installation of 0.7.1 and the update to 0.8.0 were verified on Stash 0.32.1 in Docker using an isolated copy of the catalog and the published archives.

The 0.8.0 to 0.9.0 upgrade was tested on Stash 0.32.1 for Windows with a local catalog and nine other plugins loaded.

The 0.11.0 panel was tested on Stash 0.32.1 for Linux with synthetic scenes.
