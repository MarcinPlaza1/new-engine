use wasm_bindgen::prelude::*;
use wasm_bindgen::JsValue;

/// Parameters for the height function compatible with TS terrain defaults
#[wasm_bindgen]
pub struct HeightParams {
    pub base_height: f32,
    pub amplitude: f32,
    pub frequency: f32,
}

#[wasm_bindgen]
impl HeightParams {
    #[wasm_bindgen(constructor)]
    pub fn new(base_height: f32, amplitude: f32, frequency: f32) -> HeightParams {
        HeightParams { base_height, amplitude, frequency }
    }
}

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

/// Simple deterministic height function mirroring `defaultHeightFn` in voxels package
#[wasm_bindgen]
pub fn default_height(x: i32, z: i32, params: &HeightParams) -> f32 {
    let xf = x as f32;
    let zf = z as f32;
    let s = ((xf * params.frequency) + (zf * params.frequency).cos() * 0.5).sin();
    let c = ((zf * params.frequency) + (xf * params.frequency).sin() * 0.5).cos();
    params.base_height + (s + c) * 0.5 * params.amplitude
}

/// Generate a height map into the provided buffer (row-major z,x) of size `size`.
/// Returns the number of elements written (size*size) or 0 if buffer too small.
#[wasm_bindgen]
pub fn generate_height_map(size: u32, offset_x: i32, offset_z: i32, params: &HeightParams, out: &mut [f32]) -> u32 {
    let size_i = size as i32;
    let needed = (size as usize) * (size as usize);
    if out.len() < needed { return 0; }
    let mut idx: usize = 0;
    for z in 0..size_i {
        for x in 0..size_i {
            let h = default_height(offset_x + x, offset_z + z, params);
            out[idx] = h;
            idx += 1;
        }
    }
    needed as u32
}

/// Compute occupancy bitset for a micro surface cap at fractional height [0,1).
/// - Writes 16 u32 words (512 bits) into `occupancy32` for micro_res^3 grid (micro_res should be 8)
/// - Returns number of filled cells
#[wasm_bindgen]
pub fn micro_surface_occupancy(frac: f32, micro_res: u32, occupancy32: &mut [u32]) -> u32 {
    let res = micro_res as i32;
    // Clear occupancy buffer
    for w in occupancy32.iter_mut() { *w = 0; }
    if res <= 0 { return 0; }
    // Clamp frac and compute micro height
    let frac_clamped = if frac < 0.0 { 0.0 } else if frac > 0.999 { 0.999 } else { frac };
    let micro_height = (frac_clamped * (res as f32)).floor() as i32;
    if micro_height <= 0 { return 0; }
    let half = (res as f32) * 0.5 - 0.5;
    let mut filled: u32 = 0;
    for my in 0..=micro_height {
        if my >= res { break; }
        let t = if micro_height > 0 { (my as f32) / (micro_height as f32) } else { 0.0 };
        let radius = (((1.0 - t) * ((res as f32) * 0.5)).floor()) as i32;
        for mz in 0..res {
            for mx in 0..res {
                let cx = (mx as f32) - half;
                let cz = (mz as f32) - half;
                let inside = (cx * cx + cz * cz) <= ((radius * radius) as f32 + 0.25);
                if inside {
                    let index = (mx + my * res + mz * res * res) as usize;
                    let word = index >> 5;
                    let bit = (index & 31) as u32;
                    if word < occupancy32.len() {
                        occupancy32[word] |= 1u32 << bit;
                        filled += 1;
                    }
                }
            }
        }
    }
    filled
}

#[wasm_bindgen]
pub struct MeshResult {
    positions: Vec<f32>,
    normals: Vec<f32>,
    uvs: Vec<f32>,
    indices: Vec<u16>,
}

#[wasm_bindgen]
impl MeshResult {
    pub fn positions(&self) -> Vec<f32> { self.positions.clone() }
    pub fn normals(&self) -> Vec<f32> { self.normals.clone() }
    pub fn uvs(&self) -> Vec<f32> { self.uvs.clone() }
    pub fn indices(&self) -> Vec<u16> { self.indices.clone() }
}

/// Port of greedy micro mesher + geometry build. Inputs:
/// - materials: length res^3, zero = empty, >0 = filled with material id
/// - neighbor planes: 6 planes sized res*res each (nx,px,ny,py,nz,pz) encoded like materials
/// Returns flattened geometry buffers ready for upload.
#[wasm_bindgen]
pub fn mesh_micro_geometry(materials: &[u16], nx: &[u16], px: &[u16], ny: &[u16], py: &[u16], nz: &[u16], pz: &[u16], res: u32) -> Result<MeshResult, JsValue> {
    let r = res as i32;
    if r <= 0 { return Ok(MeshResult { positions: vec![], normals: vec![], uvs: vec![], indices: vec![] }); }
    let volume = (r * r * r) as usize;
    if materials.len() < volume { return Err(JsValue::from_str("materials too small")); }
    let plane_len = (r * r) as usize;
    if nx.len() < plane_len || px.len() < plane_len || ny.len() < plane_len || py.len() < plane_len || nz.len() < plane_len || pz.len() < plane_len {
        return Err(JsValue::from_str("neighbor plane too small"));
    }

    fn micro_index(x: i32, y: i32, z: i32, r: i32) -> usize { (x + y * r + z * r * r) as usize }
    fn inside(x: i32, y: i32, z: i32, r: i32) -> bool { x>=0 && x<r && y>=0 && y<r && z>=0 && z<r }

    let mut positions: Vec<f32> = Vec::new();
    let mut normals: Vec<f32> = Vec::new();
    let mut uvs: Vec<f32> = Vec::new();
    let mut indices: Vec<u16> = Vec::new();

    // Axis: 0=x,1=y,2=z
    for axis in 0..3 {
        let u = (axis + 1) % 3;
        let v = (axis + 2) % 3;
        let slice_count = r + 1; // half-open
        for d in 0..slice_count {
            let qdim_u = r as usize;
            let qdim_v = r as usize;
            let mut visible = vec![0u8; qdim_u * qdim_v];
            let mut mats = vec![-1i32; qdim_u * qdim_v];
            for i in 0..r { for j in 0..r {
                let a = {
                    let mut p = [0,0,0]; p[axis as usize]=d-1; p[u as usize]=i; p[v as usize]=j; p
                };
                let b = {
                    let mut p = [0,0,0]; p[axis as usize]=d; p[u as usize]=i; p[v as usize]=j; p
                };
                let filled_a = if inside(a[0],a[1],a[2],r) { materials[micro_index(a[0],a[1],a[2],r)]!=0 } else {
                    if a[0] < 0 { nx[(a[1] * r + a[2]) as usize] != 0 }
                    else if a[0] >= r { px[(a[1] * r + a[2]) as usize] != 0 }
                    else if a[1] < 0 { ny[(a[0] * r + a[2]) as usize] != 0 }
                    else if a[1] >= r { py[(a[0] * r + a[2]) as usize] != 0 }
                    else if a[2] < 0 { nz[(a[0] * r + a[1]) as usize] != 0 }
                    else { pz[(a[0] * r + a[1]) as usize] != 0 }
                };
                let filled_b = if inside(b[0],b[1],b[2],r) { materials[micro_index(b[0],b[1],b[2],r)]!=0 } else {
                    if b[0] < 0 { nx[(b[1] * r + b[2]) as usize] != 0 }
                    else if b[0] >= r { px[(b[1] * r + b[2]) as usize] != 0 }
                    else if b[1] < 0 { ny[(b[0] * r + b[2]) as usize] != 0 }
                    else if b[1] >= r { py[(b[0] * r + b[2]) as usize] != 0 }
                    else if b[2] < 0 { nz[(b[0] * r + b[1]) as usize] != 0 }
                    else { pz[(b[0] * r + b[1]) as usize] != 0 }
                };
                let idx = (i as usize) + (j as usize) * qdim_u;
                if filled_a && !filled_b { visible[idx] = 1; mats[idx] = 1; }
                else if !filled_a && filled_b { visible[idx] = 2; mats[idx] = 1; }
            }}
            // Greedy 2D merge
            let mut used = vec![0u8; qdim_u * qdim_v];
            for j in 0..(qdim_v as i32) { for i in 0..(qdim_u as i32) {
                let idx = (i as usize) + (j as usize) * qdim_u;
                if visible[idx]==0 || used[idx]!=0 { continue; }
                let side = visible[idx] == 2;
                // width
                let mut w = 1i32; while (i + w) < (qdim_u as i32) {
                    let id2 = (i + w) as usize + (j as usize) * qdim_u;
                    if visible[id2] != visible[idx] || used[id2]!=0 { break; }
                    w += 1;
                }
                // height
                let mut h = 1i32; 'outer: while (j + h) < (qdim_v as i32) {
                    for k in 0..w {
                        let id3 = (i + k) as usize + (j + h) as usize * qdim_u;
                        if visible[id3] != visible[idx] || used[id3]!=0 { break 'outer; }
                    }
                    h += 1;
                }
                for dj in 0..h { for di in 0..w { used[(i+di) as usize + (j+dj) as usize * qdim_u] = 1; } }
                // Emit quad => geometry
                let mut normal = [0.0f32, 0.0, 0.0];
                normal[axis as usize] = if side { 1.0 } else { -1.0 };
                let plane = (d as f32) / (r as f32) - 0.5;
                let u0 = (i as f32) / (r as f32); let v0 = (j as f32) / (r as f32);
                let u1 = ((i + w) as f32) / (r as f32); let v1 = ((j + h) as f32) / (r as f32);
                let corners = [(u0,v0),(u1,v0),(u1,v1),(u0,v1)];
                let mut base: u16 = (positions.len() / 3) as u16;
                for (u,v) in corners { let mut p=[0.0f32,0.0,0.0];
                    if axis==0 { p[0]=plane; p[1]=u-0.5; p[2]=v-0.5; }
                    else if axis==1 { p[1]=plane; p[0]=u-0.5; p[2]=v-0.5; }
                    else { p[2]=plane; p[0]=u-0.5; p[1]=v-0.5; }
                    positions.extend_from_slice(&p);
                    normals.extend_from_slice(&normal);
                }
                // Pack per-vertex AO into uv.y (LL, LR, UR, UL)
                // For now, keep AO = 1.0 placeholder; can compute later in Rust similarly to TS
                uvs.extend_from_slice(&[0.0,1.0, 1.0,1.0, 1.0,1.0, 0.0,1.0]);
                if side {
                    indices.extend_from_slice(&[base, base+1, base+2, base, base+2, base+3]);
                } else {
                    indices.extend_from_slice(&[base, base+2, base+1, base, base+3, base+2]);
                }
            }}
        }
    }
    Ok(MeshResult { positions, normals, uvs, indices })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn height_is_reasonable() {
        let params = HeightParams { base_height: 10.0, amplitude: 6.0, frequency: std::f32::consts::PI / 8.0 };
        let h = default_height(0, 0, &params);
        assert!(h >= 10.0 - 6.0 - 0.01 && h <= 10.0 + 6.0 + 0.01);
    }

    #[test]
    fn generate_map_fills() {
        let params = HeightParams { base_height: 12.0, amplitude: 4.0, frequency: std::f32::consts::PI / 16.0 };
        let size = 8u32;
        let mut buf = vec![0.0f32; (size * size) as usize];
        let written = generate_height_map(size, 0, 0, &params, &mut buf);
        assert_eq!(written as usize, buf.len());
        // ensure variability
        assert!(buf.iter().any(|v| (*v - buf[0]).abs() > 0.0001));
    }

    #[test]
    fn micro_surface_has_bits() {
        let mut occ = [0u32; 16];
        let filled = micro_surface_occupancy(0.5, 8, &mut occ);
        assert!(filled > 0);
        assert!(occ.iter().any(|w| *w != 0));
    }

    #[test]
    fn mesh_micro_empty_ok() {
        let res = 8u32;
        let volume = (res * res * res) as usize;
        let mats = vec![0u16; volume];
        let plane = vec![0u16; (res * res) as usize];
        let geo = mesh_micro_geometry(&mats, &plane, &plane, &plane, &plane, &plane, &plane, res).unwrap();
        assert_eq!(geo.positions.len(), 0);
        assert_eq!(geo.indices.len(), 0);
    }
}
