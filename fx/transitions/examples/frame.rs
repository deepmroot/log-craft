//! Test harness: `cargo run --release --example frame -- in.rgb prev.rgb out.rgb W H time [params...]`
fn load(p: &str) -> Vec<f32> {
    std::fs::read(p).unwrap().chunks_exact(3).flat_map(|c| [c[0] as f32 / 255.0, c[1] as f32 / 255.0, c[2] as f32 / 255.0, 1.0]).collect()
}
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let (w, h): (usize, usize) = (a[4].parse().unwrap(), a[5].parse().unwrap());
    let t: f64 = a[6].parse().unwrap();
    let mut p: Vec<f64> = vec![0.0, 50.0, 100.0, 1.0, 0.55, 0.25, 1.0, 24.0, 0.0];
    for (i, v) in a[7..].iter().enumerate() { p[i] = v.parse().unwrap(); }
    let mut px = load(&a[1]);
    let prev = load(&a[2]);
    let next = prev.clone();
    logcraft_transitions::render(&mut px, &prev, &next, w, h, &p, t, 1.0, 3);
    let out: Vec<u8> = px.chunks_exact(4).flat_map(|c| [c[0], c[1], c[2]].map(|v| (v.clamp(0.0, 1.0) * 255.0).round() as u8)).collect();
    std::fs::write(&a[3], out).unwrap();
}
