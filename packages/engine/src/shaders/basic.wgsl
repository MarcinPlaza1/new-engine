const PI : f32 = 3.14159265359;

struct ObjectUniforms {
  model : mat4x4<f32>,
  viewProjection : mat4x4<f32>,
  normalMatrix : mat4x4<f32>,
  cameraPosition : vec4<f32>,
  baseColor : vec4<f32>,
  materialParams : vec4<f32>, // metallic, roughness, ambient occlusion, unused
  emissiveColor : vec4<f32>,
};

@group(0) @binding(0)
var<uniform> uniforms : ObjectUniforms;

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

@vertex
fn vs_main(input : VertexInput) -> VertexOutput {
  var output : VertexOutput;
  let modelPosition = uniforms.model * vec4<f32>(input.position, 1.0);
  output.worldPos = modelPosition.xyz;
  output.position = uniforms.viewProjection * modelPosition;
  let normal4 = uniforms.normalMatrix * vec4<f32>(input.normal, 0.0);
  output.normal = normalize(normal4.xyz);
  output.uv = input.uv;
  return output;
}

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

@fragment
fn fs_main(input : VertexOutput) -> @location(0) vec4<f32> {
  let normal = normalize(input.normal);
  let viewDir = normalize(uniforms.cameraPosition.xyz - input.worldPos);
  let lightDir = normalize(vec3<f32>(0.5, 0.8, 0.6));
  let halfVec = normalize(lightDir + viewDir);

  let baseColor = uniforms.baseColor.xyz;
  let metallic = clamp(uniforms.materialParams.x, 0.0, 1.0);
  let roughness = clamp(uniforms.materialParams.y, 0.04, 1.0);
  let ao = clamp(uniforms.materialParams.z, 0.0, 1.0);

  let F0 = mix(vec3<f32>(0.04), baseColor, metallic);

  let NDF = distributionGGX(normal, halfVec, roughness);
  let G = geometrySmith(normal, viewDir, lightDir, roughness);
  let F = fresnelSchlick(max(dot(halfVec, viewDir), 0.0), F0);

  let numerator = NDF * G * F;
  let denominator = max(4.0 * max(dot(normal, viewDir), 0.0) * max(dot(normal, lightDir), 0.0), 1e-4);
  let specular = numerator / denominator;

  let ks = F;
  let kd = (vec3<f32>(1.0) - ks) * (1.0 - metallic);
  let diffuse = kd * baseColor / PI;

  let nDotL = max(dot(normal, lightDir), 0.0);
  let radiance = vec3<f32>(1.0);
  var color = (diffuse + specular) * radiance * nDotL;

  let ambient = vec3<f32>(0.08) * baseColor * ao;
  color = ambient + color * ao + uniforms.emissiveColor.xyz;

  color = max(color, vec3<f32>(0.0));

  // Gamma correction for display (assumes linear pipeline)
  let gamma = 2.2;
  let colorOut = pow(color, vec3<f32>(1.0 / gamma));
  return vec4<f32>(colorOut, uniforms.baseColor.w);
}
