//! VHS: an EffectCraft effect plug-in (WebAssembly ABI 1, see EffectCraft's `docs/plugins.md`) that runs a frame
//! through ntsc-rs's simulation of an analog VHS signal: tape-speed blur, chroma loss and bleed, head-switching
//! noise at the bottom, tracking noise, edge wave, snow and ringing.
//!
//! The parameters scale ntsc-rs's own defaults, so 100 % is ntsc-rs's standard look.
//! ntsc-rs: https://github.com/ntsc-rs/ntsc-rs (MIT OR ISC OR Apache-2.0). This file: MIT, log-craft.

use std::cell::RefCell;

use ntsc_rs::NtscEffect;
use ntsc_rs::settings::standard::VHSTapeSpeed;
use ntsc_rs::yiq_fielding::Rgbx;

pub const MANIFEST: &str = r#"{
  "api": 1,
  "id": "craft.logcraft.vhs",
  "name": "VHS (log-craft)",
  "category": "Stylize",
  "version": "0.1.0",
  "author": "log-craft, built on ntsc-rs",
  "description": "An analog VHS tape: tape-speed blur, colour bleed, head switching, tracking noise, edge wave and snow.",
  "params": [
    {"id": "tape", "name": "Tape Speed", "type": "popup", "options": ["Off", "SP", "LP", "EP"], "default": 2},
    {"id": "noise", "name": "Noise", "type": "slider", "default": 100, "min": 0, "max": 400, "sliderMax": 300, "decimals": 0},
    {"id": "tracking", "name": "Tracking Noise", "type": "slider", "default": 100, "min": 0, "max": 400, "sliderMax": 300, "decimals": 0},
    {"id": "head", "name": "Head Switching", "type": "checkbox", "default": true},
    {"id": "wave", "name": "Edge Wave", "type": "slider", "default": 100, "min": 0, "max": 400, "sliderMax": 300, "decimals": 0},
    {"id": "bleed", "name": "Colour Bleed (px)", "type": "slider", "default": 2, "min": -20, "max": 20, "decimals": 1},
    {"id": "seed", "name": "Seed", "type": "slider", "default": 0, "min": 0, "max": 9999, "decimals": 0},
    {"id": "mix", "name": "Mix", "type": "slider", "default": 100, "min": 0, "max": 100, "decimals": 0}
  ]
}"#;

pub const NPARAMS: usize = 8;

thread_local! {
    static BUF: RefCell<Vec<u64>> = const { RefCell::new(Vec::new()) };
    static CTX: ntsc_rs::Context = ntsc_rs::Context::new();
}

#[cfg(target_arch = "wasm32")]
#[unsafe(no_mangle)]
pub extern "C" fn ec_api_version() -> i32 {
    1
}

#[cfg(target_arch = "wasm32")]
#[unsafe(no_mangle)]
pub extern "C" fn ec_manifest_ptr() -> i32 {
    MANIFEST.as_ptr() as i32
}

#[cfg(target_arch = "wasm32")]
#[unsafe(no_mangle)]
pub extern "C" fn ec_manifest_len() -> i32 {
    MANIFEST.len() as i32
}

/// One reusable, 8-byte-aligned buffer for the parameters and pixels.
#[cfg(target_arch = "wasm32")]
#[unsafe(no_mangle)]
pub extern "C" fn ec_alloc(bytes: i32) -> i32 {
    BUF.with(|b| {
        let mut b = b.borrow_mut();
        let words = (bytes.max(0) as usize).div_ceil(8);
        if b.len() < words {
            b.resize(words, 0);
        }
        b.as_mut_ptr() as i32
    })
}

/// The ntsc-rs settings for these parameter values.
pub fn effect(p: &[f64]) -> NtscEffect {
    let mut e = NtscEffect::default();
    let noise = (p[1] / 100.0) as f32;
    let tracking = (p[2] / 100.0) as f32;
    let wave = (p[4] / 100.0) as f32;
    e.random_seed = p[6].round() as i32;
    e.vhs_settings.enabled = p[0].round() as i32 > 0;
    e.vhs_settings.settings.tape_speed = match p[0].round() as i32 {
        1 => VHSTapeSpeed::SP,
        3 => VHSTapeSpeed::EP,
        _ => VHSTapeSpeed::LP,
    };
    e.vhs_settings.settings.edge_wave.enabled = wave > 0.0;
    e.vhs_settings.settings.edge_wave.settings.intensity *= wave;
    e.head_switching.enabled = p[3] != 0.0;
    e.tracking_noise.enabled = tracking > 0.0;
    e.tracking_noise.settings.wave_intensity *= tracking;
    e.tracking_noise.settings.noise_intensity *= tracking;
    e.tracking_noise.settings.snow_intensity *= tracking;
    e.snow_intensity *= noise;
    e.composite_noise.settings.intensity *= noise;
    e.luma_noise.settings.intensity *= noise;
    e.chroma_noise.settings.intensity *= noise;
    e.chroma_delay_horizontal = p[5] as f32;
    e
}

/// Runs the effect on premultiplied RGBA `f32` pixels in place.
pub fn render(px: &mut [f32], width: usize, height: usize, p: &[f64], time: f64, scale: f64) {
    if width == 0 || height == 0 || px.len() < width * height * 4 {
        return;
    }
    let mix = (p[7] / 100.0).clamp(0.0, 1.0) as f32;
    if mix <= 0.0 {
        return;
    }
    // Straight colour in 0-1 for ntsc-rs; keep the original for the mix and the alpha.
    let original: Vec<f32> = px.to_vec();
    for c in px.chunks_exact_mut(4) {
        let a = c[3];
        for v in &mut c[..3] {
            *v = if a > 0.0 { (*v / a).clamp(0.0, 1.0) } else { 0.0 };
        }
    }
    // ntsc-rs animates its noise by frame number; time is layer time, counted here at 60 fields a second.
    let frame = (time.max(0.0) * 60.0).round() as usize;
    let s = scale.max(0.01) as f32;
    let e = effect(p);
    CTX.with(|ctx| e.apply_effect_to_buffer::<Rgbx, f32>(ctx, (width, height), &mut px[..width * height * 4], frame, [s, s]));
    for (c, o) in px.chunks_exact_mut(4).zip(original.chunks_exact(4)) {
        let a = o[3];
        for i in 0..3 {
            let v = c[i].max(0.0) * a;
            c[i] = v * mix + o[i] * (1.0 - mix);
        }
        c[3] = a;
    }
}

/// # Safety
/// The host passes pointers into the buffer `ec_alloc` returned.
#[cfg(target_arch = "wasm32")]
#[unsafe(no_mangle)]
pub unsafe extern "C" fn ec_render(pixels: i32, width: i32, height: i32, params: i32, nparams: i32, time: f64, scale: f64) -> i32 {
    if (nparams as usize) < NPARAMS || width <= 0 || height <= 0 {
        return 1;
    }
    let (w, h) = (width as usize, height as usize);
    // SAFETY: the host allocated `nparams` f64s at `params` and `w * h * 4` f32s at `pixels` with `ec_alloc`.
    let p = unsafe { std::slice::from_raw_parts(params as *const f64, nparams as usize) };
    let px = unsafe { std::slice::from_raw_parts_mut(pixels as *mut f32, w * h * 4) };
    render(px, w, h, p, time, scale);
    0
}
