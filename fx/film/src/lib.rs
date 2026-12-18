//! Film (log-craft): an EffectCraft effect plug-in (WebAssembly ABI 1) that makes a frame look shot on motion-picture
//! film and printed: the stock's colour (our matrix + curves + saturation model, `fit.py`), exposure, halation (the
//! red-orange glow film gets round bright highlights), grain that is strongest in the mid-tones and changes every
//! frame, gate weave, flicker and a soft vignette. Written for log-craft (MIT).

mod stocks;

use logcraft_fx_common::{blur, fbm, luma, plugin_abi1, rand3, sample, smooth};
use stocks::STOCKS;

pub const MANIFEST: &str = r#"{
  "api": 1,
  "id": "craft.logcraft.film",
  "name": "Film (log-craft)",
  "category": "Stylize",
  "version": "0.1.0",
  "author": "log-craft",
  "description": "Motion-picture film: stock colour, halation, grain, gate weave, flicker and vignette.",
  "params": [
    {"id": "stock", "name": "Stock", "type": "popup", "options": ["Daylight 50", "Daylight 250", "Tungsten 200", "Tungsten 500", "Portrait 400", "None"], "default": 1},
    {"id": "strength", "name": "Colour Strength", "type": "slider", "default": 100, "min": 0, "max": 100, "decimals": 0},
    {"id": "exposure", "name": "Exposure (stops)", "type": "slider", "default": 0, "min": -4, "max": 4, "decimals": 2},
    {"id": "halation", "name": "Halation", "type": "slider", "default": 40, "min": 0, "max": 200, "sliderMax": 100, "decimals": 0},
    {"id": "halRadius", "name": "Halation Radius", "type": "slider", "default": 12, "min": 1, "max": 80, "decimals": 0},
    {"id": "halThreshold", "name": "Halation Threshold", "type": "slider", "default": 70, "min": 0, "max": 100, "decimals": 0},
    {"id": "grain", "name": "Grain", "type": "slider", "default": 35, "min": 0, "max": 200, "sliderMax": 100, "decimals": 0},
    {"id": "grainSize", "name": "Grain Size", "type": "slider", "default": 1.4, "min": 0.5, "max": 6, "decimals": 2},
    {"id": "weave", "name": "Gate Weave (px)", "type": "slider", "default": 1.2, "min": 0, "max": 12, "decimals": 1},
    {"id": "flicker", "name": "Flicker", "type": "slider", "default": 15, "min": 0, "max": 100, "decimals": 0},
    {"id": "vignette", "name": "Vignette", "type": "slider", "default": 25, "min": 0, "max": 100, "decimals": 0},
    {"id": "fps", "name": "Frame Rate", "type": "slider", "default": 24, "min": 1, "max": 120, "decimals": 0},
    {"id": "seed", "name": "Seed", "type": "slider", "default": 0, "min": 0, "max": 9999, "decimals": 0}
  ]
}"#;

pub const NPARAMS: usize = 13;
const LUMA_W: [f32; 3] = [0.2126, 0.7152, 0.0722];

fn interp(table: &[f32], x: f32) -> f32 {
    let n = table.len() - 1;
    let t = x.clamp(0.0, 1.0) * n as f32;
    let i = (t.floor() as usize).min(n - 1);
    let f = t - i as f32;
    table[i] * (1.0 - f) + table[i + 1] * f
}

fn stock_colour(stock: usize, rgb: [f32; 3]) -> [f32; 3] {
    let s = &STOCKS[stock];
    let mut c = [0.0; 3];
    for i in 0..3 {
        let t = s.matrix[i][0] * rgb[0] + s.matrix[i][1] * rgb[1] + s.matrix[i][2] * rgb[2];
        c[i] = interp(&s.curves[i], t);
    }
    let y = c[0] * LUMA_W[0] + c[1] * LUMA_W[1] + c[2] * LUMA_W[2];
    let k = interp(&s.saturation, y);
    [y + k * (c[0] - y), y + k * (c[1] - y), y + k * (c[2] - y)]
}

/// Runs the effect on premultiplied RGBA `f32` pixels in place.
pub fn render(px: &mut [f32], w: usize, h: usize, p: &[f64], time: f64, scale: f64) {
    let n = w * h;
    if n == 0 || px.len() < n * 4 {
        return;
    }
    let stock = p[0].round() as usize;
    let strength = (p[1] / 100.0) as f32;
    let gain = 2f32.powf(p[2] as f32);
    let hal = (p[3] / 100.0) as f32;
    let hal_r = ((p[4] * scale).round() as usize).max(1);
    let hal_t = (p[5] / 100.0) as f32;
    let grain = (p[6] / 100.0) as f32;
    let gsize = (p[7] * scale).max(0.3) as f32;
    let weave = (p[8] * scale) as f32;
    let flicker = (p[9] / 100.0) as f32;
    let vig = (p[10] / 100.0) as f32;
    let fps = p[11].max(1.0);
    let seed = p[12].round() as i32;
    let frame = (time * fps).floor() as i32;
    let fr = frame.wrapping_mul(131).wrapping_add(seed);

    // Gate weave: the whole frame drifts a little, slowly, the way film moves in the gate.
    if weave > 0.0 {
        let wx = (fbm(frame as f32 * 0.21, 3.1, seed, 3) - 0.5) * 2.0 * weave;
        let wy = (fbm(7.7, frame as f32 * 0.17, seed, 3) - 0.5) * 2.0 * weave * 0.6;
        let src = px.to_vec();
        for y in 0..h {
            for x in 0..w {
                let s = sample(&src, w, h, x as f32 - wx, y as f32 - wy);
                px[(y * w + x) * 4..(y * w + x) * 4 + 4].copy_from_slice(&s);
            }
        }
    }

    // Straight colour with exposure.
    let alpha: Vec<f32> = px.chunks_exact(4).map(|c| c[3]).collect();
    for c in px.chunks_exact_mut(4) {
        let a = c[3];
        for v in &mut c[..3] {
            *v = if a > 0.0 { *v / a * gain } else { 0.0 };
        }
    }

    // Halation: highlights above the threshold, blurred, added back tinted red-orange (the light that scatters off
    // the film base comes back through the red layer first).
    if hal > 0.0 {
        let mut glow = vec![0.0f32; n * 4];
        for (g, c) in glow.chunks_exact_mut(4).zip(px.chunks_exact(4)) {
            let y = luma(c[0], c[1], c[2]);
            let k = smooth(hal_t, hal_t + 0.25, y);
            g[0] = y * k;
        }
        blur(&mut glow, w, h, hal_r, 3);
        for (c, g) in px.chunks_exact_mut(4).zip(glow.chunks_exact(4)) {
            let v = g[0] * hal;
            c[0] += v * 1.0;
            c[1] += v * 0.32;
            c[2] += v * 0.08;
        }
    }

    // Stock colour, flicker, vignette, grain.
    let flick = 1.0 + (rand3(frame, seed, 11) - 0.5) * 0.12 * flicker;
    let (cx, cy) = (w as f32 * 0.5, h as f32 * 0.5);
    let rmax = (cx * cx + cy * cy).sqrt();
    for y in 0..h {
        for x in 0..w {
            let i = (y * w + x) * 4;
            let rgb = [px[i].clamp(0.0, 1.0), px[i + 1].clamp(0.0, 1.0), px[i + 2].clamp(0.0, 1.0)];
            let mut c = if stock < STOCKS.len() && strength > 0.0 {
                let f = stock_colour(stock, rgb);
                [rgb[0] + (f[0] - rgb[0]) * strength, rgb[1] + (f[1] - rgb[1]) * strength, rgb[2] + (f[2] - rgb[2]) * strength]
            } else {
                rgb
            };
            let dx = (x as f32 - cx) / rmax;
            let dy = (y as f32 - cy) / rmax;
            let v = 1.0 - vig * smooth(0.35, 1.05, (dx * dx + dy * dy).sqrt() * 1.25);
            for ch in &mut c {
                *ch *= flick * v;
            }
            if grain > 0.0 {
                // Grain is a clump of noise, strongest in the mid-tones, a little different per dye layer.
                let yl = luma(c[0], c[1], c[2]).clamp(0.0, 1.0);
                let amt = grain * 0.16 * (4.0 * yl * (1.0 - yl)).max(0.15);
                let gx = x as f32 / gsize;
                let gy = y as f32 / gsize;
                let base = fbm(gx, gy, fr, 2) - 0.5;
                for (k, ch) in c.iter_mut().enumerate() {
                    let own = fbm(gx * 1.3, gy * 1.3, fr.wrapping_add(17 * (k as i32 + 1)), 1) - 0.5;
                    *ch += (base * 0.7 + own * 0.3) * amt * 2.0;
                }
            }
            let a = alpha[y * w + x];
            for k in 0..3 {
                px[i + k] = c[k].clamp(0.0, 4.0) * a;
            }
        }
    }
}

plugin_abi1!(MANIFEST, NPARAMS, render);
