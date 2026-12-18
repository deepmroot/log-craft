# log-craft effects

Six effects that run in EffectCraft as WebAssembly effect plug-ins and in log-craft's own renders through the
`logcraft-fx` command. The code is the same in both places.

| Effect | EffectCraft name | What it does |
| --- | --- | --- |
| `vhs` | VHS (log-craft) | An analog VHS tape: tape-speed blur, colour bleed, head switching at the bottom, tracking noise, edge wave and snow. Built on ntsc-rs |
| `film` | Film (log-craft) | Motion-picture film: the stock's colour (Daylight 50 and 250, Tungsten 200 and 500, Portrait 400), exposure, halation round highlights, grain that is strongest in the mid-tones, gate weave, flicker and vignette |
| `crt` | CRT (log-craft) | An old tube monitor: curvature, RGB mask, scan lines, glow, a rolling bar, flicker and a colour cast |
| `transitions` | Transitions (log-craft) | 19 cuts for an adjustment layer over a cut, keyframed Progress 0 to 100: Film Burn, Light Leak, Exposure Flash, VHS Tracking, TV Static, Glitch Blocks (datamosh from the previous frame), Thermal, Whip Pan, Zoom Blur, Iris, Luma Wipe, Pixel Sort, Light Rays, Ripple, Spin, Dip to Black, Dip to White, Slice Glitch and Echo Trail |
| `stylize` | Stylize (log-craft) | 16 looks: Halftone, Dither, Risograph, Chromatic Aberration, Bloom, Posterize, Mosaic, Comic Ink, Bleach Bypass, Teal and Orange, Night Vision, ASCII Blocks, Photocopy, Kaleidoscope, Tilt-Shift and Lens Distortion |
| `camera` | Camera (log-craft) | 7 moves: Handheld (faces), Handheld (screens), Crash Zoom, Whip Pan, Rolling Shutter, Push In and Earthquake |

## Install

```sh
log-craft setup fx
```

It downloads the effects ready-built (Windows x64, Linux x64 and arm64, Apple silicon), checks their SHA-256 and copies
the plug-ins into EffectCraft's `Plug-ins` folder, where they load at start-up.

With no build for your platform, or once you change anything in `fx/`, it builds them instead: it clones ntsc-rs at a
pinned commit into `tools/fx/ntsc-rs`, builds each plug-in for `wasm32-unknown-unknown` into `fx/dist/`, then builds
`logcraft-fx`. It installs a private Rust toolchain if you have none; Windows also needs the Visual Studio C++ Build
Tools. `LOGCRAFT_BUILD_FX=1` always builds. After changing `fx/`, run the Effects builds workflow and commit the
`fxBuilds.json` it prints into `src/setup/`.

## Use

In EffectCraft: Effects & Presets > Stylize > Film, VHS, CRT or Stylize (log-craft); Distort > Camera (log-craft); Transition >
Transitions (log-craft). Or headless: `effectcraft-cli exec effect.plugins.load '{"folder": "fx/dist"}'`.

In a pipe:

```sh
ffmpeg -i in.mp4 -f rawvideo -pix_fmt rgb24 - |
  fx/cli/target/release/logcraft-fx film 1440x1080 24 stock=3 grain=50 halation=60 |
  ffmpeg -f rawvideo -pix_fmt rgb24 -s 1440x1080 -r 24 -i - -c:v libx264 -pix_fmt yuv420p out.mp4
```

A parameter can be keyframed in seconds: `progress=0@2.9,100@3.3`. `logcraft-fx <effect> --params` lists the ids.

## Layout

- `common/`: the WebAssembly ABI glue (`plugin_abi1!`, `plugin_abi2!`), noise, sampling and blur.
- `vhs/`, `film/`, `crt/`, `transitions/`, `stylize/`, `camera/`: one plug-in each; `examples/frame.rs` runs one on a raw frame.
- `cli/`: `logcraft-fx`.
- `film/fit.py`, `film/data/`: how the film stocks' colour was measured (below).

## How the film stocks were made (clean room)

The stock colours come from measurement, not from anyone's code. spektrafilm (GPL-3) is run only as a program: its
`spektrafilm-lut build` command bakes a 3D LUT for a film and print stock, and `film/fit.py` fits log-craft's own
model to that output: a 3x3 matrix, a 33-point curve per channel and a 9-point saturation curve. spektrafilm's source
was never read, and none of its code or LUTs is shipped; only our fitted numbers (`film/src/stocks.rs`) are. The fit
error on natural colours is about 5/255.
