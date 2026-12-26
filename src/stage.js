// Escena, estilos de render y cámara física. Una sola escena sirve al estudio, al monitor y a la exportación.
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { FPS, LIGHTING, LIGHT_TYPES, RAD, isSet, anchor, isBackdrop, isPerson, headingAt, isVisible, poseAt, sample, speedAt, strideAt } from './model.js';
import { BUILD } from './proxies.js';
import { buildBody, solidGeometry } from './body.js';
import { buildGeometry } from './build.js';
import { wearParts } from './kit.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { applyPose } from './rig.js';
import { idColor } from './prompt.js';
import { unproject } from './photo.js';

const DEPTH = new T.ShaderMaterial({
  uniforms: { near: { value: 0.5 }, far: { value: 5000 } }, side: T.DoubleSide,
  vertexShader: `#include <common>
  #include <skinning_pars_vertex>
  varying float vD;
  void main(){
    #include <skinbase_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
    vD=-mvPosition.z; }`,
  fragmentShader: `uniform float near,far; varying float vD; void main(){ float i=(1./max(vD,near)-1./far)/(1./near-1./far); gl_FragColor=vec4(vec3(clamp(i,0.,1.)),1.); }`,
});
const QUAD_VS = 'varying vec2 u; uniform float flip; void main(){ u=vec2(uv.x,mix(uv.y,1.-uv.y,flip)); gl_Position=vec4(position.xy,0.,1.); }';

export class Stage {
  constructor(canvas) {
    this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFShadowMap; this.r.autoClear = false;
    this.scene = new T.Scene(); this.nodes = new Map(); this.models = new Map(); this.textures = new Map(); this.assets = new Map(); this.mode = 'proxy';
    this.root = new T.Group(); this.helpers = new T.Group(); this.scene.add(this.root, this.helpers);
    this.hemi = new T.HemisphereLight(); this.sun = new T.DirectionalLight(); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.ground = new T.Mesh(new T.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ roughness: 1 })); this.ground.receiveShadow = true; this.scene.add(this.ground);
    this.sky = new T.Mesh(new T.SphereGeometry(900, 32, 20), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { top: { value: new T.Color() }, hor: { value: new T.Color() } }, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `uniform vec3 top,hor; varying vec3 d; void main(){ float h=clamp(normalize(d).y,0.,1.); gl_FragColor=vec4(mix(hor,top,pow(h,.62)),1.);
    #include <colorspace_fragment>
    }` }));
    this.sky.renderOrder = -10; this.sky.frustumCulled = false; this.scene.add(this.sky); this.scene.fog = new T.FogExp2(0, 0);
    this.cam = new T.PerspectiveCamera(50, 1, 0.05, 2000);
    const quad = fs => { const m = new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { map: { value: null }, k: { value: 1 }, raw: { value: 0 }, flip: { value: 0 } }, vertexShader: QUAD_VS, fragmentShader: 'uniform sampler2D map; uniform float k,raw; varying vec2 u; ' + fs }), q = new T.Mesh(new T.PlaneGeometry(2, 2), m); q.frustumCulled = false; const s = new T.Scene(); s.add(q); return { m, s }; };
    this.add = quad('void main(){ gl_FragColor=vec4(texture2D(map,u).rgb*k,1.); }'); this.add.m.blending = T.CustomBlending; this.add.m.blendSrc = this.add.m.blendDst = T.OneFactor; this.add.m.blendEquation = T.AddEquation;
    this.out = quad('vec3 s(vec3 c){ return mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c)); } void main(){ vec3 c=clamp(texture2D(map,u).rgb*k,0.,1.); gl_FragColor=vec4(mix(s(c),c,raw),1.); }');
    this.flat = new T.Camera(); this.rts = new Map(); this.mats = new Map();
    this.loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  }
  rt(key, w, h, o) { let t = this.rts.get(key); if (!t || t.width !== w || t.height !== h) { t?.dispose(); t = new T.WebGLRenderTarget(w, h, o); this.rts.set(key, t); } return t; }

  async loadModel(asset) {
    if (this.models.has(asset.id)) return this.models.get(asset.id);
    const b = asset.bytes, buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), plain = () => new T.MeshStandardMaterial({ color: '#b8bcc4', roughness: 0.9, flatShading: true, side: T.DoubleSide }); let g;
    if (/\.obj$/i.test(asset.name)) { g = { scene: new OBJLoader().parse(new TextDecoder().decode(b)), animations: [] }; g.scene.traverse(x => { if (x.isMesh) x.material = plain(); }); } else if (/\.stl$/i.test(asset.name)) { g = { scene: new T.Group().add(new T.Mesh(new STLLoader().parse(buf).rotateX(-Math.PI / 2), plain())), animations: [] }; } else g = await this.loader.parseAsync(buf, '');
    let faces = 0; g.scene.traverse(x => { if (x.isMesh) faces += x.geometry.attributes.position?.count || 0; }); if (!faces) throw new Error('el archivo no contiene ninguna malla');
    const box = new T.Box3().setFromObject(g.scene, true), size = box.getSize(new T.Vector3()), c = box.getCenter(new T.Vector3());
    const m = { scene: g.scene, clips: g.animations, size: size.toArray(), off: [-c.x, -box.min.y, -c.z] }; this.models.set(asset.id, m); return m;
  }
  texture(id) {
    if (this.textures.has(id)) return this.textures.get(id);
    const t = new T.Texture(); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; this.textures.set(id, t); const a = this.assets.get(id);
    t.ready = a ? createImageBitmap(new Blob([a.bytes], { type: a.mime }), { imageOrientation: 'flipY' }).then(b => { t.image = b; t.flipY = false; t.needsUpdate = true; this.onready?.(); }) : Promise.resolve();
    return t;
  }
  async ready(p) { for (const o of p.objects) { if (o.depth && this.assets.has(o.depth)) await this.texture(o.depth).ready; if (o.type === 'model' && this.assets.has(o.asset)) await this.loadModel(this.assets.get(o.asset)); if (o.type === 'image') await this.texture(o.asset).ready; if (o.skin) await this.texture(o.skin).ready; } this.sync(p); }

  build(o) {
    const group = new T.Group(), inner = new T.Group(); group.add(inner); let extra = {};
    if (o.type === 'image') this.buildImage(inner, o);
    else if (o.type === 'build') { const m = new T.Mesh(buildGeometry(o.parts, o.white, o.isSet), new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, side: T.DoubleSide })); m.castShadow = !o.shell; m.receiveShadow = true; m.userData.keep = m.userData.toned = true; inner.add(m); }
    else if (o.type === 'human') { extra = { rig: buildBody(inner, o, !o.white && o.skin && o.finish !== 'plano' && this.assets.has(o.skin) ? this.texture(o.skin) : null) }; for (const [bone, parts] of wearParts(o.body?.wear)) { const m = new T.Mesh(buildGeometry(parts, o.white), new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 })); m.castShadow = m.receiveShadow = true; m.userData.keep = m.userData.toned = true; extra.rig[bone].add(m); } }
    else if (o.type === 'model') {
      const m = this.models.get(o.asset);
      if (m) { const s = cloneSkinned(m.scene), k = o.size[1] / (m.size[1] || 1), w = new T.Group(); w.position.set(...m.off); w.add(s); inner.scale.setScalar(k); inner.add(w); s.traverse(x => { if (x.isMesh) { x.castShadow = x.receiveShadow = true; x.material = Array.isArray(x.material) ? x.material.map(y => y.clone()) : x.material.clone(); if (x.isSkinnedMesh) x.frustumCulled = false; } }); if (m.clips.length) { const mixer = new T.AnimationMixer(s), clip = m.clips.find(c => c.name === o.clip) || (o.clip === '' ? null : m.clips[0]); if (clip) mixer.clipAction(clip).play(); extra = { mixer: clip && mixer }; } }
      else BUILD.box(inner, { ...o, color: '#7a5560' });
    } else extra = BUILD[o.type](inner, o) || {};
    inner.traverse(x => { if (x.isMesh || x.isSprite) { x.userData.base = x.material; x.userData.id = o.id; } });
    return { group, inner, ...extra };
  }
  buildImage(inner, o) {
    if (o.solid) {
      const c = this.depthData(o.asset, 1024), d = o.depth && this.assets.has(o.depth) ? this.depthData(o.depth) : null, px = (m, u, v) => (Math.min(m.height - 1, Math.floor(v * m.height)) * m.width + Math.min(m.width - 1, Math.floor(u * m.width))) * 4; if (!c) return;
      const m = new T.Mesh(solidGeometry((u, v) => c.data[px(c, u, v) + 3] / 255, (u, v) => { if (!d) return 0.7; const i = px(d, u, v); return (d.data[i] * 256 + d.data[i + 1]) / 65535; }, o.size, o.relief || o.size[1] * 0.3), new T.MeshStandardMaterial({ map: this.texture(o.asset), vertexColors: true, flatShading: true, roughness: 0.9 })); m.castShadow = m.receiveShadow = true; m.userData.keep = true; return void inner.add(m);
    }
    const [w, h] = o.size, map = o.asset ? this.texture(o.asset) : null, place = o.mode === 'lugar' && o.scene, D = (place || o.relief) && o.depth && this.assets.has(o.depth) ? this.depthData(o.depth) : null; let g = new T.PlaneGeometry(w, h, 1, 1);
    if (D) {
      const n = place ? (o.facet ? 60 : 320) : 200, m = Math.max(2, Math.round((n * D.height) / D.width)); g = new T.PlaneGeometry(w, h, n, m); const a = g.attributes.position, uv = g.attributes.uv; if (o.facet) for (let i = 0; i < uv.count; i++) { const x = uv.getX(i), y = uv.getY(i), h = k => ((Math.sin(i * k) * 43758.5) % 1) * 0.42; if (x > 0.001 && x < 0.999) uv.setX(i, x + h(12.9898) / n); if (y > 0.001 && y < 0.999) uv.setY(i, y + h(78.233) / m); }
      for (let i = 0; i < a.count; i++) { const x = Math.round(uv.getX(i) * (D.width - 1)), y = Math.round((1 - uv.getY(i)) * (D.height - 1)), k = (y * D.width + x) * 4, d = (D.data[k] * 256 + D.data[k + 1]) / 65535; if (place) { const v = unproject(place, uv.getX(i) * 2 - 1, uv.getY(i) * 2 - 1, d); a.setXYZ(i, v[0] - place.center[0], v[1] - place.center[1], v[2] - place.center[2]); } else a.setZ(i, (d - 0.5) * o.relief); }
      g.computeVertexNormals(); g.computeBoundingSphere();
    }
    if (!(place && D)) g.translate(0, h / 2, 0);
    if (o.facet && place && D) {
      const c = this.depthData(o.asset, 1024); if (c) { g = g.toNonIndexed(); const uv = g.attributes.uv, col = new Float32Array(uv.count * 3), t = new T.Color(); for (let i = 0; i < uv.count; i += 3) { let r = 0, q = 0, b = 0, n = 0; for (const [wa, wb] of [[0.33, 0.33], [0.6, 0.2], [0.2, 0.6], [0.2, 0.2]]) { const wc = 1 - wa - wb, x = Math.min(c.width - 1, Math.floor((uv.getX(i) * wa + uv.getX(i + 1) * wb + uv.getX(i + 2) * wc) * c.width)), y = Math.min(c.height - 1, Math.floor((1 - uv.getY(i) * wa - uv.getY(i + 1) * wb - uv.getY(i + 2) * wc) * c.height)), k = (y * c.width + x) * 4; r += c.data[k]; q += c.data[k + 1]; b += c.data[k + 2]; n += 255; } t.setRGB(r / n, q / n, b / n, T.SRGBColorSpace); for (let k = 0; k < 3; k++) t.toArray(col, (i + k) * 3); } g.setAttribute('color', new T.BufferAttribute(col, 3)); const m = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, fog: false })); m.userData.keep = true; return void inner.add(m); }
    }
    const back = o.mode === 'fondo' || place, m = new T.Mesh(g, new T.MeshBasicMaterial({ map, side: T.DoubleSide, transparent: !back, alphaTest: back ? 0 : 0.35, fog: !back })); m.castShadow = !back; m.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map, alphaTest: 0.4 }); inner.add(m);
  }
  depthData(id, cap = 1e5) { const t = this.texture(id); if (!t.image) { t.ready.then(() => { for (const n of this.nodes.values()) if (n.wait?.includes(id)) n.sig = ''; if (t.image && this.last) this.sync(this.last); this.onready?.(); }); return null; } if (!t.data) { const c = document.createElement('canvas'); const k = Math.min(1, cap / Math.max(t.image.width, t.image.height)); c.width = Math.round(t.image.width * k); c.height = Math.round(t.image.height * k); const x = c.getContext('2d'); x.translate(0, c.height); x.scale(1, -1); x.drawImage(t.image, 0, 0, c.width, c.height); t.data = x.getImageData(0, 0, c.width, c.height); } return t.data; }

  dispose(n) { n.group.removeFromParent(); n.inner.traverse(x => { if (x.geometry && !x.geometry.userData.shared && !x.isSprite) x.geometry.dispose(); if (x.userData.base) for (const m of [x.userData.base].flat()) m.dispose(); if (x.isInstancedMesh) x.dispose(); x.skeleton?.dispose(); if (x.shadow) x.shadow.dispose?.(); }); }
  // Reconstruye solo lo que cambió de forma.
  sync(p) {
    this.last = p;
    const ids = new Set(p.objects.map(o => o.id)); let dirty = false;
    for (const [id, n] of this.nodes) if (!ids.has(id)) { this.dispose(n); this.nodes.delete(id); dirty = true; }
    for (const o of p.objects) {
      const sig = JSON.stringify([o.type, o.color, o.size, o.asset, o.clip, o.mode, o.relief, o.depth, o.scene, o.open, o.power, o.solid, o.facet, o.skin, o.finish, o.body, o.colors, o.parts, o.white, o.isSet, o.type === 'model' && this.models.has(o.asset)]); let n = this.nodes.get(o.id);
      if (n?.sig !== sig) { if (n) { for (const c of [...n.group.children]) if (c !== n.inner) this.root.add(c); this.dispose(n); } n = this.build(o); n.sig = sig; n.wait = [o.depth, o.asset]; this.nodes.set(o.id, n); dirty = true; }
    }
    for (const o of p.objects) { const n = this.nodes.get(o.id), par = this.nodes.get(o.parent), to = par ? (o.bone && par.rig ? par.rig.grip[o.bone] || par.rig[o.bone] || par.group : par.group) : this.root; if (n.group.parent !== to) to.add(n.group); n.boned = !!(par?.rig && o.bone); }
    if (dirty) this.setMode(p, this.mode, true); return dirty;
  }
  setMode(p, mode, force) {
    const key = mode + (mode === 'id' ? p.objects.map(o => o.id).join() : ''); if (this.modeKey === key && !force) return; this.modeKey = key; this.mode = mode;
    const cached = (k, f) => this.mats.get(k) || (this.mats.set(k, f()), this.mats.get(k));
    for (const o of p.objects) {
      const n = this.nodes.get(o.id); if (!n) continue; const set = isSet(o) || isBackdrop(o), flatPic = o.type === 'image' && !o.solid;
      n.inner.traverse(x => {
        const b = x.userData.base, pic = flatPic && !!b?.map; if (!b) return; x.visible = !(x.userData.fx && !['proxy', 'textured'].includes(mode));
        const cut = pic ? { map: b.map, alphaTest: 0.5 } : {};
        const solidWhite = o.white && !x.userData.toned && !pic && !x.isSprite && !LIGHT_TYPES.has(o.type) && (mode === 'proxy' || mode === 'textured');
        if (solidWhite) x.material = cached('white' + set, () => new T.MeshStandardMaterial({ color: set ? '#d2d1cc' : '#f6f5f1', roughness: 0.95, flatShading: true, side: T.DoubleSide }));
        else if (mode === 'textured' || (pic || x.userData.keep) && mode === 'proxy') x.material = b;
        else if (mode === 'proxy') x.material = [b].flat().some(m => m.map) ? cached('p' + o.color, () => new T.MeshStandardMaterial({ color: o.color, roughness: 0.85, side: T.DoubleSide })) : b;
        else if (x.isSprite) return;
        else if (mode === 'clay') x.material = pic ? b : cached('clay' + !!b.flatShading, () => new T.MeshStandardMaterial({ color: '#b9b7b2', roughness: 0.95, side: T.DoubleSide, flatShading: !!b.flatShading }));
        else if (mode === 'depth') x.material = pic ? cached('d' + o.asset, () => new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { near: DEPTH.uniforms.near, far: DEPTH.uniforms.far, map: { value: b.map } }, vertexShader: 'varying vec2 u; varying float vD; void main(){ u=uv; vec4 q=modelViewMatrix*vec4(position,1.); vD=-q.z; gl_Position=projectionMatrix*q; }', fragmentShader: 'uniform sampler2D map; varying vec2 u; ' + DEPTH.fragmentShader.replace('{', '{ if(texture2D(map,u).a<.5) discard; ') })) : DEPTH;
        else { const col = mode === 'id' ? idColor(p, o)[0] : set ? '#c2c2c2' : isPerson(o) || ['crowd', 'animal'].includes(o.type) ? '#050505' : '#5a5a5a'; x.material = pic ? new T.MeshBasicMaterial({ color: col, alphaMap: null, side: T.DoubleSide, fog: false, ...cut, onBeforeCompile: s => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'vec4 q=texture2D(map,vMapUv); diffuseColor.a*=q.a;'); } }) : cached(mode + col, () => new T.MeshBasicMaterial({ color: col, side: T.DoubleSide, fog: false })); }
      });
    }
  }
  light(p, shot, mode, focus) {
    const L = LIGHTING[shot?.light || p.light], flat = ['id', 'depth', 'silhouette'].includes(mode); let sky = { clay: '#cfcdc8', id: '#ffffff', depth: '#000000', silhouette: '#ffffff' }[mode]; const place = p.objects.find(o => o.mode === 'lugar' && o.visible)?.scene?.sky; if (!sky && place) sky = place;
    this.sky.material.uniforms.top.value.set(sky || L.top); this.sky.material.uniforms.hor.value.set(sky || L.hor);
    this.scene.fog.color.set(sky || L.hor); this.scene.fog.density = flat ? 0 : mode === 'clay' ? L.fog * 0.5 : L.fog;
    this.sun.color.set(mode === 'clay' ? '#ffffff' : L.sun); this.sun.intensity = L.int; this.hemi.color.set(mode === 'clay' ? '#ffffff' : L.hor); this.hemi.groundColor.set(mode === 'clay' ? '#8c8a86' : L.ground); this.hemi.intensity = L.amb;
    const a = L.az * RAD, e = L.el * RAD, d = new T.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)), c = focus || new T.Vector3(), R = Math.min(90, Math.max(14, (this.reach || 20) * 1.6)), q = (R * 2) / 1024;
    this.sun.target.position.set(Math.round(c.x / q) * q, 0, Math.round(c.z / q) * q); this.sun.position.copy(this.sun.target.position).addScaledVector(d, 160); this.sun.target.updateMatrixWorld();
    const s = this.sun.shadow.camera; if (s.right !== R) { s.left = s.bottom = -R; s.right = s.top = R; s.near = 1; s.far = 420; s.updateProjectionMatrix(); }
    this.ground.visible = p.ground; if (mode === 'depth') this.ground.material = DEPTH; else { this.ground.material = this.groundMat ||= new T.MeshStandardMaterial({ roughness: 1 }); if (mode === 'id' || mode === 'silhouette') this.ground.material = this.groundFlat ||= new T.MeshBasicMaterial({ color: '#dfe1e4', fog: false }); else this.ground.material.color.set(mode === 'clay' ? '#a9a7a2' : L.ground); }
  }
  // Coloca todo en el fotograma f (admite decimales para el desenfoque de movimiento).
  pose(p, f) {
    for (const o of p.objects) {
      const n = this.nodes.get(o.id); if (!n) continue; const k = sample(o, f); n.group.visible = isVisible(o, f);
      n.group.position.set(...k.p); n.group.rotation.set(k.r[0] * RAD, headingAt(o, f) * RAD, k.r[2] * RAD, 'YXZ'); n.group.scale.set(...k.s); if (n.boned) { const par = this.nodes.get(o.parent), inv = 1 / (par.rig.root.scale.x || 1); n.group.position.multiplyScalar(inv); n.group.scale.multiplyScalar(inv); }
      if (n.mixer) n.mixer.setTime(Math.max(0, f / FPS) * (o.rate ?? 1));
      if (n.rig) {
        let look = null; const t = o.lookAt && p.objects.find(x => x.id === o.lookAt);
        if (t) { const a = anchor(p, o, f), d = anchor(p, t, f).sub(a), yaw = T.MathUtils.euclideanModulo(Math.atan2(d.x, d.z) / RAD - headingAt(o, f) + 180, 360) - 180; look = { yaw: T.MathUtils.clamp(yaw, -78, 78), pitch: T.MathUtils.clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)) / RAD, -45, 45) }; }
        applyPose(n.rig, poseAt(o, f), speedAt(o, f), strideAt(o, f), o.size[1], look);
      }
    }
    this.scene.updateMatrixWorld();
  }
  billboards(p, pos) { for (const o of p.objects) if (o.type === 'image' && o.billboard) { const n = this.nodes.get(o.id), w = n.group.getWorldPosition(new T.Vector3()); n.group.rotation.set(0, Math.atan2(pos.x - w.x, pos.z - w.z), 0); n.group.updateMatrixWorld(); } }
  setCam(c, lens = [0, 0]) {
    const C = this.cam, n = Math.min(0.05, Math.max(0.01, c.focus * 0.05)), P = C.projectionMatrix.makePerspective(-c.tanH * n, c.tanH * n, c.tanV * n, -c.tanV * n, n, 2000); C.near = n; C.far = 2000;
    C.position.copy(c.pos).add(new T.Vector3(lens[0], lens[1], 0).applyQuaternion(c.q)); C.quaternion.copy(c.q);
    P.elements[8] = -(lens[0] / c.focus) * P.elements[0]; P.elements[9] = -(lens[1] / c.focus) * P.elements[5]; C.projectionMatrixInverse.copy(P).invert(); C.updateMatrixWorld();
  }
  // Render de cámara. camera(f) devuelve la cámara evaluada; optics activa lente y obturador reales.
  shoot(p, shot, camera, f, w, h, { mode = 'proxy', optics = 0, range } = {}) {
    const R = this.r, raw = mode === 'depth', flat = raw || mode === 'id' || mode === 'silhouette', n = optics && !flat ? optics : 1, c0 = camera(f);
    const opt = { type: T.HalfFloatType, samples: 4 }, A = this.rt('a', w, h, opt), B = n > 1 ? this.rt('b', w, h, { type: T.HalfFloatType, depthBuffer: false }) : null, hv = this.helpers.visible; this.helpers.visible = false;
    this.reach = c0.focus; this.setMode(p, mode); this.light(p, shot, mode, c0.pos.clone().addScaledVector(c0.dir, c0.focus)); this.sky.position.copy(c0.pos);
    if (raw) { const d = (range ? [range[0], (range[0] + range[1]) / 2, range[1]] : [f]).flatMap(q => { const c = camera(q); return [c.focus, ...p.objects.filter(o => !isSet(o) && !isBackdrop(o) && isVisible(o, q)).map(o => anchor(p, o, q).sub(c.pos).dot(c.dir)).filter(z => z > 0.3)]; }); DEPTH.uniforms.near.value = Math.max(0.2, Math.min(...d) * 0.7); }
    if (B) { R.setRenderTarget(B); R.setClearColor(0, 1); R.clear(); }
    const span = n > 1 ? c0.shutter / 360 : 0, rad = (c0.lens / Math.max(0.7, c0.fstop) / 2000);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n, x = n > 1 ? T.MathUtils.clamp(f + (((i * 0.618034) % 1) - 0.5) * span, range?.[0] ?? f, range?.[1] ?? f) : f, c = n > 1 && span ? camera(x) : c0; this.pose(p, x); this.billboards(p, c.pos);
      const a = i * 2.399963, q = n > 1 ? Math.sqrt(u) * rad : 0; this.setCam({ ...c, focus: c0.focus }, [Math.cos(a) * q, Math.sin(a) * q]);
      R.setRenderTarget(A); R.setClearColor(0, 1); R.clear(); R.render(this.scene, this.cam);
      if (B) { this.add.m.uniforms.map.value = A.texture; this.add.m.uniforms.k.value = 1 / n; R.setRenderTarget(B); R.render(this.add.s, this.flat); }
    }
    this.helpers.visible = hv; const U = this.out.m.uniforms; U.map.value = (B || A).texture; U.k.value = flat ? 1 : 2 ** c0.ev; U.raw.value = raw ? 1 : 0; return c0;
  }
  // Copia el último render de cámara a una zona del lienzo.
  present(x, y, w, h) { const R = this.r; R.setRenderTarget(null); R.setViewport(x, y, w, h); R.setScissor(x, y, w, h); R.setScissorTest(true); this.out.m.uniforms.flip.value = 0; R.render(this.out.s, this.flat); }
  // Fotograma fuera de pantalla, siempre con el tamaño exacto pedido.
  snapshot(p, shot, camera, f, w, h, opt, target) {
    this.shoot(p, shot, camera, f, w, h, opt); const T8 = this.rt('c', w, h, { depthBuffer: false }), R = this.r; this.out.m.uniforms.flip.value = 1; R.setScissorTest(false); R.setRenderTarget(T8); R.render(this.out.s, this.flat);
    const px = new Uint8Array(w * h * 4); R.readRenderTargetPixels(T8, 0, 0, w, h, px); R.setRenderTarget(null);
    const c = target || document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } c.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(new Uint8ClampedArray(px.buffer), w, h), 0, 0); return c;
  }
  // Miniatura de un elemento suelto, sin tocar la escena abierta.
  thumb(o, w, h) {
    const n = this.build(o), s = new T.Scene(), k = new T.DirectionalLight('#fff', 2.6), c = new T.PerspectiveCamera(26, w / h, 0.01, 5000), R = this.r; k.position.set(3, 5, 4); s.background = new T.Color('#26282c'); s.add(new T.HemisphereLight('#fff', '#777', 1.5), k, n.group); if (n.rig) applyPose(n.rig, poseAt(o, 0), 0, 0, o.size[1], null); s.updateMatrixWorld(true);
    const b = new T.Box3().setFromObject(n.group, true); if (b.isEmpty()) b.set(new T.Vector3(-0.5, 0, -0.5), new T.Vector3(0.5, 1, 0.5)); const m = b.getCenter(new T.Vector3()), r = b.getSize(new T.Vector3()).length() / 2, d = (r / Math.sin(13 * RAD)) * 0.86; c.position.copy(m).add(new T.Vector3(0.62, 0.38, 0.8).normalize().multiplyScalar(d)); for (let i = 0; i < 3; i++) { c.lookAt(m); c.updateMatrixWorld(); let q = 0; for (const X of [b.min.x, b.max.x]) for (const Y of [b.min.y, b.max.y]) for (const Z of [b.min.z, b.max.z]) { const v = new T.Vector3(X, Y, Z).project(c); q = Math.max(q, Math.abs(v.x), Math.abs(v.y)); } c.position.sub(m).multiplyScalar(q / 0.92).add(m); } c.lookAt(m); c.updateMatrixWorld();
    const t = this.rt('thumb', w, h, { samples: 4, colorSpace: T.SRGBColorSpace }), px = new Uint8Array(w * h * 4); R.setScissorTest(false); R.setRenderTarget(t); R.clear(); R.render(s, c); R.readRenderTargetPixels(t, 0, 0, w, h, px); R.setRenderTarget(null); this.dispose(n);
    const e = document.createElement('canvas'); e.width = w; e.height = h; const x = e.getContext('2d'), im = x.createImageData(w, h); for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); x.putImageData(im, 0, 0); return e;
  }
  // Vista libre del estudio con ayudas visibles.
  studio(p, shot, f, cam, x, y, w, h) {
    const R = this.r; this.setMode(p, 'textured'); this.reach = Math.min(50, cam.userData.dist || 20); this.light(p, shot, 'textured', cam.userData.target); this.scene.fog.density *= 0.25; this.pose(p, f); this.billboards(p, cam.position); this.sky.position.copy(cam.position); this.helpers.visible = true;
    R.setRenderTarget(null); R.setViewport(x, y, w, h); R.setScissor(x, y, w, h); R.setScissorTest(true); R.clear(); R.render(this.scene, cam);
  }
  pick(ray) { const hits = ray.intersectObject(this.root, true).filter(h => { for (let x = h.object; x; x = x.parent) if (!x.visible) return false; return h.object.userData.id; }); return hits[0]; }
}
export const isLight = o => LIGHT_TYPES.has(o.type);
