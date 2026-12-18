//! Shared helpers for log-craft's EffectCraft effect plug-ins (WebAssembly ABI 1 and 2, see EffectCraft's
//! `docs/plugins.md`): the export glue, deterministic noise, bilinear sampling and a separable blur.
//! Everything here is written for log-craft (MIT). Pixels are premultiplied RGBA `f32`, row major.

use std::cell::RefCell;

thread_local! {
    pub static BUF: RefCell<Vec<u64>> = const { RefCell::new(Vec::new()) };
}

/// The host's `ec_alloc`: one reusable, 8-byte-aligned buffer.
pub fn alloc(bytes: i32) -> i32 {
    BUF.with(|b| {
        let mut b = b.borrow_mut();
        let words = (bytes.max(0) as usize).div_ceil(8);
        if b.len() < words {
            b.resize(words, 0);
        }
        b.as_mut_ptr() as i32
    })
}

/// Exports an ABI 1 plug-in: `plugin_abi1!(MANIFEST, NPARAMS, render)` where
/// `render(px: &mut [f32], w, h, params: &[f64], time, scale)`.
#[macro_export]
macro_rules! plugin_abi1 {
    ($manifest:expr, $nparams:expr, $render:path) => {
        #[cfg(target_arch = "wasm32")]
        #[unsafe(no_mangle)]
        pub extern "C" fn ec_api_version() -> i32 {
            1
        }
        #[cfg(target_arch = "wasm32")]
        #[unsafe(no_mangle)]
        pub extern "C" fn ec_manifest_ptr() -> i32 {
            $manifest.as_ptr() as i32
        }
        #[cfg(target_arch = "wasm32")]
        #[unsafe(no_mangle)]
        pub extern "C" fn ec_manifest_len() -> i32 {
            $manifest.len() as i32
        }
        #[cfg(target_arch = "wasm32")]
        #[unsafe(no_mangle)]
        pub extern "C" fn ec_alloc(bytes: i32) -> i32 {
            $crate::alloc(bytes)
        }
        /// # Safety
        /// The host passes pointers into the buffer `ec_alloc` returned.
        #[cfg(target_arch = "wasm32")]
        #[unsafe(no_mangle)]
        pub unsafe extern "C" fn ec_render(pixels: i32, width: i32, height: i32, params: i32, nparams: i32, time: f64, scale: f64) -> i32 {
            if (nparams as usize) < $nparams || width <= 0 || height <= 0 {
                return 1;
            }
            let (w, h) = (width as usize, height as usize);
            // SAFETY: the host allocated `nparams` f64s at `params` and `w * h * 4` f32s at `pixels` with `ec_alloc`.
            let p = unsafe { std::slice::from_raw_parts(params as *const f64, nparams as usize) };
            let px = unsafe { std::slice::from_raw_parts_mut(pixels as *mut f32, w * h * 4) };
            $render(px, w, h, p, time, scale);
            0
        }
    };
}

/// Exports an ABI 2 plug-in (neighbouring frames): `render(px, prev, next, w, h, params, time, scale, flags)`.
#[macro_export]
macro_rules! plugin_abi2 {
    ($manifest:expr, $nparams:expr, $render:path) => {
        #[cfg(target_arch = "wasm32")]
        #[unsafe(no_mangle)]
        pub extern "C" fn ec_api_version() -> i32 {
            2
        }
        #[cfg(target_arch = "wasm32")]
        #[unsafe(no_mangle)]
        pub extern "C" fn ec_manifest_ptr() -> i32 {
            $manifest.as_ptr() as i32
        }
        #[cfg(target_arch = "wasm32")]
        #[unsafe(no_mangle)]
        pub extern "C" fn ec_manifest_len() -> i32 {
            $manifest.len() as i32
        }
        #[cfg(target_arch = "wasm32")]
        #[unsafe(no_mangle)]
        pub extern "C" fn ec_alloc(bytes: i32) -> i32 {
            $crate::alloc(bytes)
        }
        /// # Safety
        /// The host passes pointers into the buffer `ec_alloc` returned.
        #[cfg(target_arch = "wasm32")]
        #[unsafe(no_mangle)]
        #[allow(clippy::too_many_arguments)]
        pub unsafe extern "C" fn ec_render2(
            pixels: i32, width: i32, height: i32, params: i32, nparams: i32, time: f64, scale: f64,
            prev: i32, _prev_time: f64, next: i32, _next_time: f64, flags: i32,
        ) -> i32 {
            if (nparams as usize) < $nparams || width <= 0 || height <= 0 {
                return 1;
            }
            let (w, h) = (width as usize, height as usize);
            let n = w * h * 4;
            // SAFETY: the host allocated the params, the frame and both neighbour frames (each `n` f32s) with `ec_alloc`.
            let p = unsafe { std::slice::from_raw_parts(params as *const f64, nparams as usize) };
            let px = unsafe { std::slice::from_raw_parts_mut(pixels as *mut f32, n) };
            let pv = unsafe { std::slice::from_raw_parts(prev as *const f32, n) };
            let nx = unsafe { std::slice::from_raw_parts(next as *const f32, n) };
            $render(px, pv, nx, w, h, p, time, scale, flags);
            0
        }
    };
}

/// A 32-bit integer hash (lowbias32), deterministic everywhere.
#[inline]
pub fn hash(mut x: u32) -> u32 {
    x ^= x >> 16;
    x = x.wrapping_mul(0x7feb_352d);
    x ^= x >> 15;
    x = x.wrapping_mul(0x846c_a68b);
    x ^= x >> 16;
    x
}

/// Uniform 0-1 from integer coordinates and a seed.
#[inline]
pub fn rand3(x: i32, y: i32, z: i32) -> f32 {
    let h = hash((x as u32).wrapping_mul(0x9E37_79B1) ^ hash((y as u32).wrapping_mul(0x85EB_CA77) ^ hash(z as u32)));
    (h >> 8) as f32 / 16_777_216.0
}

/// Smooth value noise in 0-1 at (x, y) for layer `z`.
pub fn value_noise(x: f32, y: f32, z: i32) -> f32 {
    let (xi, yi) = (x.floor() as i32, y.floor() as i32);
    let (fx, fy) = (x - x.floor(), y - y.floor());
    let s = |t: f32| t * t * (3.0 - 2.0 * t);
    let (u, v) = (s(fx), s(fy));
    let a = rand3(xi, yi, z);
    let b = rand3(xi + 1, yi, z);
    let c = rand3(xi, yi + 1, z);
    let d = rand3(xi + 1, yi + 1, z);
    a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

/// Fractal value noise, 0-1.
pub fn fbm(x: f32, y: f32, z: i32, octaves: u32) -> f32 {
    let (mut sum, mut amp, mut freq, mut norm) = (0.0, 0.5, 1.0, 0.0);
    for o in 0..octaves {
        sum += amp * value_noise(x * freq, y * freq, z.wrapping_add(o as i32 * 7919));
        norm += amp;
        amp *= 0.5;
        freq *= 2.0;
    }
    sum / norm
}

/// Bilinear sample of a premultiplied RGBA buffer, clamped at the edges.
pub fn sample(src: &[f32], w: usize, h: usize, x: f32, y: f32) -> [f32; 4] {
    let x = x.clamp(0.0, (w - 1) as f32);
    let y = y.clamp(0.0, (h - 1) as f32);
    let (x0, y0) = (x.floor() as usize, y.floor() as usize);
    let (x1, y1) = ((x0 + 1).min(w - 1), (y0 + 1).min(h - 1));
    let (fx, fy) = (x - x0 as f32, y - y0 as f32);
    let mut out = [0.0; 4];
    for (i, o) in out.iter_mut().enumerate() {
        let a = src[(y0 * w + x0) * 4 + i];
        let b = src[(y0 * w + x1) * 4 + i];
        let c = src[(y1 * w + x0) * 4 + i];
        let d = src[(y1 * w + x1) * 4 + i];
        *o = (a * (1.0 - fx) + b * fx) * (1.0 - fy) + (c * (1.0 - fx) + d * fx) * fy;
    }
    out
}

/// Box blur of one channel-interleaved RGBA buffer, `passes` times (3 passes approximates a Gaussian).
pub fn blur(buf: &mut [f32], w: usize, h: usize, radius: usize, passes: usize) {
    if radius == 0 {
        return;
    }
    let mut tmp = vec![0.0f32; buf.len()];
    for _ in 0..passes {
        box_h(buf, &mut tmp, w, h, radius);
        box_v(&tmp, buf, w, h, radius);
    }
}

fn box_h(src: &[f32], dst: &mut [f32], w: usize, h: usize, r: usize) {
    let norm = 1.0 / (2 * r + 1) as f32;
    for y in 0..h {
        let row = y * w * 4;
        for c in 0..4 {
            let mut acc = 0.0;
            for k in 0..=2 * r {
                let x = k.saturating_sub(r).min(w - 1);
                acc += src[row + x * 4 + c];
            }
            for x in 0..w {
                dst[row + x * 4 + c] = acc * norm;
                let add = (x + r + 1).min(w - 1);
                let sub = x.saturating_sub(r);
                acc += src[row + add * 4 + c] - src[row + sub * 4 + c];
            }
        }
    }
}

fn box_v(src: &[f32], dst: &mut [f32], w: usize, h: usize, r: usize) {
    let norm = 1.0 / (2 * r + 1) as f32;
    for x in 0..w {
        for c in 0..4 {
            let mut acc = 0.0;
            for k in 0..=2 * r {
                let y = k.saturating_sub(r).min(h - 1);
                acc += src[(y * w + x) * 4 + c];
            }
            for y in 0..h {
                dst[(y * w + x) * 4 + c] = acc * norm;
                let add = (y + r + 1).min(h - 1);
                let sub = y.saturating_sub(r);
                acc += src[(add * w + x) * 4 + c] - src[(sub * w + x) * 4 + c];
            }
        }
    }
}

/// Rec. 709 luma of straight RGB.
#[inline]
pub fn luma(r: f32, g: f32, b: f32) -> f32 {
    0.2126 * r + 0.7152 * g + 0.0722 * b
}

/// Smoothstep.
#[inline]
pub fn smooth(e0: f32, e1: f32, x: f32) -> f32 {
    let t = ((x - e0) / (e1 - e0)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}
