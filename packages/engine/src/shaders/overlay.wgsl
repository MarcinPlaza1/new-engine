struct VSIn {
  @location(0) position : vec3<f32>,
};

struct VSOut {
  @builtin(position) position : vec4<f32>,
};

@group(0) @binding(0) var<uniform> mvp : mat4x4<f32>;
@group(0) @binding(1) var<uniform> color : vec4<f32>;

@vertex
fn vs_main(input : VSIn) -> VSOut {
  var out : VSOut;
  out.position = mvp * vec4<f32>(input.position, 1.0);
  return out;
}

@fragment
fn fs_main() -> @location(0) vec4<f32> {
  return color; // translucent cyan configured by CPU
}


