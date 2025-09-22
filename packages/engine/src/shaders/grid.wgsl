// Grid/overlay lines using common groups for consistency

struct VSIn {
  @location(0) position : vec3<f32>,
};

struct VSOut {
  @builtin(position) position : vec4<f32>,
};

// Reuse group index 1 for per-draw MVP/color to keep global layout coherent
@group(1) @binding(0) var<uniform> mvp : mat4x4<f32>;
@group(1) @binding(1) var<uniform> color : vec4<f32>;

@vertex
fn vs_main(input : VSIn) -> VSOut {
  var out : VSOut;
  out.position = mvp * vec4<f32>(input.position, 1.0);
  return out;
}

@fragment
fn fs_main() -> @location(0) vec4<f32> {
  return color;
}


