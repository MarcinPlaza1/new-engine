import { mat4, vec3 } from "gl-matrix";

export class PerspectiveCamera {
  public position: vec3 = vec3.fromValues(4, 3, 6);
  public target: vec3 = vec3.fromValues(0, 0, 0);
  public up: vec3 = vec3.fromValues(0, 1, 0);
  public fov = (60 * Math.PI) / 180;
  public aspect = 1;
  public near = 0.1;
  public far = 100;

  get viewMatrix(): mat4 {
    const view = mat4.create();
    mat4.lookAt(view, this.position, this.target, this.up);
    return view;
  }

  get projectionMatrix(): mat4 {
    const projection = mat4.create();
    mat4.perspective(projection, this.fov, this.aspect, this.near, this.far);
    return projection;
  }
}
