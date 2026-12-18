//! Camera (log-craft): an EffectCraft effect plug-in (WebAssembly ABI 1) that moves the frame like a camera operator:
//! handheld shake, crash zoom, whip pan, rolling-shutter wobble, slow push-in, and an earthquake. The handheld numbers
//! are listeningkit-templates' measurements of The Big Short (MIT): faces about 6 px at 1.7 Hz with 0.2 degrees of
//! wobble; screens 14 px at 2.2 Hz. Three sine waves per axis at rates that never line up, so it never loops.
//! Written for log-craft (MIT).

use logcraft_fx_common::{plugin_abi1, sample};

pub const MANIFEST: &str = r#"{
  "api": 1,
  "id": "craft.logcraft.camera",
  "name": "Camera (log-craft)",
  "category": "Distort",
  "version": "0.1.0",
  "author": "log-craft; handheld profile measured in listeningkit-templates (MIT)",
  "description": "A camera operator: handheld shake, crash zoom, whip pan, rolling shutter, push-in, earthquake.",
  "params": [
    {"id": "mode", "name": "Move", "type": "popup", "options": ["Handheld (faces)", "Handheld (screens)", "Crash Zoom", "Whip Pan", "Rolling Shutter", "Push In", "Earthquake"], "default": 0},
    {"id": "amount", "name": "Amount", "type": "slider", "default": 100, "min": 0, "max": 400, "sliderMax": 200, "decimals": 0},
    {"id": "progress", "name": "Progress (zoom, whip)", "type": "slider", "default": 50, "min": 0, "max": 100, "decimals": 1},
    {"id": "seed", "name": "Seed", "type": "slider", "default": 0, "min": 0, "max": 9999, "decimals": 0}
  ]
}"#;
pub const NPARAMS: usize = 4;

fn wave(t: f32, hz: f32, seed: f32) -> f32 {
    // three incommensurate sines: no visible loop
    let a = (t * hz * 6.2832 + seed).sin();
    let b = (t * hz * 2.718 * 6.2832 + seed * 1.7).sin() * 0.45;
    let c = (t * hz * 0.414 * 6.2832 + seed * 2.3).sin() * 0.6;
    (a + b + c) / 2.05
}

/// Resample the frame through an inverse transform: for each output pixel, where to read from.
fn warp(px: &mut [f32], w: usize, h: usize, f: impl Fn(f32, f32) -> (f32, f32)) {
    let src = px.to_vec();
    for y in 0..h {
        for x in 0..w {
            let (sx, sy) = f(x as f32, y as f32);
            let s = sample(&src, w, h, sx, sy);
            px[(y * w + x) * 4..(y * w + x) * 4 + 4].copy_from_slice(&s);
        }
    }
}

pub fn render(px: &mut [f32], w: usize, h: usize, p: &[f64], time: f64, scale: f64) {
    if w == 0 || h == 0 || px.len() < w * h * 4 {
        return;
    }
    let mode = p[0].round() as i32;
    let k = (p[1] / 100.0) as f32;
    let prog = (p[2] / 100.0).clamp(0.0, 1.0) as f32;
    let seed = p[3] as f32;
    let t = time as f32;
    let s = scale as f32;
    let (cx, cy) = (w as f32 / 2.0, h as f32 / 2.0);
    // zoom past the edges a little so a moving frame never shows a border
    let cover = |amp: f32| 1.0 + 2.2 * amp / (w.min(h) as f32);
    match mode {
        0 | 1 => {
            let (amp, hz, rot) = if mode == 0 { (6.0, 1.7, 0.2) } else { (14.0, 2.2, 0.6) };
            let amp = amp * k * s;
            let dx = wave(t, hz, seed) * amp;
            let dy = wave(t, hz * 0.83, seed + 4.0) * amp * 0.8;
            let a = (wave(t, hz * 0.6, seed + 9.0) * rot * k).to_radians();
            let z = cover(amp) * (1.0 + 0.012 * k * t.min(10.0) / 10.0);
            let (ca, sa) = (a.cos(), a.sin());
            warp(px, w, h, |x, y| {
                let (u, v) = ((x - cx) / z, (y - cy) / z);
                (cx + u * ca - v * sa - dx, cy + u * sa + v * ca - dy)
            });
        }
        2 => {
            // crash zoom: punches in fast (expo-out) and settles, with a radial smear at the peak
            let e = 1.0 - (1.0 - prog).powi(3);
            let z = 1.0 + 0.9 * k * e;
            let smear = (prog * std::f32::consts::PI).sin() * 0.06 * k;
            let src = px.to_vec();
            for y in 0..h {
                for x in 0..w {
                    let (u, v) = ((x as f32 - cx) / z, (y as f32 - cy) / z);
                    let mut acc = [0.0f32; 4];
                    for i in 0..6 {
                        let f = 1.0 - smear * i as f32 / 6.0;
                        let c = sample(&src, w, h, cx + u * f, cy + v * f);
                        for j in 0..4 {
                            acc[j] += c[j] / 6.0;
                        }
                    }
                    px[(y * w + x) * 4..(y * w + x) * 4 + 4].copy_from_slice(&acc);
                }
            }
        }
        3 => {
            // whip pan: the frame slides off sideways with heavy horizontal motion blur, peaking mid-way
            let off = (prog - 0.5) * 2.0 * w as f32 * 0.6 * k;
            let blur = (prog * std::f32::consts::PI).sin() * w as f32 * 0.08 * k;
            let src = px.to_vec();
            for y in 0..h {
                for x in 0..w {
                    let mut acc = [0.0f32; 4];
                    for i in 0..12 {
                        let sx = (x as f32 + off + blur * (i as f32 / 11.0 - 0.5)).rem_euclid(w as f32);
                        let c = sample(&src, w, h, sx, y as f32);
                        for j in 0..4 {
                            acc[j] += c[j] / 12.0;
                        }
                    }
                    px[(y * w + x) * 4..(y * w + x) * 4 + 4].copy_from_slice(&acc);
                }
            }
        }
        4 => {
            // rolling shutter: each row shifts with a delay, a jelly wobble
            let amp = 10.0 * k * s;
            warp(px, w, h, |x, y| {
                let row_t = t + y / h as f32 * 0.04;
                (x + wave(row_t, 5.0, seed) * amp, y)
            });
        }
        5 => {
            // slow push-in: 1.2 % a second toward the centre, as on the faces
            let z = 1.0 + 0.012 * k * t;
            warp(px, w, h, |x, y| (cx + (x - cx) / z, cy + (y - cy) / z));
        }
        6 => {
            let amp = 22.0 * k * s;
            let dx = wave(t, 9.0, seed) * amp;
            let dy = wave(t, 11.0, seed + 3.0) * amp;
            let z = cover(amp);
            warp(px, w, h, |x, y| (cx + (x - cx) / z - dx, cy + (y - cy) / z - dy));
        }
        _ => {}
    }
}

plugin_abi1!(MANIFEST, NPARAMS, render);
