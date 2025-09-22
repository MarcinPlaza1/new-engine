// Common WGSL definitions shared across pipelines

const PI : f32 = 3.14159265359;

// std140-like layout: use vec4 for scalars, align to 16 bytes
struct SceneUniforms {
  viewProjection : mat4x4<f32>,
  cameraPosition : vec4<f32>,
};

struct ObjectUniforms {
  model : mat4x4<f32>,
  normalMatrix : mat4x4<f32>,
  baseColor : vec4<f32>,
  materialParams : vec4<f32>, // metallic, roughness, ambient occlusion, useVertexAo(0/1)
  emissiveColor : vec4<f32>,
};

struct StyleUniforms {
  ambientTop : vec4<f32>,     // rgb + unused
  ambientBottom : vec4<f32>,  // rgb + unused
  rimColor : vec4<f32>,       // rgb + intensity in a
  params : vec4<f32>,         // x: toonSteps, y: rimMix, z: ambientOffset, w: ambientHeight
};

struct DebugUniforms {
  mode : f32,   // 0: none, 1: AO, 2: normals
  scale : f32,  // debug scale (unused for AO)
  pad0 : f32,
  pad1 : f32,
};

struct TerrainUniforms {
  scale : f32,    // UV scale (tiles per world unit)
  enabled : f32,  // 0/1
  pad0 : f32,
  pad1 : f32,
};

// Common BRDF helpers
fn distributionGGX(normal : vec3<f32>, halfVec : vec3<f32>, roughness : f32) -> f32 {
  let a = roughness * roughness;
  let a2 = a * a;
  let nDotH = max(dot(normal, halfVec), 0.0);
  let nDotH2 = nDotH * nDotH;
  let denom = nDotH2 * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 1e-4);
}

fn geometrySchlickGGX(nDotV : f32, roughness : f32) -> f32 {
  let r = roughness + 1.0;
  let k = (r * r) / 8.0;
  return nDotV / (nDotV * (1.0 - k) + k);
}

fn geometrySmith(normal : vec3<f32>, viewDir : vec3<f32>, lightDir : vec3<f32>, roughness : f32) -> f32 {
  let nDotV = max(dot(normal, viewDir), 0.0);
  let nDotL = max(dot(normal, lightDir), 0.0);
  let ggx1 = geometrySchlickGGX(nDotV, roughness);
  let ggx2 = geometrySchlickGGX(nDotL, roughness);
  return ggx1 * ggx2;
}

fn fresnelSchlick(cosTheta : f32, F0 : vec3<f32>) -> vec3<f32> {
  return F0 + (vec3<f32>(1.0) - F0) * pow(1.0 - cosTheta, 5.0);
}


