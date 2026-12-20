# Better Tag 0.2.0

[Français](fr/README.md)

A browser plugin for the main Stash Scenes list. Tested on an isolated Windows instance of Stash v0.32.1 with Edge.

## Install

Extract the BetterTag folder containing BetterTag.yml, better-tag.js and better-tag.css into the Stash plugins directory. Reload plugins in Stash, then refresh the browser. Disable Better Tag and refresh to revert. No external service, API key or build required.

## Use

- Set an inclusive minimum, maximum or both, choose MB/GB (decimal) or MiB/GiB (binary), then Apply. Clear removes only the size limits. The two arrows select the native file size sort.
- Newest added first selects descending scene creation time. The Added menu sets the native creation date criterion for today or the last 7, 30 or 90 calendar days including today. Selecting a period replaces an existing creation date criterion. Any time removes it. Relative periods advance when the tab becomes visible or within 30 seconds of midnight while open. Choose dates for a fixed inclusive interval. The native Stash criterion may show the following date as the upper boundary because timestamps include the time of day.
- Grid cards show the scene creation date and combined size. A single read fetches the visible page's dates.
- Use quick buttons for common periods and sizes. Set size, period and sort, enter a unique name, then select ☆ Save. Click the shortcut to restore it or × to delete it. Other native criteria remain in place. Reset clears size and creation date, preserving search and sort.
- Select Better Tag to collapse or expand the panel. Shortcuts, language and panel visibility are saved in this browser.
- FR switches the plugin to French in this browser.

## Scope

File size is the sum of distinct indexed video files per scene. It can lag behind disk changes until a scan. Missing sizes are counted separately and omitted when limits apply. Card badges are rounded. Bounds are compared in bytes.

Size limits persist across navigation and reloads in the current tab. Clear them before starting an unrelated search. Saved filters, URLs, queues, global operations and external clients do not carry them. During size filtering the duration aggregate is omitted. The browser reads the native query in batches of 500 before pagination and caches one set of sizes for up to 60 seconds. Use Refresh after library changes. Concurrent updates may require a retry. The optional BT_TEST_UI test variable points to a directory of trusted UI plugins for the coexistence fixtures.

## Tests

Run `node --test tests/core.cjs`. For the isolated Windows browser test, use Node 26, Edge, playwright-core, @ffmpeg-installer/win32-x64 and @ffprobe-installer/win32-x64. Set STASH_EXE to a local Stash executable and run `node tests/lab.cjs` from a writable scratch directory with the test dependencies available. Each run creates a new lab folder with its own database, synthetic videos and logs. The test modifies only that fixture database and stops its own server.

## Install from the catalog

Add [NewLouwa](https://newlouwa.github.io/Stash-Plugins/index.yml) in Settings → Plugins → Available Plugins, install Better Tag and refresh the page. For manual installation, extract the [release ZIP](https://github.com/NewLouwa/BetterTag/releases/tag/v0.2.0) into a new BetterTag directory inside plugins. Use only one installation method.
