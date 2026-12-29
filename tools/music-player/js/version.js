// Music Player version, shown bottom right and in the profile popover. Pre-launch
// 0.MINOR.PATCH like the other tools: MINOR for a feature round, PATCH for fixes and small
// additions. Bump with every change to the tool and update the ?v= values in index.html
// (cache busting).
//
// 0.1.0  First version: library (tabs, search, filters, columns, virtualized groups),
//        playlist with drag and drop, playback with lyrics, info, outputs, sources,
//        fullscreen; mock client for ?mock=1 and the Pages demo.
// 0.2.0  Stars per Home Assistant user on all devices, avatar from HA, playlist expands
//        to full height, dashboard icon.
// 0.3.0  Cover crossfade when several covers exist, fullscreen visualizer (simulated beat
//        or microphone) with karaoke line.
// 0.3.1  Version number bottom right and in the profile popover.
// 0.4.0  Lists no longer show every group several times (one group request at a time),
//        filter by star rating, playlist panel in fullscreen, fullscreen lyrics as one
//        centred column (also on ultrawide screens).
// 0.5.0  Quiz tab "Tip of the Tongue" (clips from genre, decade, playlist or rated tracks;
//        multiple choice or answer by voice with points for artist and title), karaoke
//        score (microphone voice + speech recognition per lyric line), leaderboards in
//        this browser with the Home Assistant first name prefilled; /ma gateway in compose.
// 0.5.1  Fullscreen playlist is an overlay (player keeps its width); karaoke and lyrics
//        keep clear of it and wrap; karaoke fills word by word across wrapped lines.
// 0.6.0  Header logo opens the tool overview (shared launcher); Home button removed
// 0.6.1  Tool overview links always open in the same window
// 0.7.0  Features from Mp3MetaMaster: Track info edits title, version, numbers, genres,
//        tempo (measure by microphone or tap, Music Assistant analysis) and covers (delete,
//        main, photo/file, iTunes search); lyrics editor (lrclib import, paste, tap sync,
//        timeline, shift, two-point rescale, undo, LRC export) from the lyrics panel and
//        karaoke; waveform style for the visualizer; simulated beat uses the known tempo.
// 0.8.0  File backend (music-api on the NAS): edits, covers and lyrics are written into the
//        MP3 files themselves, "Analyze" measures BPM over the whole file, AI Sync (Whisper)
//        times the lyrics; without the backend everything works as in 0.7.0.
// 0.8.1  Browser Back walks back through the library tabs and the player (#/<tab>, #/playback[/lyrics|info]) and closes open sheets and dialogs first (shared/history.js).
// 0.9.0 Shared profile menu (person, Dark Mode/Language, tool section, Switch Account/Log Out, version and notes in the footer; demo user Dennis), the search moved into the header (shared headerSearch), Mace dropdowns and date pickers instead of the browser ones.
// 0.9.1 Shared header standard (.m-header in the design bundle): same margins, sizes and centred tabs in every tool. List/Playback switch on phones looks like the tabs of the other tools.
// 0.9.2 Lyrics editor: no Undo button any more, only Ctrl+Z (shared/undo-keys.js), also right after adding a line.
// 0.9.3 Page body 1240 px wide (.m-main, --page-w), the same in every tool.
// 0.9.4 Phones: sheets are pulled down at the grip to close them; the page behind stays still, no accidental reload (shared/sheet-drag.js).
// 0.9.5 New standard dark mode: neutral near-black (tools/design/tokens.json), the same in every tool.
// 0.10.0 Hero image that scrolls away to a header backdrop (shared/hero.js).
// 0.10.1 Scrollbars look as on the dashboard, on the page and in every inner area (tools/design/bundle.css).
// 0.10.2 Dropdown lists and menus stay at their field, the date picker has no scrollbar, scrollbars stay inside rounded corners (shared).
//
// 0.10.3  New chart colors in the design tokens.
// 0.10.4  The page keeps the room of its scrollbar: nothing shifts between tabs with and without one.
//        Input fields keep one corner radius at every height; tag fields stay on one line with a "+ X" chip.
export const VERSION = "0.10.4";
