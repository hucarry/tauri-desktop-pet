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
- The default export normalizes every clip to a 960×720 transparent canvas and bottom-center anchor. It checks the alpha bounds across the full clip, including moving ears and tail, so identical source zoom is not required.
- If body shape, pose, or camera distance varies substantially, preview each source clip, choose **标记本段头宽**, and drag across that clip's head. Each clip is scaled to the same 176-pixel head width on the standard 960×720 canvas.
- Automatic subject-height matching is a good starting point for unrelated cats. Per-clip head-width calibration gives a closer visual match when breeds or camera angles vary. Alpha extraction or green-screen removal still needs to isolate the complete cat cleanly.
- Use the same canvas dimensions and bottom-center anchor for clips and bridges. Review the finished video for a clipped tail, unusually soft fur, or a framing jump before adding it to rotation.
