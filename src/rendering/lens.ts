import * as T from 'three'

// The camera sits about 6 m from the parked car. Blur only outside its depth
// range so the nose, cockpit and rear wing remain in focus throughout the pan.
const fragmentShader = `
uniform sampler2D image;
uniform sampler2D depthBuffer;
uniform vec2 pixel;
uniform float velocity;
uniform bool menu;
varying vec2 st;
float noise(vec2 p) {
  return fract(52.982 * fract(dot(p,vec2(.06711,.005837))));
}
void main() {
  vec2 delta = st - vec2(.5,.61);
  float grain = noise(gl_FragCoord.xy);
  float distance = .065 / max(.00001, 1.0 - texture2D(depthBuffer,st).x);
  vec3 col = texture2D(image,st).rgb;
  if (menu) {
    float defocus = smoothstep(8.8, 18., distance) + .5*(1.-smoothstep(1.,4.,distance));
    if(defocus > .02) {
      vec2 off = vec2(cos(grain*6.28),sin(grain*6.28));
      vec2 radius = vec2(pixel.x/pixel.y,1.) * defocus * .008;
      vec3 sum = col;
      for(int i=0;i<24;i++) {
        off = mat2(-.73737,.67549,-.67549,-.73737)*off;
        sum += texture2D(image,st + radius*off*sqrt((float(i)+.5)/24.)).rgb;
      }
      col = sum/25.;
    }
    vec2 flare = (st-vec2(.75,.64))*vec2(1.5,1.);
    col += vec3(1.,.57,.24) * exp(-9.*length(flare)) * (.22+.64*defocus);
  } else {
    float amount = smoothstep(.22,.69,length(delta)) * smoothstep(.2,.95,velocity)
        * (1.-smoothstep(25.,150.,distance));
    if (amount>.01) {
      vec2 size = delta*amount*.025;
      vec3 smear = vec3(0.);
      for(int i=0;i<6;i++) smear+=texture2D(image,st+size*((float(i)+grain)/6.-.5)).rgb;
      col=mix(col,smear/6.,.78*amount);
    }
  }
  col *= 1.04 - .33*dot(delta,delta);
  gl_FragColor = vec4(col,1.);
  #include <tonemapping_fragment>
  gl_FragColor.rgb = max(vec3(0.), (gl_FragColor.rgb-.16)*1.035+.16);
  gl_FragColor.rgb += vec3(.001,.004,.009) * (1.-smoothstep(0.,.4,gl_FragColor.g));
  #include <colorspace_fragment>
  gl_FragColor.rgb += (grain-.5)*.009;
}`

export class Lens {
  private target = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    samples: 4,
    depthTexture: new T.DepthTexture(1, 1),
  })
  private uniforms = {
    image: { value: this.target.texture },
    depthBuffer: { value: this.target.depthTexture },
    pixel: { value: new T.Vector2() },
    velocity: { value: 0 },
    menu: { value: false },
  }
  private camera = new T.OrthographicCamera()
  private pass = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: this.uniforms,
      depthWrite: false,
      depthTest: false,
      vertexShader: 'varying vec2 st; void main(){st=uv; gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader,
    })
  )

  draw(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.Camera, menu: boolean, speed: number) {
    const { width, height } = renderer.domElement
    this.target.setSize(width, height)
    this.uniforms.pixel.value.set(1 / width, 1 / height)
    this.uniforms.velocity.value = speed / 89
    this.uniforms.menu.value = menu
    renderer.setRenderTarget(this.target)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    renderer.render(this.pass, this.camera)
  }
}
