//! CRT (log-craft): an EffectCraft effect plug-in (WebAssembly ABI 1) that shows the frame on an old tube monitor:
//! barrel curvature, an RGB aperture mask, scan lines that thin in the darks, glow (bloom) round bright parts, a
//! slow rolling bar and flicker, a colour cast and a dark rounded bezel. Written from scratch for log-craft (MIT).

use logcraft_fx_common::{blur, luma, plugin_abi1, rand3, sample, smooth};

pub const MANIFEST: &str = r#"{
  "api": 1,
  "id": "craft.logcraft.crt",
  "name": "CRT (log-craft)",
  "category": "Stylize",
  "version": "0.1.0",
  "author": "log-craft",
  "description": "An old tube monitor: curvature, RGB mask, scan lines, glow, rolling bar, flicker and a colour cast.",
  "params": [
    {"id": "curve", "name": "Curvature", "type": "slider", "default": 15, "min": 0, "max": 100, "decimals": 0},
    {"id": "mask", "name": "RGB Mask", "type": "slider", "default": 45, "min": 0, "max": 100, "decimals": 0},
    {"id": "maskSize", "name": "Mask Size (px)", "type": "slider", "default": 3, "min": 1, "max": 12, "decimals": 1},
    {"id": "scan", "name": "Scan Lines", "type": "slider", "default": 55, "min": 0, "max": 100, "decimals": 0},
    {"id": "lines", "name": "Lines", "type": "slider", "default": 360, "min": 60, "max": 1080, "decimals": 0},
    {"id": "glow", "name": "Glow", "type": "slider", "default": 60, "min": 0, "max": 200, "sliderMax": 150, "decimals": 0},
    {"id": "roll", "name": "Rolling Bar", "type": "slider", "default": 25, "min": 0, "max": 100, "decimals": 0},
    {"id": "flicker", "name": "Flicker", "type": "slider", "default": 20, "min": 0, "max": 100, "decimals": 0},
    {"id": "cast", "name": "Colour Cast", "type": "color", "default": [0.78, 0.86, 1.0, 1.0]},
    {"id": "castAmount", "name": "Cast Amount", "type": "slider", "default": 35, "min": 0, "max": 100, "decimals": 0},
    {"id": "fps", "name": "Frame Rate", "type": "slider", "default": 24, "min": 1, "max": 120, "decimals": 0}
  ]
}"#;

pub const NPARAMS: usize = 14;

pub fn render(px: &mut [f32], w: usize, h: usize, p: &[f64], time: f64, scale: f64) {
    let n = w * h;
    if n == 0 || px.len() < n * 4 {
        return;
    }
    let curve = (p[0] / 100.0) as f32 * 0.25;
    let mask = (p[1] / 100.0) as f32;
    let msize = (p[2] * scale).max(1.0) as f32;
    let scan = (p[3] / 100.0) as f32;
    let lines = p[4].max(1.0) as f32;
    let glow = (p[5] / 100.0) as f32;
    let roll = (p[6] / 100.0) as f32;
    let flicker = (p[7] / 100.0) as f32;
    let cast = [p[8] as f32, p[9] as f32, p[10] as f32];
    let cast_amt = (p[12] / 100.0) as f32;
    let fps = p[13].max(1.0);
    let frame = (time * fps).floor() as i32;
    let (fw, fh) = (w as f32, h as f32);

    let src = px.to_vec();
    let mut bloom = src.clone();
    if glow > 0.0 {
        blur(&mut bloom, w, h, ((fh / 90.0) * scale as f32).max(1.0) as usize, 3);
    }
    let flick = 1.0 + (rand3(frame, 5, 77) - 0.5) * 0.10 * flicker;
    let bar_y = ((time as f32 * 0.12).fract()) * 1.3 - 0.15;
    for y in 0..h {
        for x in 0..w {
            let i = (y * w + x) * 4;
            // Barrel curvature: sample further out toward the corners.
            let (u, v) = (x as f32 / fw * 2.0 - 1.0, y as f32 / fh * 2.0 - 1.0);
            let r2 = u * u + v * v;
            let (cu, cv) = (u * (1.0 + curve * r2), v * (1.0 + curve * r2));
            if cu.abs() > 1.0 || cv.abs() > 1.0 {
                px[i..i + 4].copy_from_slice(&[0.0, 0.0, 0.0, 1.0]);
                continue;
            }
            let (sx, sy) = ((cu + 1.0) * 0.5 * fw, (cv + 1.0) * 0.5 * fh);
            let s = sample(&src, w, h, sx, sy);
            let b = sample(&bloom, w, h, sx, sy);
            let a = s[3].max(1e-6);
            let mut c = [s[0] / a, s[1] / a, s[2] / a];
            let l = luma(c[0], c[1], c[2]).clamp(0.0, 1.0);
            // Scan lines: dark gaps between lines, narrower where the picture is bright.
            let phase = ((cv + 1.0) * 0.5 * lines).fract();
            let thick = 0.35 + 0.45 * l;
            let sl = 1.0 - scan * (1.0 - smooth(0.0, thick, (phase - 0.5).abs() * 2.0 * -1.0 + 1.0));
            // Aperture mask: vertical R, G, B stripes.
            let stripe = ((sx / msize).floor() as i32).rem_euclid(3) as usize;
            let mut m = [1.0 - mask * 0.6; 3];
            m[stripe] = 1.0 + mask * 0.25;
            // Rolling bar: a slightly brighter band drifting up the screen.
            let bar = 1.0 + roll * 0.12 * smooth(0.12, 0.0, (cv * 0.5 + 0.5 - bar_y).abs());
            for k in 0..3 {
                let base = c[k] * sl * m[k] * bar * flick;
                let bl = b[k] / b[3].max(1e-6);
                c[k] = base + bl * glow * 0.45;
                c[k] = c[k] * (1.0 - cast_amt) + c[k] * cast[k] * cast_amt * 1.15;
            }
            // Bezel vignette: dark rounded corners.
            let edge = smooth(1.0, 0.82, cu.abs().max(cv.abs() * 1.02)) * smooth(1.25, 0.9, (cu * cu + cv * cv).sqrt());
            for k in 0..3 {
                px[i + k] = (c[k] * edge).max(0.0);
            }
            px[i + 3] = 1.0;
        }
    }
}

plugin_abi1!(MANIFEST, NPARAMS, render);
