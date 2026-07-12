# DeskPet Chroma Studio

Local GUI helper for converting green-screen or already-keyed videos into DeskPet-ready transparent WebM files.

## Start

```powershell
npm run studio
```

The tool opens `http://127.0.0.1:30170` and writes output to:

- `public/assets/clips/<name>.webm`
- `public/assets/bridges/<name>.webm`

## Notes

- Requires FFmpeg on `PATH` or in a common Windows install location.
- Green-screen mode uses FFmpeg `chromakey`.
- Already-transparent mode preserves the source alpha channel.
- Export uses VP9 with `yuva420p` and `-auto-alt-ref 0`, matching DeskPet's transparent WebM requirements.
