import * as T from 'three';

// The offline bake measures visibility in house coordinates every 8 cm.
// One trilinear fetch works for both eyes, the pond, the mirror and the photo camera.
const vertex = `
  #include <worldpos_vertex>
  villaPosition=(modelMatrix*vec4(transformed,1.)).xyz;
  villaPosition.y+=villaHeight;
  villaNormal=inverseTransformDirection(transformedNormal,viewMatrix);
`;

const diffuse = `
  #include <aomap_fragment>
  vec3 faceNormal=normalize(villaNormal);
  #ifdef DOUBLE_SIDED
    faceNormal*=faceDirection;
  #endif
  vec3 grid=(villaPosition+faceNormal*.096-vec3(-10.88,-.64,-18.4))/vec3(21.76,8.32,27.52);
  vec3 edge=min(grid,1.-grid)*vec3(21.76,8.32,27.52);
  float valid=villaState.z*smoothstep(.1,.44,min(edge.x,min(edge.y,edge.z)));
  vec4 field=texture(villaGrid,grid);
  float access=smoothstep(.24,.93,field.r);
  float opening=sqrt(max(.0,field.g));
  float contact=mix(.19,1.,access);
  float upperFloor=step(1.68,villaPosition.y);
  float nearDeck=(1.-smoothstep(.012,.041,abs(villaPosition.y-upperFloor*3.36)))*
    smoothstep(.66,.98,faceNormal.y);
  float foot=1.;
  if(nearDeck>.0) {
    vec2 groundUV=(villaPosition.xz+vec2(10.88,18.4))/vec2(21.76,27.52);
    vec2 ao=textureLod(villaGround,groundUV,0.).rg;
    foot=mix(1.,mix(ao.r,ao.g,upperFloor),nearDeck);
    contact*=foot;
  }
  float lightLevel=.46+.89*opening;
  vec3 skyTint=mix(vec3(1.02,.98,.94),vec3(.80,.97,1.21),opening);
  vec3 indirect=reflectedLight.indirectDiffuse;
  vec3 ambient=indirect*skyTint*lightLevel;
  float warm=(.36+villaState.x*.63+villaState.y*.86)*field.b;
  float bounce=(1.-villaState.w)*field.a*(1.-villaState.y);
  vec3 spill=warm*vec3(1.86,.88,.33)+bounce*vec3(1.06,.81,.56);
  ambient+=diffuseColor.rgb*spill*(1.-metalnessFactor);
  reflectedLight.indirectDiffuse=mix(indirect,ambient*contact,valid);
  reflectedLight.indirectSpecular*=mix(1.,contact*(.44+.65*opening),valid);
  reflectedLight.directDiffuse*=mix(1.,(.83+.56*access)*(.44+.56*foot),valid);
`;

// Integrate a blurred rectangular window in reflection space. Sized from the
// atrium glazing and the two side wings, with a broader lobe for rough lacquer.
const aperture = `
  vec3 eyeVilla=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
  vec3 nVilla=inverseTransformDirection(normal,viewMatrix);
  vec3 rayVilla=reflect(-eyeVilla,nVilla);
  float dist=clamp((villaPosition.z+2.15)/max(.095,-rayVilla.z),.0,18.);
  vec2 hit=villaPosition.xy+rayVilla.xy*dist;
  float upper=step(3.28,villaPosition.y);
  bool west=villaPosition.x < -3.4;
  bool east=villaPosition.x > 3.4;
  vec2 center=west ? mix(vec2(-7.36,1.87),vec2(-7.756,5.354),upper)
    : east ? vec2(6.95,5.30) : vec2(.1,3.1);
  vec2 halfSize=west ? mix(vec2(.81,.7),vec2(1.305,.70),upper)
    : east ? vec2(1.42,.96) : vec2(2.83,3.);
  vec2 deltaWindow=abs(hit-center)-halfSize;
  float blur=.08+roughnessFactor*dist*.58;
  vec2 coverage=1.-smoothstep(vec2(-blur),vec2(blur),deltaWindow);
  float pane=coverage.x*coverage.y*smoothstep(.0,.25,-rayVilla.z);
  pane*=smoothstep(-2.23,-2.,villaPosition.z)*(1.-smoothstep(4.65,5.2,villaPosition.z));
  pane*=1.-smoothstep(6.,13.,dist);
  pane*=east ? upper : 1.;
  float grazing=1.-max(0.,dot(nVilla,eyeVilla));
  float specularWeight=mix(.38,1.,pow(grazing,2.))*(1.-roughnessFactor*.71);
  vec3 paneLight=mix(vec3(.46,.63,.84),vec3(1.,.5,.21),villaState.x);
  paneLight=mix(paneLight,vec3(.038,.071,.15),villaState.y);
  reflectedLight.indirectSpecular+=paneLight*specularWeight*pane*contact*valid*(.26+.63*max(.0,faceNormal.y));
`;

const blade = `
  vec2 leafUV=villaLeafUV-vec2(2.,0.);
  float part=abs(leafUV.x-.5)*2.;
  float delta=leafUV.y-.19*part+.063*part*part;
  float veins=delta*12.+.24*sin(delta*12.)+.09*sign(leafUV.x-.5);
  float pitch=max(.001,fwidth(veins));
  float dVein=abs(fract(veins+.5)-.5);
  float ridge=(1.-smoothstep(.012,.025+pitch*.55,dVein))*(1.-smoothstep(.035,.36,pitch));
  float midrib=1.-smoothstep(.008,.033+fwidth(part),part);
  if(villaLeafUV.x>1.5){
    float wax=.81+.1*cos(veins*6.283)*(1.-smoothstep(.08,.46,pitch));
    vec3 bladeColor=vec3(wax)+vec3(.85,.68,.25)*(.64*midrib+.49*ridge*(1.-part*.63));
    bladeColor+=vec3(.17,.13,.04)*smoothstep(.91,1.,part);
    diffuseColor.rgb*=bladeColor;
  }
`;

const veil = `
  // Linen gathers scatter some light from the garden through their folds.
  float linen=(1.-smoothstep(.12,.22,abs(villaPosition.z+1.87)))*
    smoothstep(2.35,2.63,abs(villaPosition.x))*(1.-smoothstep(3.28,3.45,abs(villaPosition.x)));
  float sunlit=(.7-.59*villaState.y-.31*villaState.x)*(1.-.36*villaState.w);
  float rim=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),3.);
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*(sunlit*linen*vec3(1.,.89,.72)+
    (.06+.16*opening)*rim)*contact*valid;
`;

// Preserve midtone saturation as the specular highlights approach display white.
const highlights = `
  float peak=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
  float extra=max(0.,peak-.72);
  outgoingLight*=(1.-(extra*extra/(.28+extra))/max(.001,peak));
  #include <opaque_fragment>
`;

export function indirectLighting(root: T.Group, blend: T.Vector3) {
  const grid = new T.Data3DTexture(new Uint8Array([255, 128, 0, 0]), 1, 1, 1);
  grid.format = T.RGBAFormat;
  grid.minFilter = grid.magFilter = T.LinearFilter;
  grid.needsUpdate = true;
  const ground = new T.DataTexture(new Uint8Array([255, 255]), 1, 1, T.RGFormat);
  ground.name = 'villa-contact';
  ground.magFilter = ground.minFilter = T.LinearFilter;
  ground.needsUpdate = true;
  const villaHeight = { value: 0 };
  const state = new T.Vector4(blend.y, blend.z, 0, 0);
  const uniforms = {
    villaHeight,
    villaGrid: { value: grid },
    villaGround: { value: ground },
    villaState: { value: state },
  };
  const abort = new AbortController();
  let ready = false;

  async function read(name: string) {
    const response = await fetch('/villa/' + name + '.bin.gz', { signal: abort.signal });
    if (!response.ok || !response.body) return;
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
    const data = new Uint8Array(await new Response(stream).arrayBuffer());
    if (!abort.signal.aborted) return data;
  }
  async function load() {
    const data = await read('indirect');
    if (abort.signal.aborted || data?.length !== 272 * 104 * 344 * 4) return;
    grid.dispose();
    grid.image = { data, width: 272, height: 104, depth: 344 };
    grid.needsUpdate = true;
    ready = true;
    const contacts = await read('contact');
    if (abort.signal.aborted || contacts?.length !== 2176 * 2752 * 2) return;
    ground.dispose();
    ground.image = { data: contacts, width: 2176, height: 2752 };
    ground.needsUpdate = true;
  }
  if (typeof WebGL2RenderingContext !== 'undefined' && typeof DecompressionStream !== 'undefined')
    void load().catch(() => {
      // Unsupported browsers and offline loads retain the ordinary PBR lighting.
    });

  const materials = new Set<T.MeshStandardMaterial>();
  root.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh) || mesh instanceof T.InstancedMesh) return;
    const m = mesh.material;
    if (!(m instanceof T.MeshStandardMaterial) || m.transparent || materials.has(m)) return;
    if (!/^(villa-|courtyard-|garden-bark)/.test(m.name)) return;
    materials.add(m);
    const specular = /^(villa-(wood|tile|metal|ceramic)|courtyard-cedar)$/.test(m.name)
      ? aperture
      : m.name === 'villa-textile'
        ? veil
        : '';
    const contrast =
      m.name === 'villa-plaster'
        ? 0.48
        : m.name === 'villa-wood'
          ? 0.76
          : m.name === 'courtyard-cedar'
            ? 0.65
            : 1;
    const albedo = `
      #include <map_fragment>
      #ifdef USE_MAP
        diffuseColor.rgb=mix(${m.name === 'courtyard-cedar' ? 'vec3(.133,.054,.023)' : 'vec3(.88)'},diffuseColor.rgb,${contrast.toFixed(2)});
      #endif
    `;
    const leaf = m.name === 'villa-foliage';
    const fabric = m.name === 'villa-textile';
    const map = '#include <map_fragment>';
    // Retain the scanned yarn's darker gaps even under diffuse skylight.
    const fabricMap =
      map + '\n diffuseColor.rgb=max(vec3(.0),vec3(.88)+1.58*(diffuseColor.rgb-vec3(.88)));';
    const key = m.customProgramCacheKey();
    const previous = m.onBeforeCompile;
    m.customProgramCacheKey = () => key + '-villa-volume-v2-' + m.name;
    m.onBeforeCompile = (shader, renderer) => {
      previous.call(m, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      const varyings =
        'varying vec3 villaPosition, villaNormal;\n' + (leaf ? 'varying vec2 villaLeafUV;\n' : '');
      shader.vertexShader =
        varyings +
        'uniform float villaHeight;\n' +
        shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          vertex + (leaf ? 'villaLeafUV=uv;\n' : ''),
        );
      shader.fragmentShader =
        varyings +
        'uniform highp sampler3D villaGrid; uniform sampler2D villaGround; uniform vec4 villaState;\n' +
        shader.fragmentShader
          .replace('#include <aomap_fragment>', diffuse + specular)
          .replace(map, leaf ? map + blade : fabric ? fabricMap : contrast < 1 ? albedo : map)
          .replace('#include <opaque_fragment>', highlights);
    };
  });
  return {
    update(elevation: number, overcast: number, dt: number) {
      villaHeight.value = elevation;
      state.set(blend.y, blend.z, ready ? Math.min(1, state.z + dt * 2.5) : 0, overcast);
    },
    dispose() {
      abort.abort();
      ground.dispose();
      grid.dispose();
    },
  };
}
