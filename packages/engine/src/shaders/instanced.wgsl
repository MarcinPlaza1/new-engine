struct SceneUniforms {
  viewProjection : mat4x4<f32>,
  cameraPosition : vec4<f32>,
};

@group(0) @binding(0)
var<uniform> scene : SceneUniforms;

struct StyleUniforms {
  ambientTop : vec4<f32>,
  ambientBottom : vec4<f32>,
  rimColor : vec4<f32>,
  params : vec4<f32>,
};

@group(2) @binding(0)
var<uniform> style : StyleUniforms;

struct VertexInput {
  @location(0) position : vec3<f32>,
  @location(1) normal : vec3<f32>,
  @location(2) uv : vec2<f32>,

  // Per-instance data
  @location(3) model0 : vec4<f32>,
  @location(4) model1 : vec4<f32>,
  @location(5) model2 : vec4<f32>,
  @location(6) model3 : vec4<f32>,
  @location(7) normal0 : vec4<f32>,
  @location(8) normal1 : vec4<f32>,
  @location(9) normal2 : vec4<f32>,
  @location(10) normal3 : vec4<f32>,
  @location(11) baseColor : vec4<f32>,
  @location(12) materialParams : vec4<f32>,
  @location(13) emissiveColor : vec4<f32>,
};

struct VertexOutput {
  @builtin(position) position : vec4<f32>,
  @location(0) worldPos : vec3<f32>,
  @location(1) outNormal : vec3<f32>,
  @location(2) uv : vec2<f32>,
  @location(3) vBaseColor : vec4<f32>,
  @location(4) vMaterialParams : vec4<f32>,
  @location(5) vEmissive : vec4<f32>,
};

@vertex
fn vs_main_instanced(input : VertexInput) -> VertexOutput {
  var output : VertexOutput;
  let model = mat4x4<f32>(input.model0, input.model1, input.model2, input.model3);
  let normalM = mat4x4<f32>(input.normal0, input.normal1, input.normal2, input.normal3);
  let modelPos = model * vec4<f32>(input.position, 1.0);
  output.worldPos = modelPos.xyz;
  output.position = scene.viewProjection * modelPos;
  let n4 = normalM * vec4<f32>(input.normal, 0.0);
  output.outNormal = normalize(n4.xyz);
  output.uv = input.uv;
  output.vBaseColor = input.baseColor;
  output.vMaterialParams = input.materialParams;
  output.vEmissive = input.emissiveColor;
  return output;
}

fn distributionGGX(normal : vec3<f32>, halfVec : vec3<f32>, roughness : f32) -> f32 {
  let a = roughness * roughness;
  let a2 = a * a;
  let nDotH = max(dot(normal, halfVec), 0.0);
  let nDotH2 = nDotH * nDotH;
  let denom = nDotH2 * (a2 - 1.0) + 1.0;
  return a2 / max(3.14159265359 * denom * denom, 1e-4);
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
fn fs_main_instanced(input : VertexOutput) -> @location(0) vec4<f32> {
  let normal = normalize(input.outNormal);
  let viewDir = normalize(scene.cameraPosition.xyz - input.worldPos);
  // Dual lights to enhance micro relief
  let light1 = normalize(vec3<f32>(0.6, 0.45, 0.3));
  let light2 = normalize(vec3<f32>(-0.35, 0.4, -0.75));

  let baseColor = input.vBaseColor.xyz;
  let metallic = clamp(input.vMaterialParams.x, 0.0, 1.0);
  let roughness = clamp(input.vMaterialParams.y, 0.04, 1.0);
  let ao = clamp(input.vMaterialParams.z, 0.0, 1.0);

  let F0 = mix(vec3<f32>(0.04), baseColor, metallic);

  // Specular for both lights
  let h1 = normalize(light1 + viewDir);
  let h2 = normalize(light2 + viewDir);
  let NDF1 = distributionGGX(normal, h1, roughness);
  let G1 = geometrySmith(normal, viewDir, light1, roughness);
  let F1 = fresnelSchlick(max(dot(h1, viewDir), 0.0), F0);
  let denom1 = max(4.0 * max(dot(normal, viewDir), 0.0) * max(dot(normal, light1), 0.0), 1e-4);
  let spec1 = (NDF1 * G1 * F1) / denom1;
  let NDF2 = distributionGGX(normal, h2, roughness);
  let G2 = geometrySmith(normal, viewDir, light2, roughness);
  let F2 = fresnelSchlick(max(dot(h2, viewDir), 0.0), F0);
  let denom2 = max(4.0 * max(dot(normal, viewDir), 0.0) * max(dot(normal, light2), 0.0), 1e-4);
  let spec2 = (NDF2 * G2 * F2) / denom2;
  let specular = 0.6 * spec1 + 0.4 * spec2;

  let ks = F1; // approximate
  let kd = (vec3<f32>(1.0) - ks) * (1.0 - metallic);
  let diffuse = kd * baseColor / 3.14159265359;

  let nDotL1 = max(dot(normal, light1), 0.0);
  let nDotL2 = max(dot(normal, light2), 0.0);
  let radiance = vec3<f32>(1.0);
  var color = (diffuse + specular) * radiance * (0.6 * nDotL1 + 0.4 * nDotL2);

  // Match basic.wgsl ambient gradient and rim spec parameters for consistency
  let ambientOffset = style.params.z;
  let ambientHeight = max(style.params.w, 1e-3);
  let t = clamp((input.worldPos.y + ambientOffset) / ambientHeight, 0.0, 1.0);
  let ambientColor = mix(style.ambientBottom.xyz, style.ambientTop.xyz, t);
  let ambient = ambientColor * 0.08 * baseColor * ao;
  color = ambient + color * ao + input.vEmissive.xyz;

  color = max(color, vec3<f32>(0.0));
  let gamma = 2.2;
  let colorOut = pow(color, vec3<f32>(1.0 / gamma));
  return vec4<f32>(colorOut, input.vBaseColor.w);
}


