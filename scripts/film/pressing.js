// The cuts of a vinyl record open out into a moving loop. Each cut is a
// bevelled annulus, oriented to the local tangent of a travelling wave.
import * as T from "three";
import { tau, ease, mix } from "./groove.js";
export function pressing(renderer) {
  const scene = new T.Scene(),
    lens = new T.PerspectiveCamera(34, 16 / 9, 0.05, 100);
  const paint = { value: 0 };
  const backdrop = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { paint },
      depthWrite: false,
      depthTest: false,
      vertexShader: "varying vec2 p;void main(){p=position.xy;gl_Position=vec4(p,.99,1.);}",
      fragmentShader: `varying vec2 p;uniform float paint;
    void main(){
      float fall=1.0-.10*dot(p,p)+.05*p.y;
      vec3 base=mix(vec3(.95,.96,.97),vec3(1.0,.26,.092),paint);
      vec2 b=(p-vec2(.05,-.81))*vec2(1.6,12.);
      gl_FragColor=vec4(base*fall*(1.-.27*exp(-dot(b,b))),1.);
    }`,
    }),
  );
  backdrop.renderOrder = -100;
  backdrop.frustumCulled = false;
  scene.add(backdrop);
  const geometry = new T.LatheGeometry(
    [
      [0.48, -0.029],
      [0.99, -0.029],
      [0.998, -0.023],
      [1, -0.014],
      [1, 0.014],
      [0.998, 0.023],
      [0.99, 0.029],
      [0.48, 0.029],
      [0.467, 0.021],
      [0.464, -0.015],
      [0.48, -0.029],
    ].map(([x, y]) => new T.Vector2(x, y)),
    112,
  );
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexShader: `varying vec3 n,v,albedo;varying vec2 xy;
    void main(){
      vec4 point=modelViewMatrix*instanceMatrix*vec4(position,1.);
      v=-point.xyz;n=normalMatrix*mat3(instanceMatrix)*normal;
      albedo=instanceColor;xy=position.xz;
      gl_Position=projectionMatrix*point;
    }`,
    fragmentShader: `varying vec3 n,v,albedo;varying vec2 xy;
    float strip(float a,float b,float w){return exp(-pow(abs(a-b)/w,2.));}
    void main(){
      vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.),V=normalize(v),R=reflect(-V,N);
      float edge=pow(1.-abs(dot(N,V)),3.);
      float ao=.48+.52*smoothstep(.56,.98,length(xy));
      float seam=.945+.055*sin(length(xy)*170.);
      float base=(.47+.27*dot(N,normalize(vec3(-.56,.63,.42)))+.22*edge);
      vec3 c=albedo*base*1.26;
      float panel=strip(R.y,.36,.155)*.54+strip(R.x,-.56,.094)*.44+
        strip(R.x,.87,.11)*.42+strip(R.y,.88,.05)*.49;
      c+=vec3(1.,.16,.025)*strip(R.y,-.62,.23)*.36;
      c+=panel*mix(vec3(.84,.91,1.),albedo,.24);
      c+=edge*vec3(.33,.31,.29);
      gl_FragColor=vec4(c*ao*seam,1.);
    }`,
  });
  const count = 128;
  const stack = new T.InstancedMesh(geometry, material, count);
  stack.frustumCulled = false;
  scene.add(stack);
  const obj = new T.Object3D(),
    axis = new T.Vector3(0, 1, 0);
  const a = new T.Vector3(),
    b = new T.Vector3(),
    normal = new T.Vector3();
  return (t) => {
    const loop = t >= 24;
    const u = t - (loop ? 24 : 22),
      phase = tau * u;
    paint.value = loop ? 1 : 0;
    const kick = Math.exp(-10 * (u % 0.5));
    const travel = ease(u, -0.23, 2.45);
    const path = (p, vec) => {
      if (loop) {
        const r = 1.69 + 0.76 * Math.cos(3 * p);
        return vec.set(r * Math.sin(p * 2), r * Math.cos(p * 2), 0.94 * Math.sin(3 * p));
      }
      return vec.set(
        (p - Math.PI) * 1.56,
        0.46 * Math.sin(p * 2 + phase * 0.58),
        0.65 * Math.cos(p * 2 + phase * 0.58),
      );
    };
    for (let i = 0; i < count; i++) {
      const p = tau * (i / count + (loop ? u * 0.038 : 0));
      path(p, obj.position);
      normal.subVectors(path(p + 0.001, a), path(p - 0.001, b)).normalize();
      obj.quaternion.setFromUnitVectors(axis, normal);
      const r = loop
        ? 0.6 + 0.088 * Math.cos(3 * p - phase) + kick * 0.04
        : 1.22 + 0.24 * Math.sin(3 * p - phase) + 0.13 * kick;
      obj.scale.set(r, loop ? 1.48 : 0.97, r);
      obj.updateMatrix();
      stack.setMatrixAt(i, obj.matrix);
      const highlight = (i + 16 * u) % 32;
      const accent = ease(highlight, 0, 1) * (1 - ease(highlight, 4, 5));
      const white = 0.92 * ease(highlight, 4, 5) * (1 - ease(highlight, 5, 6));
      const color = [
        0.048 + 1.12 * accent + white,
        0.05 + 0.185 * accent + white,
        0.057 + 0.008 * accent + white,
      ];
      stack.setColorAt(i, new T.Color(...color));
    }
    stack.instanceMatrix.needsUpdate = stack.instanceColor.needsUpdate = true;
    if (loop) {
      stack.rotation.set(0.5 * (1 - travel), -0.84 + 1.26 * travel, -0.58 + 1.72 * travel);
      lens.position.set(0, 0, mix(6.38, 11.82, travel) + kick * 0.06);
    } else {
      stack.rotation.set(0.18, -0.48 + travel * 0.78, 0.23 - 0.46 * travel);
      lens.position.set(0.7 - 0.86 * travel, 0.48, mix(4.45, 7.95, travel) + kick * 0.06);
    }
    lens.lookAt(0, 0, 0);
    renderer.render(scene, lens);
  };
}
