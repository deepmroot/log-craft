//! Transitions (log-craft): an EffectCraft effect plug-in (WebAssembly ABI 2) for an adjustment layer over a cut.
//! Keyframe Progress 0 -> 100 across the cut: the picture below is the outgoing shot before the cut and the incoming
//! one after it, so each mode is a single-input effect that peaks at Progress 50.
//!
//! Modes and where they come from:
//! - Film Burn: ported from gl-transitions' FilmBurn.glsl (Anastasia Dunbar, MIT): the travelling light-leak field.
//! - VHS Tracking: after gl-transitions' VhsTracking.glsl (gre, MIT): rolling snow bands that tear the lines.
//! - TV Static: after gl-transitions' StaticFade.glsl (Ben Lucas, MIT).
//! - Exposure Flash: the trailer flash measured in listeningkit-templates' netflixTrailer (MIT): +1 to +1.8 stops
//!   into 1-2 cream frames.
//! - Glitch Blocks: after listeningkit-templates' make_cut_blend.py (MIT): displacement smear, datamosh blocks from
//!   the previous frame, echo, duotone tint.
//! - Thermal: after listeningkit-templates' thermograph LUTs (MIT): brightness flipped through orange or green heat.
//! - Light Leak: log-craft's own warm leak.
//! - Whip Pan, Zoom Blur, Iris, Luma Wipe, Pixel Sort, Light Rays, Ripple, Spin, Dip to Black or White, Slice Glitch
//!   and Echo Trail: log-craft's own, single-input versions of the classic cuts (each closes into the cut and opens out
//!   of it; Slice Glitch and Echo Trail read the previous frame).
//!   gl-transitions: https://github.com/gl-transitions/gl-transitions. This file: MIT, log-craft.

use logcraft_fx_common::{blur, fbm, luma, plugin_abi2, rand3, sample, smooth, value_noise};

pub const MANIFEST: &str = r#"{
  "api": 1,
  "id": "craft.logcraft.transitions",
  "name": "Transitions (log-craft)",
  "category": "Transition",
  "version": "0.1.0",
  "author": "log-craft; modes after gl-transitions (MIT) and listeningkit-templates (MIT)",
  "description": "Put it on an adjustment layer over a cut and keyframe Progress 0 to 100 across the cut.",
  "params": [
    {"id": "mode", "name": "Mode", "type": "popup", "options": ["Film Burn", "Light Leak", "Exposure Flash", "VHS Tracking", "TV Static", "Glitch Blocks", "Thermal", "Whip Pan", "Zoom Blur", "Iris", "Luma Wipe", "Pixel Sort", "Light Rays", "Ripple", "Spin", "Dip to Black", "Dip to White", "Slice Glitch", "Echo Trail"], "default": 0},
    {"id": "progress", "name": "Progress", "type": "slider", "default": 50, "min": 0, "max": 100, "decimals": 1},
    {"id": "intensity", "name": "Intensity", "type": "slider", "default": 100, "min": 0, "max": 300, "sliderMax": 200, "decimals": 0},
    {"id": "tint", "name": "Tint", "type": "color", "default": [1.0, 0.55, 0.25, 1.0]},
    {"id": "fps", "name": "Frame Rate", "type": "slider", "default": 24, "min": 1, "max": 120, "decimals": 0},
    {"id": "seed", "name": "Seed", "type": "slider", "default": 0, "min": 0, "max": 9999, "decimals": 0}
  ]
}"#;

pub const NPARAMS: usize = 9;

fn bell(p: f32) -> f32 {
    (p * std::f32::consts::PI).sin().max(0.0)
}

/// Straight RGB view of a premultiplied pixel.
fn straight(c: &[f32]) -> [f32; 3] {
    let a = c[3];
    if a > 0.0 { [c[0] / a, c[1] / a, c[2] / a] } else { [0.0; 3] }
}

fn put(c: &mut [f32], rgb: [f32; 3]) {
    let a = c[3].max(if rgb.iter().any(|v| *v > 0.0) { 1.0 } else { 0.0 });
    c[3] = a;
    for i in 0..3 {
        c[i] = rgb[i].max(0.0) * a;
    }
}

/// Film Burn's light field at (u, v) in 0-1 (ported from FilmBurn.glsl's leak loop).
fn burn_field(u: f32, v: f32, prog: f32, seed: f32) -> f32 {
    let rnd = |co: f32| ((co * 24.9898 + seed).sin() * 43758.547).fract().abs();
    let mut f = 0.0;
    for i in 0..13 {
        let i = i as f32;
        f += ((u * rnd(i) * 6.0) + prog * 8.0 + rnd(i + 1.43)).sin() * ((v * rnd(i + 4.4) * 6.0) + prog * 6.0 + rnd(i + 2.4)).sin();
    }
    ((f + 4.0) / 11.0).max(0.0)
}

#[allow(clippy::too_many_arguments)]
pub fn render(px: &mut [f32], prev: &[f32], _next: &[f32], w: usize, h: usize, p: &[f64], time: f64, scale: f64, flags: i32) {
    let n = w * h;
    if n == 0 || px.len() < n * 4 {
        return;
    }
    let mode = p[0].round() as i32;
    let prog = (p[1] / 100.0).clamp(0.0, 1.0) as f32;
    let k = (p[2] / 100.0) as f32;
    let tint = [p[3] as f32, p[4] as f32, p[5] as f32];
    let fps = p[7].max(1.0);
    let seed = p[8].round() as i32;
    let frame = (time * fps).floor() as i32;
    let env = bell(prog) * k;
    if env <= 0.0 {
        return;
    }
    let s = scale.max(0.01) as f32;
    let (fw, fh) = (w as f32, h as f32);

    match mode {
        // Film Burn: the leak field tinted, added over a soft zoomed blur of the picture.
        0 => {
            let mut soft = px.to_vec();
            blur(&mut soft, w, h, (6.0 * env * s).round() as usize, 2);
            for y in 0..h {
                for x in 0..w {
                    let i = (y * w + x) * 4;
                    let f = burn_field(x as f32 / fw, y as f32 / fh, prog, 2.31 + seed as f32);
                    let glow = [(f * 1.0).powf(1.0), (f * 0.7).powf(2.0 - bell(prog)), (f * 0.6).powf(1.3)];
                    let base = straight(&soft[i..i + 4]);
                    let mut c = [0.0; 3];
                    for ch in 0..3 {
                        c[ch] = base[ch] + glow[ch] * env * (0.4 + tint[ch]);
                    }
                    put(&mut px[i..i + 4], c);
                }
            }
        }
        // Light Leak: a warm blob drifting across from the left edge.
        1 => {
            let cx = -0.3 + 1.6 * prog;
            for y in 0..h {
                for x in 0..w {
                    let i = (y * w + x) * 4;
                    let (u, v) = (x as f32 / fw, y as f32 / fh);
                    let wob = fbm(u * 2.0, v * 2.0 + prog, seed, 3);
                    let d = ((u - cx) * 1.4).hypot((v - 0.45) * 0.9) - wob * 0.35;
                    let l = smooth(0.7, 0.0, d) * env;
                    let mut c = straight(&px[i..i + 4]);
                    for ch in 0..3 {
                        c[ch] = c[ch] + l * tint[ch] * 1.2 - c[ch] * c[ch] * l * tint[ch] * 0.2;
                    }
                    put(&mut px[i..i + 4], c);
                }
            }
        }
        // Exposure Flash: exposure climbs (expo-in) to the middle, 1-2 frames of cream at the peak, then settles.
        2 => {
            let ramp = if prog < 0.5 { 2f32.powf(10.0 * (prog / 0.5 - 1.0)) } else { (1.0 - (prog - 0.5) / 0.5).powi(2) };
            let stops = 1.8 * ramp * k;
            let gain = 2f32.powf(stops);
            let cream = [0.949, 0.933, 0.875];
            let at_peak = (prog - 0.5).abs() < 0.04;
            for c4 in px.chunks_exact_mut(4) {
                let c = straight(c4);
                let mut o = [c[0] * gain, c[1] * gain, c[2] * gain];
                for ch in 0..3 {
                    o[ch] = o[ch] / (1.0 + o[ch] * 0.15 * ramp); // soft shoulder so it blooms, not clips flat
                }
                if at_peak {
                    o = [cream[0] * k.min(1.0) + o[0] * (1.0 - k.min(1.0)), cream[1] * k.min(1.0) + o[1] * (1.0 - k.min(1.0)), cream[2] * k.min(1.0) + o[2] * (1.0 - k.min(1.0))];
                }
                put(c4, o);
            }
        }
        // VHS Tracking: snow bands roll down, tearing lines sideways round them, colour smears right.
        3 => {
            let src = px.to_vec();
            let lines = 220.0;
            let band = 0.11;
            let c0 = 1.0 + 1.2 * band - (1.0 + 2.4 * band) * prog;
            for y in 0..h {
                let v = y as f32 / fh;
                let line = (v * lines).floor() as i32;
                let jit = rand3(line, frame, seed) - 0.5;
                let d = 1.0 - smooth(0.0, 1.0, (v - c0).abs() / band + 0.35 * jit);
                let tear = 1.0 - smooth(0.0, 1.0, (v - c0).abs() / (2.5 * band));
                let row = rand3((v * lines * 0.5) as i32, frame + 31, seed) - 0.5;
                let dx = (0.006 * (v * 7.0 + prog * 23.0).sin() + 0.004 * jit) * env + tear * 0.18 * row * env;
                for x in 0..w {
                    let i = (y * w + x) * 4;
                    let sx = x as f32 - dx * fw;
                    let a = straight(&sample(&src, w, h, sx, y as f32));
                    let b = straight(&sample(&src, w, h, sx - 6.0 * s * env, y as f32));
                    let mut c = [a[0], (a[1] + b[1]) * 0.5, b[2]];
                    let snow = if rand3(x as i32 / 2, line * 7 + frame, seed) < d * env * 0.6 { 1.0 } else { 0.0 };
                    for ch in &mut c {
                        *ch = *ch * (1.0 - d * env * 0.5) + snow * 0.9;
                    }
                    put(&mut px[i..i + 4], c);
                }
            }
        }
        // TV Static: a burst of colour noise, densest at the cut.
        4 => {
            let amt = smooth(0.0, 0.6, env).min(1.0);
            let cell = (2.0 * s).max(1.0) as i32;
            for y in 0..h {
                for x in 0..w {
                    let i = (y * w + x) * 4;
                    let (gx, gy) = (x as i32 / cell, y as i32 / cell);
                    let r = rand3(gx, gy, frame * 3 + seed);
                    let g = rand3(gx, gy, frame * 3 + 1 + seed);
                    let b = rand3(gx, gy, frame * 3 + 2 + seed);
                    let c = straight(&px[i..i + 4]);
                    let o = [c[0] + (r * 0.85 - c[0]) * amt, c[1] + (g * 0.85 - c[1]) * amt, c[2] + (b * 0.85 - c[2]) * amt];
                    put(&mut px[i..i + 4], o);
                }
            }
        }
        // Glitch Blocks: rows smeared by the picture's own brightness, datamosh blocks from the previous frame where
        // it moved, an echo and a duotone tint.
        5 => {
            let src = px.to_vec();
            let has_prev = flags & 1 == 1;
            let block = ((24.0 + 40.0 * rand3(frame, 1, seed)) * s).max(4.0) as usize;
            let band_seed = frame / 2;
            for y in 0..h {
                let band = (y as f32 / (12.0 * s).max(2.0)) as i32;
                let smear = if rand3(band, band_seed, seed) < 0.5 * env { (rand3(band, band_seed, seed + 9) - 0.5) * 90.0 * s * env } else { 0.0 };
                for x in 0..w {
                    let i = (y * w + x) * 4;
                    let lum = luma(src[i], src[i + 1], src[i + 2]);
                    let dx = smear + (lum - 0.5) * 24.0 * s * env;
                    let mut c = straight(&sample(&src, w, h, x as f32 - dx, y as f32));
                    if has_prev {
                        let (bx, by) = ((x / block) as i32, (y / block) as i32);
                        let moved = (luma(src[i], src[i + 1], src[i + 2]) - luma(prev[i], prev[i + 1], prev[i + 2])).abs();
                        if rand3(bx, by, frame + seed) < 0.3 * env && moved > 0.02 {
                            c = straight(&prev[i..i + 4]);
                        }
                        let e = straight(&sample(prev, w, h, x as f32 - 14.0 * s, y as f32));
                        for ch in 0..3 {
                            c[ch] = c[ch].max(e[ch] * 0.5 * env);
                        }
                    }
                    let l = luma(c[0], c[1], c[2]);
                    let duo = [l * tint[0] * 1.3, l * tint[1] * 1.3, l * tint[2] * 1.3];
                    let m = 0.45 * env.min(1.0);
                    for ch in 0..3 {
                        c[ch] = c[ch] * (1.0 - m) + duo[ch] * m;
                    }
                    put(&mut px[i..i + 4], c);
                }
            }
        }
        // Thermal: brightness flipped through an orange or a green heat ramp, alternating per frame near the cut.
        6 => {
            let on = env > 0.35;
            if !on {
                return;
            }
            let green = frame.rem_euclid(2) == 1;
            let ramp_o: [[f32; 3]; 5] = [[0.05, 0.0, 0.08], [0.55, 0.05, 0.25], [0.95, 0.35, 0.05], [1.0, 0.8, 0.2], [1.0, 1.0, 0.85]];
            let ramp_g: [[f32; 3]; 5] = [[0.0, 0.05, 0.1], [0.05, 0.35, 0.3], [0.2, 0.8, 0.3], [0.75, 1.0, 0.35], [0.95, 1.0, 0.85]];
            let ramp = if green { &ramp_g } else { &ramp_o };
            for c4 in px.chunks_exact_mut(4) {
                let c = straight(c4);
                let t = (1.0 - luma(c[0], c[1], c[2]).clamp(0.0, 1.0)) * 4.0;
                let j = (t.floor() as usize).min(3);
                let f = t - j as f32;
                let mut o = [0.0; 3];
                for ch in 0..3 {
                    o[ch] = ramp[j][ch] * (1.0 - f) + ramp[j + 1][ch] * f;
                }
                put(c4, o);
            }
            let _ = value_noise(0.0, 0.0, 0);
        }
        // Whip Pan: the picture smears sideways into the cut and out of it.
        7 => {
            let src = px.to_vec();
            let dir = if prog < 0.5 { 1.0 } else { -1.0 };
            let off = dir * env * env * fw * 0.5;
            let bl = env * fw * 0.12;
            for y in 0..h {
                for x in 0..w {
                    let mut acc = [0.0f32; 4];
                    for i in 0..10 {
                        let sx = (x as f32 + off + bl * (i as f32 / 9.0 - 0.5)).rem_euclid(fw);
                        let c = sample(&src, w, h, sx, y as f32);
                        for j in 0..4 {
                            acc[j] += c[j] / 10.0;
                        }
                    }
                    px[(y * w + x) * 4..(y * w + x) * 4 + 4].copy_from_slice(&acc);
                }
            }
        }
        // Zoom Blur: a radial smear from the centre, peaking at the cut.
        8 => {
            let src = px.to_vec();
            let (cx, cy) = (fw / 2.0, fh / 2.0);
            let amt = 0.18 * env;
            for y in 0..h {
                for x in 0..w {
                    let mut acc = [0.0f32; 4];
                    for i in 0..10 {
                        let f = 1.0 - amt * i as f32 / 9.0;
                        let c = sample(&src, w, h, cx + (x as f32 - cx) * f, cy + (y as f32 - cy) * f);
                        for j in 0..4 {
                            acc[j] += c[j] / 10.0;
                        }
                    }
                    let l = 1.0 + 0.6 * env;
                    px[(y * w + x) * 4..(y * w + x) * 4 + 4].copy_from_slice(&[acc[0] * l, acc[1] * l, acc[2] * l, acc[3]]);
                }
            }
        }
        // Iris: a circle closes to black on the cut and opens again.
        9 => {
            let r = (1.0 - env.min(1.0)) * (fw * fw + fh * fh).sqrt() * 0.55;
            for y in 0..h {
                for x in 0..w {
                    let d = ((x as f32 - fw / 2.0).powi(2) + (y as f32 - fh / 2.0).powi(2)).sqrt();
                    let m = smooth(r + 2.0 * s, r - 2.0 * s, d);
                    let i = (y * w + x) * 4;
                    for j in 0..3 {
                        px[i + j] *= m;
                    }
                }
            }
        }
        // Luma Wipe: the darks go first, then everything, then it comes back brightest first.
        10 => {
            for c4 in px.chunks_exact_mut(4) {
                let c = straight(c4);
                let l = luma(c[0], c[1], c[2]).clamp(0.0, 1.0);
                let m = smooth(env - 0.08, env + 0.08, l + (1.0 - env) * 0.0);
                put(c4, [c[0] * m, c[1] * m, c[2] * m]);
            }
        }
        // Pixel Sort: bright runs in each row sorted, streaking the highlights.
        11 => {
            let thr = 1.0 - 0.6 * env.min(1.0);
            for y in 0..h {
                if rand3(y as i32 / (4.0 * s).max(1.0) as i32, frame, seed) > 0.25 + 0.7 * env.min(1.0) {
                    continue;
                }
                let row = y * w * 4;
                let mut x = 0;
                while x < w {
                    let l = |xx: usize| luma(px[row + xx * 4], px[row + xx * 4 + 1], px[row + xx * 4 + 2]);
                    if l(x) < thr {
                        x += 1;
                        continue;
                    }
                    let start = x;
                    while x < w && l(x) >= thr {
                        x += 1;
                    }
                    let mut run: Vec<[f32; 4]> = (start..x).map(|i| [px[row + i * 4], px[row + i * 4 + 1], px[row + i * 4 + 2], px[row + i * 4 + 3]]).collect();
                    run.sort_by(|a, b| luma(a[0], a[1], a[2]).total_cmp(&luma(b[0], b[1], b[2])));
                    for (i, c) in run.into_iter().enumerate() {
                        px[row + (start + i) * 4..row + (start + i) * 4 + 4].copy_from_slice(&c);
                    }
                }
            }
        }
        // Light Rays: god rays streaming out of the brightest point.
        12 => {
            let src = px.to_vec();
            let (mut bx, mut by, mut bl) = (fw / 2.0, fh / 2.0, 0.0);
            for y in (0..h).step_by(8) {
                for x in (0..w).step_by(8) {
                    let i = (y * w + x) * 4;
                    let l = luma(src[i], src[i + 1], src[i + 2]);
                    if l > bl {
                        bl = l;
                        bx = x as f32;
                        by = y as f32;
                    }
                }
            }
            for y in 0..h {
                for x in 0..w {
                    let mut acc = [0.0f32; 3];
                    for i in 0..16 {
                        let f = i as f32 / 16.0 * 0.6;
                        let c = sample(&src, w, h, x as f32 + (bx - x as f32) * f, y as f32 + (by - y as f32) * f);
                        let l = smooth(0.55, 0.95, luma(c[0], c[1], c[2]));
                        for j in 0..3 {
                            acc[j] += c[j] * l / 16.0;
                        }
                    }
                    let i = (y * w + x) * 4;
                    for j in 0..3 {
                        px[i + j] += acc[j] * 1.6 * env * (0.6 + tint[j] * 0.4);
                    }
                }
            }
        }
        // Ripple: rings travelling out from the centre bend the picture.
        13 => {
            let src = px.to_vec();
            let (cx, cy) = (fw / 2.0, fh / 2.0);
            for y in 0..h {
                for x in 0..w {
                    let (dx, dy) = (x as f32 - cx, y as f32 - cy);
                    let d = (dx * dx + dy * dy).sqrt().max(1.0);
                    let wv = (d / (18.0 * s) - prog * 30.0).sin() * 10.0 * s * env;
                    let c = sample(&src, w, h, x as f32 + dx / d * wv, y as f32 + dy / d * wv);
                    px[(y * w + x) * 4..(y * w + x) * 4 + 4].copy_from_slice(&c);
                }
            }
        }
        // Spin: the frame spins and zooms into the cut and back out.
        14 => {
            let src = px.to_vec();
            let a = (prog - 0.5) * std::f32::consts::PI * 0.9 * env;
            let z = 1.0 + 0.6 * env;
            let (ca, sa) = (a.cos(), a.sin());
            let (cx, cy) = (fw / 2.0, fh / 2.0);
            for y in 0..h {
                for x in 0..w {
                    let (u, v) = ((x as f32 - cx) / z, (y as f32 - cy) / z);
                    let c = sample(&src, w, h, cx + u * ca - v * sa, cy + u * sa + v * ca);
                    px[(y * w + x) * 4..(y * w + x) * 4 + 4].copy_from_slice(&c);
                }
            }
        }
        // Dip to Black / White.
        15 | 16 => {
            let target = if mode == 15 { 0.0 } else { 1.0 };
            let m = env.min(1.0);
            for c4 in px.chunks_exact_mut(4) {
                let c = straight(c4);
                put(c4, [c[0] + (target - c[0]) * m, c[1] + (target - c[1]) * m, c[2] + (target - c[2]) * m]);
            }
        }
        // Slice Glitch: horizontal slices torn sideways, some showing the previous frame.
        17 => {
            let src = px.to_vec();
            let band = ((8.0 + 40.0 * rand3(frame, 2, seed)) * s).max(2.0) as usize;
            for y in 0..h {
                let b = (y / band) as i32;
                if rand3(b, frame, seed + 5) > 0.55 * env.min(1.0) + 0.05 {
                    continue;
                }
                let off = (rand3(b, frame, seed + 7) - 0.5) * fw * 0.3 * env;
                let use_prev = flags & 1 == 1 && rand3(b, frame, seed + 9) < 0.4;
                for x in 0..w {
                    let c = sample(if use_prev { prev } else { &src }, w, h, x as f32 - off, y as f32);
                    let i = (y * w + x) * 4;
                    px[i..i + 4].copy_from_slice(&[c[0] * (0.8 + tint[0] * 0.4), c[1], c[2] * (0.8 + tint[2] * 0.4), c[3]]);
                }
            }
        }
        // Echo Trail: the previous frame left behind, offset and fading.
        18 => {
            if flags & 1 == 1 {
                let off = 18.0 * s * env;
                for y in 0..h {
                    for x in 0..w {
                        let e = sample(prev, w, h, x as f32 - off, y as f32 - off * 0.3);
                        let i = (y * w + x) * 4;
                        for j in 0..3 {
                            px[i + j] = px[i + j].max(e[j] * 0.7 * env.min(1.0));
                        }
                    }
                }
            }
        }
        _ => {}
    }
}

plugin_abi2!(MANIFEST, NPARAMS, render);
