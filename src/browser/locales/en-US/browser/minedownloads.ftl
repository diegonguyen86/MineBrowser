# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

## MineDownloads — integrated download manager

minedownloads-button =
    .label = Downloads
    .tooltiptext = Downloads (multi-connection)

minedownloads-panel-title = Downloads
minedownloads-panel-empty = No downloads yet.
minedownloads-panel-open-manager = Open download manager
minedownloads-panel-pause-all = Pause all
minedownloads-resume-all = Resume all

minedownloads-manager-title = Download manager
minedownloads-manager-heading = Downloads

minedownloads-filter-all = All
minedownloads-filter-running = In progress
minedownloads-filter-completed = Completed
minedownloads-filter-error = Failed

minedownloads-category-video = Video
minedownloads-category-audio = Music
minedownloads-category-document = Documents
minedownloads-category-archive = Compressed
minedownloads-category-program = Programs
minedownloads-category-image = Images
minedownloads-category-other = Other

minedownloads-add-links = Add links
minedownloads-add-links-label = Paste one or more links (one per line):
minedownloads-add-links-confirm = Download
minedownloads-add-links-cancel = Cancel
# $list: links that could not be added
minedownloads-add-links-invalid = Could not add: { $list }
minedownloads-search =
    .placeholder = Search by name or link

minedownloads-col-name = Name
minedownloads-col-size = Size
minedownloads-col-progress = Progress
minedownloads-col-speed = Speed
minedownloads-col-eta = Time left
minedownloads-col-date = Added

minedownloads-speed-limit = Speed limit:
minedownloads-speed-unlimited = Unlimited

# $done, $total: sizes; $speed: speed per second; $eta: time left
minedownloads-status-active = { $done } of { $total } · { $speed } · { $eta } left
minedownloads-status-queued = Waiting…
minedownloads-status-paused = Paused
# $size: file size
minedownloads-status-completed = Completed · { $size }
minedownloads-status-error = Failed
minedownloads-status-removed = Removed

minedownloads-action-pause = Pause
minedownloads-action-resume = Resume
minedownloads-action-cancel = Cancel
minedownloads-action-open = Open
minedownloads-action-show = Show in folder
minedownloads-action-retry = Retry
minedownloads-action-remove = Remove from list
minedownloads-action-copy-link = Copy link
minedownloads-action-delete-file = Delete file

minedownloads-alert-completed-title = Download complete
minedownloads-error-aria2-failed = The fast download engine could not start. { -brand-short-name } will use its standard downloader.

## about:preferences → General → Downloads

minedownloads-prefs-header =
    .label = MineDownloads fast downloader
minedownloads-prefs-enabled =
    .label = Use MineDownloads for large files
minedownloads-prefs-connections =
    .label = Connections per file
minedownloads-prefs-connections-option =
    .label = { $value }
minedownloads-prefs-max-concurrent =
    .label = Files downloading at the same time
minedownloads-prefs-max-concurrent-option =
    .label = { $value }
minedownloads-prefs-speed-limit =
    .label = Speed limit
minedownloads-prefs-speed-unlimited =
    .label = Unlimited
minedownloads-prefs-speed-option =
    .label = { $mb } MB/s
minedownloads-prefs-min-size =
    .label = Only take over files larger than
minedownloads-prefs-min-size-any =
    .label = Any size
minedownloads-prefs-min-size-option =
    .label = { $mb } MB
minedownloads-prefs-exclude =
    .label = Leave these file types to { -brand-short-name } (comma separated)
minedownloads-prefs-categorize =
    .label = Sort downloads into folders by type (Video, Music, Documents…)
minedownloads-prefs-hide-native =
    .label = Hide the standard downloads button
minedownloads-prefs-notify =
    .label = Show a notification when a download finishes

minemedia-download = Download
# Accessible name of the quality dropdown next to the Download button.
minemedia-quality-button = Choose quality
# Accessible name of the ✕ next to the Download button.
minemedia-hide-button = Hide this button
minemedia-hide-video = Hide on this video
minemedia-hide-site = Hide on this site
minemedia-hide-always = Always hide
minemedia-no-video = There is no video at this page’s address. Open the video’s own page and try again.
minemedia-queued = Download added. Open Downloads to see progress.
minemedia-stream-pending = This stream needs the HLS/DASH resolver, which is not ready yet.
minemedia-failed = Could not start this download.
minemedia-proxy-unsupported = This proxy configuration is not supported by the media downloader.
minemedia-probing = Looking for qualities…
minemedia-unsupported = This page’s video cannot be downloaded.
minemedia-drm = This video is protected (DRM) and cannot be downloaded.
minemedia-ytdlp-missing = The video downloader (yt-dlp) is missing from this installation.
# Variables:
#   $height (String) - video height in pixels, e.g. 1080
minemedia-choice-video = { $height }p MP4
minemedia-choice-best = Best quality MP4
minemedia-choice-audio = Audio only (MP3)
minemedia-choice-direct = Original file
# $kind is "HLS" or "DASH": a stream the browser saw the page load.
minemedia-choice-stream = { $kind } stream (best quality)
# Short labels shown on the dropdown button itself.
minemedia-short-best = Best
minemedia-short-audio = MP3
minemedia-short-direct = File
minemedia-timeout = The site took too long to answer. Try again.
# $message is the downloader's own error text (often in English).
minemedia-error = Could not read this video: { $message }

## "Download video & audio" toolbar button and panel

minemedia-panel-button =
    .label = Download video & audio
    .tooltiptext = Download video & audio from this page
minemedia-panel-title = Download video & audio
# Shown when the user hid the button over the videos of this site.
minemedia-panel-show-button = Show the Download button on videos again
minemedia-prefs-button =
    .label = Show the Download button on videos
    .description = You can drag it anywhere on the video. The toolbar button works either way.
minemedia-panel-empty = No video found on this page yet. Play the video, then open this again.

## MineBrowser updates, read from the project's GitHub releases
## $version: version number, e.g. 153.8.0.1

mineupdate-version = { -brand-short-name } { $version }
mineupdate-checking = Checking for updates…
mineupdate-current = { -brand-short-name } is up to date.
mineupdate-available = { -brand-short-name } { $version } is available.
# $percent: how much of the update has been downloaded
mineupdate-downloading = Downloading { -brand-short-name } { $version }… { $percent }%
mineupdate-ready = { -brand-short-name } { $version } is ready. Your tabs will come back after the restart.
mineupdate-error = The update could not be completed. Check your connection and try again.
mineupdate-button-check =
    .label = Check for updates
mineupdate-button-update =
    .label = Download update
mineupdate-button-page =
    .label = Open download page
mineupdate-button-restart =
    .label = Restart to update
mineupdate-button-retry =
    .label = Try again
mineupdate-button-notes =
    .label = What’s new
mineupdate-busy-title = Downloads in progress
mineupdate-busy-text = Some files are still downloading. Restarting will interrupt them. Restart now?
mineupdate-prefs-header =
    .label = { -brand-short-name } updates
mineupdate-prefs-auto =
    .label = Tell me when there is an update
    .description = Reads the project’s releases on GitHub. Nothing is installed without asking you.
mineupdate-prefs-check =
    .label = Check for updates now

## New tab page

minenewtab-title = New Tab
minenewtab-greeting-morning = Good morning, where shall we sail today?
minenewtab-greeting-afternoon = Good afternoon, where to next?
minenewtab-greeting-evening = Good evening, one more little trip?
minenewtab-search = Search or enter an address
minenewtab-downloads = Downloads
minenewtab-history = History
minenewtab-settings = Settings
minenewtab-add-site = Add site
# $name: name of the site
minenewtab-edit-site =
    .title = Edit { $name }
    .aria-label = Edit { $name }
minenewtab-editor-add = Add a site
minenewtab-editor-edit = Edit site
minenewtab-editor-name = Name
minenewtab-editor-address = Address
minenewtab-editor-bad-address = Enter a web address, for example youtube.com
minenewtab-editor-remove = Remove
minenewtab-editor-cancel = Cancel
minenewtab-editor-save = Save
# $count: number of tabs that are not using memory
minenewtab-asleep =
    { $count ->
        [one] { $count } tab is asleep to save memory
       *[other] { $count } tabs are asleep to save memory
    }

## Memory settings

minememory-prefs-header =
    .label = Memory
minememory-prefs-sleep =
    .label = Put unused tabs to sleep
    .description = A sleeping tab uses almost no memory and loads again when you open it. Pinned tabs, tabs playing sound, tabs with text you typed and sites that may send you notifications stay awake.
minememory-prefs-sleep-never =
    .label = Never
# $value: minutes without opening the tab
minememory-prefs-sleep-option =
    .label = After { $value } minutes
minememory-prefs-saver =
    .label = Super saver
    .description = Tabs sleep after 2 minutes, and tabs of the same site share one process. Best for computers with little memory; going back to a tab takes a little longer.
minememory-prefs-game =
    .label = Step aside for games
    .description = When a game or another program is full screen, unused tabs sleep and MineBrowser hands its memory back to Windows. Voice calls and music keep going.
