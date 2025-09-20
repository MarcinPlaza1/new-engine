use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn perlin_noise(x: f32, y: f32, time: f32) -> f32 {
    // Lightweight pseudo noise: fractional Brownian motion using sine waves.
    let mut value = 0.0;
    let mut amplitude = 0.5;
    let mut frequency = 1.5;
    for _ in 0..4 {
        value += amplitude * ((x * frequency + time).sin() * (y * frequency + time * 0.7).cos());
        amplitude *= 0.5;
        frequency *= 2.0;
    }
    value
}
