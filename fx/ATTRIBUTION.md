# Attribution

| Part | Comes from | Author | Licence |
| --- | --- | --- | --- |
| `vhs` (whole effect) | [ntsc-rs](https://github.com/ntsc-rs/ntsc-rs), used as a library at a pinned commit (`54c6e8e`), not copied in | valadaptive and contributors | MIT OR ISC OR Apache-2.0 |
| `transitions`: Film Burn | ported from gl-transitions `FilmBurn.glsl` | Anastasia Dunbar | MIT |
| `transitions`: VHS Tracking | written after gl-transitions `VhsTracking.glsl` | gre | MIT |
| `transitions`: TV Static | written after gl-transitions `StaticFade.glsl` | Ben Lucas | MIT |
| `transitions`: Exposure Flash | the numbers measured in listeningkit-templates `video/netflixTrailer` | ListeningKit (Matt) | MIT |
| `transitions`: Glitch Blocks | after listeningkit-templates `textAnimations/assets/make_cut_blend.py` | ListeningKit (Matt) | MIT |
| `transitions`: Thermal | after listeningkit-templates' thermograph LUTs (`make_thermograph_luts.py`) | ListeningKit (Matt) | MIT |
| `film` stock colours | our own fit (`film/fit.py`) to the output of spektrafilm, run as a black box; no source read, nothing of it shipped | log-craft | MIT |
| `film` halation, grain, weave, flicker; `crt`; `common`; `cli` | written for log-craft | log-craft | MIT |

gl-transitions: https://github.com/gl-transitions/gl-transitions (MIT, Copyright (c) 2017-present gl-transitions
contributors). listeningkit-templates: https://github.com/matthewdonsemail-lab/listeningkit-templates (MIT).
