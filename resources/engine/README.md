# Tuneget engine sidecar

CI builds the Tuneget engine (BN-Nasser/TunegetPlus, features only — not the
whole app) plus a static ffmpeg into this folder before electron-builder runs;
they ship as `resources/engine/` inside the installer. Binaries are never
committed. Locally, set `RUKN_TUNEGET_ENGINE=/path/to/tuneget` or put
`tuneget` on PATH. Attribution: Tuneget (MIT), yt-dlp (Unlicense), ffmpeg
(LGPL/GPL static build — see its bundled licence notices in the release).
