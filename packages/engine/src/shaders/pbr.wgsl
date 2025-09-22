// PBR-ish stylized shader using inlined common module (no WGSL imports)
// Groups/bindings layout:
// @group(0) scene: SceneUniforms
// @group(1) object: ObjectUniforms (dynamic offset capable on CPU side)
// @group(2) style: StyleUniforms
// @group(3) debug: DebugUniforms
// @group(4) terrain: TerrainUniforms + sampler + texture

// ----- Inlined from modules/common.wgsl -----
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
// ----- End inline common -----

@group(0) @binding(0) var<uniform> scene : SceneUniforms;
@group(1) @binding(0) var<uniform> uniforms : ObjectUniforms;
@group(2) @binding(0) var<uniform> style : StyleUniforms;
@group(3) @binding(0) var<uniform> debug : DebugUniforms;
@group(4) @binding(0) var<uniform> terrain : TerrainUniforms;
@group(4) @binding(1) var terrainSampler : sampler;
@group(4) @binding(2) var terrainTex : texture_2d<f32>;

struct VertexInput {
  @location(0) position : vec3<f32>,
  @location(1) normal : vec3<f32>,
  @location(2) uv : vec2<f32>,
};

struct VertexOutput {
  @builtin(position) position : vec4<f32>,
  @location(0) worldPos : vec3<f32>,
  @location(1) normal : vec3<f32>,
  @location(2) uv : vec2<f32>,
};

fn triplanarSample(p : vec3<f32>, n : vec3<f32>) -> vec3<f32> {
  let an = abs(n) + vec3<f32>(1e-5);
  let w = an / (an.x + an.y + an.z);
  let s = terrain.scale;
  let uvX = vec2<f32>(p.z, p.y) * s; // project onto YZ
  let uvY = vec2<f32>(p.x, p.z) * s; // project onto XZ
  let uvZ = vec2<f32>(p.x, p.y) * s; // project onto XY
  let cx = textureSample(terrainTex, terrainSampler, uvX).xyz;
  let cy = textureSample(terrainTex, terrainSampler, uvY).xyz;
  let cz = textureSample(terrainTex, terrainSampler, uvZ).xyz;
  return cx * w.x + cy * w.y + cz * w.z;
}

@vertex
fn vs_main(input : VertexInput) -> VertexOutput {
  var output : VertexOutput;
  let modelPosition = uniforms.model * vec4<f32>(input.position, 1.0);
  output.worldPos = modelPosition.xyz;
  output.position = scene.viewProjection * modelPosition;
  let normal4 = uniforms.normalMatrix * vec4<f32>(input.normal, 0.0);
  output.normal = normalize(normal4.xyz);
  output.uv = input.uv;
  return output;
}

@fragment
fn fs_main(input : VertexOutput) -> @location(0) vec4<f32> {
  let n = normalize(input.normal);
  let v = normalize(scene.cameraPosition.xyz - input.worldPos);
  let l1 = normalize(vec3<f32>(0.65, 0.45, 0.25));
  let l2 = normalize(vec3<f32>(-0.35, 0.4, -0.75));

  var baseColor = uniforms.baseColor.xyz;
  if (terrain.enabled > 0.5) {
    let tri = triplanarSample(input.worldPos, n);
    baseColor = tri * baseColor;
  }
  let metallic = clamp(uniforms.materialParams.x, 0.0, 1.0);
  let roughness = clamp(uniforms.materialParams.y, 0.04, 1.0);
  let ao = clamp(uniforms.materialParams.z, 0.0, 1.0);
  let useVertexAo = uniforms.materialParams.w;

  let ambientOffset = style.params.z;
  let ambientHeight = max(style.params.w, 1e-3);
  let t = clamp((input.worldPos.y + ambientOffset) / ambientHeight, 0.0, 1.0);
  let ambientColor = mix(style.ambientBottom.xyz, style.ambientTop.xyz, t);

  let steps = max(style.params.x, 1.0);
  let nDotL1 = max(dot(n, l1), 0.0);
  let nDotL2 = max(dot(n, l2), 0.0);
  let band1 = floor(nDotL1 * steps) / (steps - 0.5);
  let band2 = floor(nDotL2 * steps) / (steps - 0.5);
  let kd = (1.0 - metallic);
  let diffuse = kd * baseColor * (0.6 * band1 + 0.4 * band2);

  let F0 = mix(vec3<f32>(0.04), baseColor, metallic);
  let h1 = normalize(l1 + v);
  let h2 = normalize(l2 + v);
  let NDF1 = distributionGGX(n, h1, roughness);
  let G1 = geometrySmith(n, v, l1, roughness);
  let F1 = fresnelSchlick(max(dot(h1, v), 0.0), F0);
  let denom1 = max(4.0 * max(dot(n, v), 0.0) * max(dot(n, l1), 0.0), 1e-4);
  let spec1 = (NDF1 * G1 * F1) / denom1;
  let NDF2 = distributionGGX(n, h2, roughness);
  let G2 = geometrySmith(n, v, l2, roughness);
  let F2 = fresnelSchlick(max(dot(h2, v), 0.0), F0);
  let denom2 = max(4.0 * max(dot(n, v), 0.0) * max(dot(n, l2), 0.0), 1e-4);
  let spec2 = (NDF2 * G2 * F2) / denom2;
  let specGGX = 0.6 * spec1 + 0.4 * spec2;
  let rim = pow(1.0 - max(dot(n, v), 0.0), 2.0);
  let rimCol = style.rimColor.xyz * style.rimColor.w * rim;
  let specular = mix(specGGX, rimCol, clamp(style.params.y, 0.0, 1.0));

  var color = diffuse * (ambientColor * 0.5 + vec3<f32>(0.5)) + specular;
  let aoTotal = mix(ao, ao * input.uv.y, clamp(useVertexAo, 0.0, 1.0));
  color = color * (0.5 + 0.5 * aoTotal) + uniforms.emissiveColor.xyz;
  color = max(color, vec3<f32>(0.0));

  if (debug.mode > 0.5 && debug.mode < 1.5) {
    let v = clamp(aoTotal, 0.0, 1.0);
    return vec4<f32>(vec3<f32>(v), 1.0);
  }
  if (debug.mode > 1.5) {
    let nn = normalize(n) * 0.5 + vec3<f32>(0.5);
    return vec4<f32>(nn, 1.0);
  }

  let gamma = 2.2;
  let colorOut = pow(color, vec3<f32>(1.0 / gamma));
  return vec4<f32>(colorOut, uniforms.baseColor.w);
}


