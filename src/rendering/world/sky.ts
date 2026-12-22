import * as THREE from 'three'
import { Random } from './mesh'

const noise = `
uniform sampler2D field;
float grain(vec2 p) { return texture2D(field, p/256.).r; }
float fbm(vec2 p) {
  return .49*grain(p)+.26*grain(p*2.13)+.145*grain(p*4.39)+.075*grain(p*8.9)+.03*grain(p*19.41);
}
`

// The horizon is painted at infinity. Closer slopes and buildings have actual parallax.
const coast = `
varying vec3 ray;
${noise}
void main(){
  vec3 d=normalize(ray);
  vec3 sun=normalize(vec3(-260.,185.,350.));
  float haze=exp(-7.2*max(0.,d.y));
  float glare=max(0.,dot(d,sun));
  vec3 horizon=mix(vec3(1.08,1.03,.96),vec3(1.62,1.16,.76),pow(glare,4.));
  vec3 col=mix(vec3(.035,.18,.45),horizon,haze);
  col+=vec3(1.3,.86,.41)*pow(glare,15.);
  vec2 clouds=d.xz/max(.035,d.y);
  vec2 p=clouds*vec2(1.4,2.8);
  float density=fbm(p+1.65*fbm(2.5*p));
  float veil=fbm(.65*p);
  float opacity=smoothstep(.515,.79,density*.66+veil*.34);
  float wisps=fbm(clouds*vec2(1.,13.)+density*2.);
  vec3 white=mix(vec3(1.21,1.31,1.4),vec3(2.8,2.1,1.45),pow(glare,3.));
  col=mix(col,white,smoothstep(.025,.17,d.y)*min(.91,opacity+smoothstep(.525,.91,wisps)*.35));
  col+=vec3(3.1,1.77,.78)*pow(glare,90.)+vec3(4.7,3.6,2.)*pow(glare,600.);
  col+=vec3(14.,13.,10.)*smoothstep(.99978,.99994,glare);
  if(d.y<.47){
    vec2 h=normalize(d.xz);
    float land=1.-smoothstep(.15,.95,h.x);
    for(int i=0;i<3;i++) {
      float layer=float(i);
      vec2 r=vec2(layer*19.,0.)+h*(5.5+1.7*layer);
      float n=fbm(r);
      float ridge=(.047+n*n*.36-layer*.045)*land;
      float height=d.y-ridge;
      if(height<0.){
        float side=fbm(r+vec2(-h.y,h.x)*.068-height*vec2(3.,6.));
        float shade=clamp(.5+(n-side)*3.2,.0,1.);
        vec3 forest=mix(vec3(.04,.092,.14),vec3(.24,.24,.16),shade);
        vec3 farColor=mix(vec3(.46,.55,.64),vec3(.98,.71,.51),pow(glare,4.));
        float depth=clamp(.77-.29*layer+exp(-16.*max(d.y,0.))*.23,0.,1.);
        col=mix(col,mix(forest,farColor,depth),smoothstep(.0,.002,-height));
      }
    }
  }
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const alps = `
varying vec3 ray;
${noise}
void main(){
  vec3 d=normalize(ray);
  vec3 sun=normalize(vec3(-180.,325.,210.));
  float glare=max(0.,dot(d,sun));
  vec2 h=normalize(d.xz);
  vec3 col=mix(vec3(.026,.15,.44),vec3(.89,1.,1.16),exp(-4.1*max(d.y,0.)));
  vec2 clouds=d.xz/max(d.y,.1);
  float curl=fbm(clouds*vec2(1.4,2.5)+1.5*fbm(4.*clouds));
  col=mix(col,vec3(1.34,1.55,1.72),smoothstep(.52,.73,curl));
  col+=vec3(1.1,1.,.91)*pow(glare,21.)+vec3(5.)*pow(glare,390.);
  col+=vec3(15.)*smoothstep(.99977,.99988,glare);
  if(d.y<.69) {
    for(int i=0;i<2;i++){
      float band=float(i);
      vec2 r=h*(5.8+band*1.8)+vec2(41.*band,3.);
      float summit=.074+.395*fbm(r)-.095*band;
      float ridge=summit-.093*abs(.5-fbm(3.*r))-.038*fbm(9.*r);
      float below=ridge-d.y;
      if(below<0.) continue;
      vec2 tangent=vec2(-h.y,h.x);
      vec2 p=r+h*(5.8*d.y)+tangent*(.43*fbm(r+h*(3.9*d.y)));
      float ravine=fbm(p*8.)+.26*fbm(41.*p);
      float slope=fbm((p+.027*tangent)*8.)-ravine+.13;
      float light=clamp(.52+3.7*slope,0.,1.);
      float snow=smoothstep(.17,.251,d.y+.11*(.5-ravine)+.19*slope+.032*fbm(57.*p));
      vec3 granite=mix(vec3(.067,.097,.17),vec3(.42,.41,.395),light);
      vec3 ice=mix(vec3(.44,.68,1.),vec3(2.95,2.86,2.5),light);
      vec3 rock=mix(granite,ice,snow);
      float mist=.09+exp(-7.6*max(0.,d.y))*.48+min(.21,below);
      col=mix(col,mix(rock,vec3(.62,.8,1.),mist),smoothstep(.0,.0015,below));
    }
  }
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const sunset = `
varying vec3 ray;
${noise}
void main(){
  vec3 d=normalize(ray);
  vec3 sun=normalize(vec3(240.,112.,360.));
  float glare=max(0.,dot(d,sun));
  float t=max(.0,d.y);
  vec3 colors=mix(vec3(.27,.135,.32),vec3(1.85,.54,.205),exp(-5.4*t));
  colors=mix(colors,vec3(2.38,1.1,.35),exp(-14.*t));
  vec2 p=d.xz/max(.03,t)*vec2(.91,4.);
  float wisps=fbm(p+1.7*fbm(1.4*p));
  colors=mix(colors,vec3(1.85,.84,.325),smoothstep(.52,.9,wisps)*smoothstep(.03,.23,t));
  colors+=vec3(1.2,.73,.15)*pow(glare,9.);
  colors+=vec3(2.6,1.46,.5)*pow(glare,100.)+vec3(2.1,.98,.09)*pow(glare,330.);
  colors+=vec3(17.,13.,6.)*smoothstep(.99925,.99945,glare);
  gl_FragColor=vec4(colors,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const water = `
varying vec3 pos;
${noise}
void main(){
  vec3 view=normalize(cameraPosition-pos);
  vec2 p=pos.xz*vec2(.28,1.9);
  float ripple=fbm(p)+.19*grain(p*4.1);
  float horizon=exp(-.002*length(cameraPosition-pos));
  vec3 deep=mix(vec3(.014,.104,.16),vec3(.023,.37,.43),ripple);
  vec3 sea=mix(vec3(.69,.8,.86),deep,horizon);
  float glint=max(dot(-view.xz,normalize(vec2(-260.,350.))),0.);
  sea+=vec3(1.,.84,.58)*pow(glint,12.)*(.1+5.*smoothstep(.72,.89,ripple));
  gl_FragColor=vec4(sea,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export function horizon(scene: THREE.Scene, id: 'costa' | 'alpine' | 'dunes' = 'costa') {
  const random = new Random(1919)
  const pixels = Uint8Array.from({ length: 256 * 256 }, () => random.next() * 256)
  const field = new THREE.DataTexture(pixels, 256, 256, THREE.RedFormat)
  field.wrapS = field.wrapT = THREE.RepeatWrapping
  field.magFilter = THREE.LinearFilter
  field.minFilter = THREE.LinearMipmapLinearFilter
  field.generateMipmaps = true
  field.needsUpdate = true
  const uniforms = { field: { value: field } }
  const dome = new THREE.Mesh(
    new THREE.BoxGeometry(),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 ray;
    void main(){
      ray=position;
      gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
    }`,
      fragmentShader: id === 'alpine' ? alps : id === 'dunes' ? sunset : coast,
    })
  )
  dome.frustumCulled = false
  dome.renderOrder = 100
  scene.add(dome)
  if (id !== 'costa') return
  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(4400, 4400),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `varying vec3 pos;
    void main(){
      pos=(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
    }`,
      fragmentShader: water,
    })
  )
  ocean.rotation.x = -Math.PI / 2
  ocean.position.y = -5.5
  ocean.renderOrder = 95
  scene.add(ocean)
}
