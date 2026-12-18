//! Stylize (log-craft): an EffectCraft effect plug-in (WebAssembly ABI 1) with sixteen looks in one effect, each a
//! mode with the same few controls (Amount, Size, two colours, Seed). Written from scratch for log-craft (MIT).

use logcraft_fx_common::{blur, fbm, luma, plugin_abi1, rand3, sample, smooth};

pub const MANIFEST: &str = r#"{
  "api": 1,
  "id": "craft.logcraft.stylize",
  "name": "Stylize (log-craft)",
  "category": "Stylize",
  "version": "0.1.0",
  "author": "log-craft",
  "description": "Sixteen looks: halftone, dither, risograph, chromatic aberration, bloom, posterize, mosaic, comic ink, bleach bypass, teal and orange, night vision, ASCII blocks, photocopy, kaleidoscope, tilt-shift, lens distortion.",
  "params": [
    {"id": "mode", "name": "Look", "type": "popup", "options": ["Halftone", "Dither", "Risograph", "Chromatic Aberration", "Bloom", "Posterize", "Mosaic", "Comic Ink", "Bleach Bypass", "Teal and Orange", "Night Vision", "ASCII Blocks", "Photocopy", "Kaleidoscope", "Tilt-Shift", "Lens Distortion"], "default": 0},
    {"id": "amount", "name": "Amount", "type": "slider", "default": 100, "min": 0, "max": 200, "decimals": 0},
    {"id": "size", "name": "Size", "type": "slider", "default": 8, "min": 1, "max": 64, "decimals": 1},
    {"id": "ink", "name": "Ink", "type": "color", "default": [0.06, 0.12, 0.32, 1.0]},
    {"id": "paper", "name": "Paper", "type": "color", "default": [0.96, 0.94, 0.88, 1.0]},
    {"id": "seed", "name": "Seed", "type": "slider", "default": 0, "min": 0, "max": 9999, "decimals": 0},
    {"id": "fps", "name": "Frame Rate", "type": "slider", "default": 24, "min": 1, "max": 120, "decimals": 0}
  ]
}"#;
pub const NPARAMS: usize = 13;

const BAYER: [[f32; 4]; 4] = [[0.0, 8.0, 2.0, 10.0], [12.0, 4.0, 14.0, 6.0], [3.0, 11.0, 1.0, 9.0], [15.0, 7.0, 13.0, 5.0]];

fn st(c: &[f32]) -> [f32; 3] {
    let a = c[3];
    if a > 0.0 { [c[0] / a, c[1] / a, c[2] / a] } else { [0.0; 3] }
}
fn put(c: &mut [f32], v: [f32; 3]) {
    let a = c[3];
    for i in 0..3 {
        c[i] = v[i].max(0.0) * a;
    }
}
fn mix(a: [f32; 3], b: [f32; 3], t: f32) -> [f32; 3] {
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

pub fn render(px: &mut [f32], w: usize, h: usize, p: &[f64], time: f64, scale: f64) {
    let n = w * h;
    if n == 0 || px.len() < n * 4 {
        return;
    }
    let mode = p[0].round() as i32;
    let k = (p[1] / 100.0) as f32;
    let size = (p[2] * scale).max(1.0) as f32;
    let ink = [p[3] as f32, p[4] as f32, p[5] as f32];
    let paper = [p[7] as f32, p[8] as f32, p[9] as f32];
    let seed = p[11].round() as i32;
    let frame = (time * p[12].max(1.0)).floor() as i32;
    let src = px.to_vec();
    let (fw, fh) = (w as f32, h as f32);
    let get = |x: usize, y: usize| st(&src[(y * w + x) * 4..(y * w + x) * 4 + 4]);

    match mode {
        // Halftone: ink dots on paper, dot size from darkness, on a 45-degree screen.
        0 => {
            let (s, c) = (std::f32::consts::FRAC_1_SQRT_2, std::f32::consts::FRAC_1_SQRT_2);
            for y in 0..h {
                for x in 0..w {
                    let (u, v) = ((x as f32 * c - y as f32 * s) / size, (x as f32 * s + y as f32 * c) / size);
                    let (cu, cv) = (u.floor() + 0.5, v.floor() + 0.5);
                    let (sx, sy) = ((cu * c + cv * s) * size, (-cu * s + cv * c) * size);
                    let o = st(&sample(&src, w, h, sx, sy));
                    let dark = 1.0 - luma(o[0], o[1], o[2]).clamp(0.0, 1.0);
                    let d = ((u - cu).powi(2) + (v - cv).powi(2)).sqrt();
                    let r = dark.sqrt() * 0.62;
                    let on = 1.0 - smooth(r - 0.06, r + 0.06, d);
                    let out = mix(paper, ink, on);
                    put(&mut px[(y * w + x) * 4..(y * w + x) * 4 + 4], mix(get(x, y), out, k.min(1.0)));
                }
            }
        }
        // Dither: ordered (Bayer 4x4) two-colour dither in big pixels.
        1 => {
            for y in 0..h {
                for x in 0..w {
                    let (cx, cy) = ((x as f32 / size).floor(), (y as f32 / size).floor());
                    let o = st(&sample(&src, w, h, (cx + 0.5) * size, (cy + 0.5) * size));
                    let l = luma(o[0], o[1], o[2]);
                    let t = (BAYER[(cy as usize) % 4][(cx as usize) % 4] + 0.5) / 16.0;
                    let out = if l > t { paper } else { ink };
                    put(&mut px[(y * w + x) * 4..(y * w + x) * 4 + 4], mix(get(x, y), out, k.min(1.0)));
                }
            }
        }
        // Risograph: two inks, slightly misregistered, with paper grain.
        2 => {
            let off = size * 0.35;
            for y in 0..h {
                for x in 0..w {
                    let a = st(&sample(&src, w, h, x as f32 - off, y as f32));
                    let b = st(&sample(&src, w, h, x as f32 + off, y as f32 + off * 0.5));
                    let l1 = 1.0 - luma(a[0], a[1], a[2]);
                    let l2 = 1.0 - luma(b[0], b[1], b[2]);
                    let g = rand3(x as i32, y as i32, seed) * 0.25;
                    let c1 = (l1 * 1.1 - g).clamp(0.0, 1.0);
                    let c2 = (l2 * 0.8 - g).clamp(0.0, 1.0);
                    let mut out = paper;
                    for i in 0..3 {
                        out[i] *= 1.0 - c1 * (1.0 - ink[i]);
                        out[i] *= 1.0 - c2 * (1.0 - [0.95, 0.35, 0.55][i]);
                    }
                    put(&mut px[(y * w + x) * 4..(y * w + x) * 4 + 4], mix(get(x, y), out, k.min(1.0)));
                }
            }
        }
        // Chromatic aberration: red and blue pushed apart from the centre.
        3 => {
            let amt = size * k * 0.6;
            for y in 0..h {
                for x in 0..w {
                    let (dx, dy) = ((x as f32 - fw / 2.0) / fw, (y as f32 - fh / 2.0) / fh);
                    let r = st(&sample(&src, w, h, x as f32 + dx * amt * 2.0, y as f32 + dy * amt * 2.0));
                    let g = get(x, y);
                    let b = st(&sample(&src, w, h, x as f32 - dx * amt * 2.0, y as f32 - dy * amt * 2.0));
                    put(&mut px[(y * w + x) * 4..(y * w + x) * 4 + 4], [r[0], g[1], b[2]]);
                }
            }
        }
        // Bloom: bright parts blurred and added back.
        4 => {
            let mut b = vec![0.0f32; n * 4];
            for (o, c) in b.chunks_exact_mut(4).zip(src.chunks_exact(4)) {
                let s = st(c);
                let l = luma(s[0], s[1], s[2]);
                let m = smooth(0.6, 0.95, l);
                o[0] = s[0] * m;
                o[1] = s[1] * m;
                o[2] = s[2] * m;
                o[3] = 1.0;
            }
            blur(&mut b, w, h, (size * 2.0) as usize, 3);
            for (c, g) in px.chunks_exact_mut(4).zip(b.chunks_exact(4)) {
                let s = st(c);
                put(c, [s[0] + g[0] * k, s[1] + g[1] * k, s[2] + g[2] * k]);
            }
        }
        // Posterize: a few flat levels per channel.
        5 => {
            let lv = (2.0 + 14.0 / size.max(1.0)).round().max(2.0);
            for c in px.chunks_exact_mut(4) {
                let s = st(c);
                let q = s.map(|v| (v.clamp(0.0, 1.0) * (lv - 1.0)).round() / (lv - 1.0));
                put(c, mix(s, q, k.min(1.0)));
            }
        }
        // Mosaic: square pixels.
        6 => {
            for y in 0..h {
                for x in 0..w {
                    let (cx, cy) = (((x as f32 / size).floor() + 0.5) * size, ((y as f32 / size).floor() + 0.5) * size);
                    let o = st(&sample(&src, w, h, cx, cy));
                    put(&mut px[(y * w + x) * 4..(y * w + x) * 4 + 4], mix(get(x, y), o, k.min(1.0)));
                }
            }
        }
        // Comic ink: flat posterized colour with black edges.
        7 => {
            let mut soft = src.clone();
            blur(&mut soft, w, h, 1, 2);
            for y in 1..h - 1 {
                for x in 1..w - 1 {
                    let l = |xx: usize, yy: usize| {
                        let i = (yy * w + xx) * 4;
                        luma(soft[i], soft[i + 1], soft[i + 2])
                    };
                    let gx = l(x + 1, y) - l(x - 1, y);
                    let gy = l(x, y + 1) - l(x, y - 1);
                    let e = smooth(0.06, 0.18 / k.max(0.2), (gx * gx + gy * gy).sqrt());
                    let s = get(x, y);
                    let q = s.map(|v| (v.clamp(0.0, 1.0) * 4.0).round() / 4.0);
                    put(&mut px[(y * w + x) * 4..(y * w + x) * 4 + 4], mix(q, [0.03, 0.03, 0.04], e));
                }
            }
        }
        // Bleach bypass: silver left in: less colour, more contrast.
        8 => {
            for c in px.chunks_exact_mut(4) {
                let s = st(c);
                let l = luma(s[0], s[1], s[2]);
                let bw = [l, l, l];
                let mut o = mix(s, bw, 0.6 * k.min(1.0));
                for v in &mut o {
                    let t = v.clamp(0.0, 1.0);
                    *v = t + (t * t * (3.0 - 2.0 * t) - t) * 0.8 * k.min(1.0);
                }
                put(c, o);
            }
        }
        // Teal and orange: shadows to teal, skin and highlights to orange.
        9 => {
            for c in px.chunks_exact_mut(4) {
                let s = st(c);
                let l = luma(s[0], s[1], s[2]).clamp(0.0, 1.0);
                let tint = mix([0.0, 0.35, 0.42], [1.0, 0.62, 0.32], smooth(0.2, 0.8, l));
                let graded = [s[0] * 0.6 + tint[0] * l * 0.6, s[1] * 0.6 + tint[1] * l * 0.55 + tint[1] * (1.0 - l) * 0.1, s[2] * 0.6 + tint[2] * l * 0.5 + tint[2] * (1.0 - l) * 0.14];
                put(c, mix(s, graded, (0.7 * k).min(1.0)));
            }
        }
        // Night vision: green phosphor, noise, a round vignette.
        10 => {
            for y in 0..h {
                for x in 0..w {
                    let s = get(x, y);
                    let l = (luma(s[0], s[1], s[2]) * 1.6).clamp(0.0, 1.0) + (rand3(x as i32, y as i32, frame + seed) - 0.5) * 0.18;
                    let d = (((x as f32 - fw / 2.0) / fh).powi(2) + ((y as f32 - fh / 2.0) / fh).powi(2)).sqrt();
                    let v = smooth(0.62, 0.45, d);
                    let o = [l * 0.25 * v, l * 1.0 * v, l * 0.3 * v];
                    put(&mut px[(y * w + x) * 4..(y * w + x) * 4 + 4], mix(s, o, k.min(1.0)));
                }
            }
        }
        // ASCII blocks: each cell becomes one of five shaded block shapes.
        11 => {
            let cell = size.max(4.0);
            for y in 0..h {
                for x in 0..w {
                    let (cx, cy) = ((x as f32 / cell).floor(), (y as f32 / cell).floor());
                    let o = st(&sample(&src, w, h, (cx + 0.5) * cell, (cy + 0.5) * cell));
                    let l = luma(o[0], o[1], o[2]).clamp(0.0, 1.0);
                    let (u, v) = ((x as f32 / cell).fract(), (y as f32 / cell).fract());
                    let glyph = (l * 5.0).floor() as i32;
                    let on = match glyph {
                        0 => false,
                        1 => (u - 0.5).abs() < 0.12 && (v - 0.5).abs() < 0.12,
                        2 => (v - 0.5).abs() < 0.12 || (u - 0.5).abs() < 0.08,
                        3 => ((u + v) * 3.0).fract() < 0.5,
                        _ => u > 0.1 && u < 0.9 && v > 0.1 && v < 0.9,
                    };
                    let out = if on { mix(ink, o, 0.4) } else { [0.02, 0.02, 0.03] };
                    put(&mut px[(y * w + x) * 4..(y * w + x) * 4 + 4], mix(get(x, y), out, k.min(1.0)));
                }
            }
        }
        // Photocopy: hard black-and-white, toner speckle, dark edges.
        12 => {
            for y in 0..h {
                for x in 0..w {
                    let s = get(x, y);
                    let l = luma(s[0], s[1], s[2]);
                    let t = 0.5 + (fbm(x as f32 / 40.0, y as f32 / 40.0, seed + frame, 3) - 0.5) * 0.25;
                    let speck = rand3(x as i32, y as i32, seed + frame) < 0.012;
                    let edge = smooth(0.42, 0.5, ((x as f32 / fw - 0.5).abs()).max((y as f32 / fh - 0.5).abs()));
                    let mut v = if l > t { 0.95 } else { 0.06 };
                    if speck {
                        v = 1.0 - v;
                    }
                    v *= 1.0 - edge * 0.8;
                    put(&mut px[(y * w + x) * 4..(y * w + x) * 4 + 4], mix(s, [v, v, v * 0.97], k.min(1.0)));
                }
            }
        }
        // Kaleidoscope: the frame folded into mirrored wedges round the centre.
        13 => {
            let seg = (2.0 + size / 4.0).round().max(2.0);
            let wedge = std::f32::consts::PI * 2.0 / seg;
            for y in 0..h {
                for x in 0..w {
                    let (dx, dy) = (x as f32 - fw / 2.0, y as f32 - fh / 2.0);
                    let r = (dx * dx + dy * dy).sqrt();
                    let mut a = dy.atan2(dx).rem_euclid(wedge);
                    if a > wedge / 2.0 {
                        a = wedge - a;
                    }
                    let o = st(&sample(&src, w, h, fw / 2.0 + r * a.cos(), fh / 2.0 + r * a.sin()));
                    put(&mut px[(y * w + x) * 4..(y * w + x) * 4 + 4], mix(get(x, y), o, k.min(1.0)));
                }
            }
        }
        // Tilt-shift: a sharp band in the middle, blur growing above and below, a little more saturation.
        14 => {
            let mut b = src.clone();
            blur(&mut b, w, h, (size * 1.5) as usize, 3);
            for y in 0..h {
                let m = smooth(0.12, 0.38, ((y as f32 / fh) - 0.55).abs()) * k.min(1.0);
                for x in 0..w {
                    let i = (y * w + x) * 4;
                    let s = get(x, y);
                    let bb = st(&b[i..i + 4]);
                    let o = mix(s, bb, m);
                    let l = luma(o[0], o[1], o[2]);
                    put(&mut px[i..i + 4], [l + (o[0] - l) * 1.25, l + (o[1] - l) * 1.25, l + (o[2] - l) * 1.25]);
                }
            }
        }
        // Lens distortion: barrel bend, a little fringing and a vignette.
        15 => {
            let bend = 0.18 * k;
            for y in 0..h {
                for x in 0..w {
                    let (u, v) = (x as f32 / fw * 2.0 - 1.0, y as f32 / fh * 2.0 - 1.0);
                    let r2 = u * u + v * v;
                    let f = 1.0 - bend * r2 * 0.5;
                    let sample_at = |ff: f32| st(&sample(&src, w, h, (u * ff + 1.0) * 0.5 * fw, (v * ff + 1.0) * 0.5 * fh));
                    let r = sample_at(f * 1.004)[0];
                    let g = sample_at(f)[1];
                    let b = sample_at(f * 0.996)[2];
                    let vig = 1.0 - 0.45 * k.min(1.0) * smooth(0.4, 1.6, r2);
                    put(&mut px[(y * w + x) * 4..(y * w + x) * 4 + 4], [r * vig, g * vig, b * vig]);
                }
            }
        }
        _ => {}
    }
}

plugin_abi1!(MANIFEST, NPARAMS, render);
