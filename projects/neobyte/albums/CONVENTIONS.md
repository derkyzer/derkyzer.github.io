# NeoByte Media & Asset Contract

Standard layout and encoding rules for `projects/neobyte/albums/`.

## Directory Layout

```text
projects/neobyte/albums/
├── XX-<album-id>/                  # Zero-padded index matching data/discography.json order
│   ├── cover.webp                  # Album cover art
│   ├── audio/
│   │   └── NN_<track_slug>.mp3     # Track audio
│   ├── covers/
│   │   ├── NN_<track_slug>.webp    # Optional per-track static cover (referenced via track.cover)
│   │   └── NN_<track_slug>.mp4     # Optional muted loop video cover (referenced via track.videoCover)
│   └── lyrics/
│       └── NN_<track_slug>.json    # cmyk-lyric-sync/v1 JSON (lyrics + optional peaks + trimStart/End)
```

Originals (`.wav`, `.jpeg`, `.png`, raw `.mp4`, raw `.txt`) are moved to the matching path under:

```text
_archive/projects/neobyte/albums/XX-<album-id>/
```

`_archive/` is gitignored and never deployed to GitHub Pages.

## Naming Rules

- **Album folders:** `XX-<album-id>` where `XX` is 2-digit 1-indexed order in `data/discography.json` and `<album-id>` matches `album.id`.
- **Track slugs:** `NN_<snake_case_title>` matching `track.slug` in `data/discography.json`.
- Use the **exact same slug** across `audio/`, `covers/`, and `lyrics/`.
- Do not leave loose unnumbered files or duplicate covers (`foo2.jpeg`) in production folders.

## Encoding Standards

| Asset | Format | Settings |
| --- | --- | --- |
| **Audio** | `.mp3` | `ffmpeg -i in.wav -codec:a libmp3lame -q:a 2 out.mp3` |
| **Static covers** | `.webp` | Pillow `WEBP`, `quality=88`, `method=6`, RGB |
| **Video covers** | `.mp4` | `ffmpeg -i in.mp4 -an -c:v libx264 -crf 24 -preset medium -pix_fmt yuv420p -movflags +faststart out.mp4` |
| **Lyrics** | `.json` | UTF-8, `cmyk-lyric-sync/v1`, plain text only |

## Lyrics Schema (`cmyk-lyric-sync/v1`)

```json
{
  "format": "cmyk-lyric-sync/v1",
  "title": "Track Title",
  "album": "Album Title",
  "slug": "01_track_slug",
  "trimStart": 0,
  "trimEnd": 0,
  "lyrics": [
    { "text": "Plain lyric line" }
  ],
  "peaks": [0.12, 0.45, "...120 normalized floats (0..1)"]
}
```

### Lyric Cleaning Rules
- **Remove:** `[cues]`, section headers (`(Verse 1)`, `(Chorus)`, `(Spoken, ...)`, `## ...`), stage directions, horizontal rules (`---`), markdown formatting (`**`, `*`, leading `> `), and zero-width spaces (`\u200b`).
- **Keep:** actual sung or spoken parentheticals/backing vocals (e.g., `(it always has been)`, `(Hint, not me)`).
- Store `peaks` in the lyric JSON (loaded directly by `js/app.js` for `#waveform-rail`).

## Hiding & Drafts

- Add `"hidden": true` to any album object in `data/discography.json` to hide it from the player while keeping its folder index intact (`app.js` tracks `_dirIdx`).
- Use real `ffprobe` MP3 durations for `track.duration` in `data/discography.json` (`""` if audio is not yet added).

## Splitting / Trimming Audio

`ffmpeg` is installed locally, so splitting a combined track (like an intro + outro) with fades is straightforward once you know the cut timestamp:

```bash
# Example: extract first 0:45 with a 2s fade-out
ffmpeg -i in.wav -t 45 -af "afade=t=out:st=43:d=2" -codec:a libmp3lame -q:a 2 out_intro.mp3

# Example: extract from 0:45 to end with a 1.5s fade-in
ffmpeg -i in.wav -ss 45 -af "afade=t=in:st=0:d=1.5" -codec:a libmp3lame -q:a 2 out_outro.mp3
```
