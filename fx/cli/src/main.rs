//! logcraft-fx: log-craft's EffectCraft effects as a command-line filter for ffmpeg pipes.
//!
//!   ffmpeg -i in.mp4 -f rawvideo -pix_fmt rgb24 - |
//!     logcraft-fx film 1440x1080 24 stock=3 grain=50 |
//!     ffmpeg -f rawvideo -pix_fmt rgb24 -s 1440x1080 -r 24 -i - out.mp4
//!
//! Effects: vhs, film, crt, transitions, stylize, camera. Parameters are `id=value` with the ids of each plug-in's manifest; a
//! parameter may be keyframed as `id=v0@t0,v1@t1,...` (seconds, linear). `logcraft-fx <effect> --params` lists them.

use std::io::{Read, Write};

struct Fx {
    ids: &'static [&'static str],
    defaults: &'static [f64],
}

const VHS: Fx = Fx { ids: &["tape", "noise", "tracking", "head", "wave", "bleed", "seed", "mix"], defaults: &[2.0, 100.0, 100.0, 1.0, 100.0, 2.0, 0.0, 100.0] };
const FILM: Fx = Fx {
    ids: &["stock", "strength", "exposure", "halation", "halRadius", "halThreshold", "grain", "grainSize", "weave", "flicker", "vignette", "fps", "seed"],
    defaults: &[1.0, 100.0, 0.0, 40.0, 12.0, 70.0, 35.0, 1.4, 1.2, 15.0, 25.0, 24.0, 0.0],
};
const CRT: Fx = Fx {
    ids: &["curve", "mask", "maskSize", "scan", "lines", "glow", "roll", "flicker", "castR", "castG", "castB", "castA", "castAmount", "fps"],
    defaults: &[15.0, 45.0, 3.0, 55.0, 360.0, 60.0, 25.0, 20.0, 0.78, 0.86, 1.0, 1.0, 35.0, 24.0],
};
const STYLIZE: Fx = Fx {
    ids: &["mode", "amount", "size", "inkR", "inkG", "inkB", "inkA", "paperR", "paperG", "paperB", "paperA", "seed", "fps"],
    defaults: &[0.0, 100.0, 8.0, 0.06, 0.12, 0.32, 1.0, 0.96, 0.94, 0.88, 1.0, 0.0, 24.0],
};
const CAMERA: Fx = Fx { ids: &["mode", "amount", "progress", "seed"], defaults: &[0.0, 100.0, 50.0, 0.0] };
const TRANS: Fx = Fx {
    ids: &["mode", "progress", "intensity", "tintR", "tintG", "tintB", "tintA", "fps", "seed"],
    defaults: &[0.0, 50.0, 100.0, 1.0, 0.55, 0.25, 1.0, 24.0, 0.0],
};

/// A parameter: a constant or linear keyframes over time.
enum Value {
    Const(f64),
    Keys(Vec<(f64, f64)>),
}

impl Value {
    fn at(&self, t: f64) -> f64 {
        match self {
            Value::Const(v) => *v,
            Value::Keys(k) => {
                if t <= k[0].1 {
                    return k[0].0;
                }
                for w in k.windows(2) {
                    if t <= w[1].1 {
                        let f = (t - w[0].1) / (w[1].1 - w[0].1).max(1e-9);
                        return w[0].0 + (w[1].0 - w[0].0) * f;
                    }
                }
                k[k.len() - 1].0
            }
        }
    }
}

fn parse_value(s: &str) -> Result<Value, String> {
    if s.contains('@') {
        let mut keys = Vec::new();
        for part in s.split(',') {
            let (v, t) = part.split_once('@').ok_or(format!("bad keyframe {part}"))?;
            keys.push((v.parse::<f64>().map_err(|e| e.to_string())?, t.parse::<f64>().map_err(|e| e.to_string())?));
        }
        keys.sort_by(|a, b| a.1.total_cmp(&b.1));
        Ok(Value::Keys(keys))
    } else {
        Ok(Value::Const(s.parse::<f64>().map_err(|e| e.to_string())?))
    }
}

fn main() {
    if let Err(e) = run() {
        eprintln!("logcraft-fx: {e}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), String> {
    let a: Vec<String> = std::env::args().collect();
    if a.len() < 2 {
        return Err("usage: logcraft-fx <vhs|film|crt|transitions|stylize|camera> WxH fps [id=value | id=v0@t0,v1@t1 ...] | <effect> --params".into());
    }
    let fx = match a[1].as_str() {
        "vhs" => &VHS,
        "film" => &FILM,
        "crt" => &CRT,
        "transitions" => &TRANS,
        "stylize" => &STYLIZE,
        "camera" => &CAMERA,
        other => return Err(format!("unknown effect {other}")),
    };
    if a.get(2).map(String::as_str) == Some("--params") {
        for (id, d) in fx.ids.iter().zip(fx.defaults) {
            println!("{id} = {d}");
        }
        return Ok(());
    }
    let (w, h) = a.get(2).and_then(|s| s.split_once('x')).ok_or("size must be WxH")?;
    let (w, h): (usize, usize) = (w.parse().map_err(|_| "bad width")?, h.parse().map_err(|_| "bad height")?);
    let fps: f64 = a.get(3).ok_or("missing fps")?.parse().map_err(|_| "bad fps")?;
    let mut vals: Vec<Value> = fx.defaults.iter().map(|d| Value::Const(*d)).collect();
    for kv in &a[4..] {
        let (k, v) = kv.split_once('=').ok_or(format!("expected id=value, got {kv}"))?;
        let i = fx.ids.iter().position(|id| *id == k).ok_or(format!("unknown parameter {k}; try --params"))?;
        vals[i] = parse_value(v)?;
    }
    let frame_bytes = w * h * 3;
    let mut input = std::io::stdin().lock();
    let mut output = std::io::BufWriter::new(std::io::stdout().lock());
    let mut raw = vec![0u8; frame_bytes];
    let mut prev: Option<Vec<f32>> = None;
    let mut out = vec![0u8; frame_bytes];
    let mut n = 0u64;
    loop {
        if let Err(e) = input.read_exact(&mut raw) {
            if e.kind() == std::io::ErrorKind::UnexpectedEof {
                break;
            }
            return Err(e.to_string());
        }
        let t = n as f64 / fps;
        let p: Vec<f64> = vals.iter().map(|v| v.at(t)).collect();
        let mut px: Vec<f32> = raw.chunks_exact(3).flat_map(|c| [c[0] as f32 / 255.0, c[1] as f32 / 255.0, c[2] as f32 / 255.0, 1.0]).collect();
        let here = px.clone();
        match a[1].as_str() {
            "vhs" => logcraft_vhs::render(&mut px, w, h, &p, t, 1.0),
            "film" => logcraft_film::render(&mut px, w, h, &p, t, 1.0),
            "crt" => logcraft_crt::render(&mut px, w, h, &p, t, 1.0),
            "stylize" => logcraft_stylize::render(&mut px, w, h, &p, t, 1.0),
            "camera" => logcraft_camera::render(&mut px, w, h, &p, t, 1.0),
            _ => {
                let pv = prev.as_deref().unwrap_or(&here);
                let flags = if prev.is_some() { 1 } else { 0 };
                logcraft_transitions::render(&mut px, pv, &here, w, h, &p, t, 1.0, flags);
            }
        }
        prev = Some(here);
        for (o, c) in out.chunks_exact_mut(3).zip(px.chunks_exact(4)) {
            let a = c[3].max(1e-6);
            for k in 0..3 {
                o[k] = ((c[k] / a).clamp(0.0, 1.0) * 255.0).round() as u8;
            }
        }
        output.write_all(&out).map_err(|e| e.to_string())?;
        n += 1;
    }
    output.flush().map_err(|e| e.to_string())
}
