//! Test harness: apply the plug-in to a raw RGB24 frame. `cargo run --release --example frame -- in.rgb out.rgb W H time [params...]`
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let (w, h): (usize, usize) = (a[3].parse().unwrap(), a[4].parse().unwrap());
    let t: f64 = a[5].parse().unwrap();
    let mut p: Vec<f64> = vec![1.0, 100.0, 0.0, 40.0, 12.0, 70.0, 35.0, 1.4, 1.2, 15.0, 25.0, 24.0, 0.0];
    for (i, v) in a[6..].iter().enumerate() { p[i] = v.parse().unwrap(); }
    let raw = std::fs::read(&a[1]).unwrap();
    let mut px: Vec<f32> = raw.chunks_exact(3).flat_map(|c| [c[0] as f32 / 255.0, c[1] as f32 / 255.0, c[2] as f32 / 255.0, 1.0]).collect();
    logcraft_film::render(&mut px, w, h, &p, t, 1.0);
    let out: Vec<u8> = px.chunks_exact(4).flat_map(|c| [c[0], c[1], c[2]].map(|v| (v.clamp(0.0, 1.0) * 255.0).round() as u8)).collect();
    std::fs::write(&a[2], out).unwrap();
}
