# Better Filter for Stash

Formerly Better Tag. The plugin ID and this repository are still named `BetterTag`, so updates, shortcuts and collections carry over.

[Français](fr/README.md) · [Install](#install) · [First collection](#first-collection) · [User guide](docs/guide.md) · [Troubleshooting](#troubleshooting)

Find scenes by tag, performer age, file size and date added. Save the search as a collection that stays up to date, then use the dashboard to find gaps in your tagging.

![Better Filter dashboard showing six untagged scenes and four possible duplicate pairs](docs/images/overview-en.png)

*The dashboard shows 42 tagged scenes out of 48. All screenshots come from an isolated Stash Docker instance with fictional data and hidden thumbnails.*

## Install

**Tested with Stash 0.32.1 and Better Filter 0.13.0.** You need access to the Stash plugin settings. No extra service, build tools or API key are required.

1. Open **Settings → Plugins → Available Plugins**. If **NewLouwa** is already listed, skip to step 3.
2. Choose **Add source**, name it **NewLouwa**, paste the URL below and save.

   ```text
   https://newlouwa.github.io/Stash-Plugins/index.yml
   ```

3. Select **Better Filter** in that source, install it and refresh the browser. Look for **Better Filter** where **Tags** used to be.

**Updating** · Under **Installed Plugins**, click **Check for updates**, select **Better Filter** and apply the update. Refresh open tabs on every device. Add the source only once.

<details>
<summary>Manual ZIP fallback</summary>

If the catalog is unavailable, download [BetterTag-0.13.0.zip](https://github.com/NewLouwa/BetterTag/releases/download/v0.13.0/BetterTag-0.13.0.zip). Extract the four files directly into one `BetterTag` folder in the Stash plugins directory. Reload plugins and refresh the browser. Use one installation method to avoid duplicates.

</details>

## Theme

Works with the default Stash look and with [Stash Ember](https://github.com/NewLouwa/StashEmber), the black and orange theme from the same **NewLouwa** source. Tested with Ember 0.8.1 on desktop and mobile widths.

## First collection

Build a list of scenes tagged **Forest** that were added in the last 30 days. Pick any tag in your own library.

1. In **Scenes**, click a tag below a card. Stash opens the matching scenes.
2. Select **30 days** next to **Added** in **Filters**. The date comes from when Stash added the scene. If no scenes match, try **90 days** in the date menu.
3. Open **Collections**, enter a name such as *Recent forest walks* and click **Create**.
4. Open **Better Filter → Collections** to find it again. The date window moves forward when you reopen the collection. **Exit collection** restores the previous filters.

![Scene cards with clickable Forest tags below hidden thumbnails and a 30 days shortcut above the cards](docs/images/scenes-en.png)

*Click a tag to start a new search. Use **+N** to reveal additional tags.*

## Review duplicates safely

Open **Better Filter → Duplicates → Compare**. Review the source, destination and shared scenes. Even a high score can flag tags that mean different things.

![Comparison of Time lapse with six scenes and Time-lapse with ten scenes](docs/images/compare-en.png)

*Two scenes carry both spellings. A merge would leave 14 distinct scenes.*

**Back up Stash before merging or deleting tags.** These actions are permanent. History can restore eligible edits and scene associations, but a JSON export cannot recreate every link, image or ID.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Tags disappeared from the menu | Open **Better Filter → Manage tags** or press **G T**. |
| A search looks incomplete | Remove active filter chips, check the native Stash search and select **Refresh**. File sizes come from the Stash index. |
| A collection looks stale | Reopen it. Periodic refresh pauses while the tab is hidden or cards are selected. |
| Device pairing is unavailable | Use HTTPS or localhost. Sync is optional and covers collections only. JSON transfer also works. |

The interface starts in English. Click **FR** in Scenes or on a Better Filter page to switch this browser to French. The [user guide](docs/guide.md) covers tag weights, hierarchy, sync and test procedures.

## License

The Better Filter repository does not currently declare a license.
