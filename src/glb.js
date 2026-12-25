// La escena completa en un GLB, para seguir en Blender, un motor o un programa propio.
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
export async function sceneGLB(stage, p, f) {
  await stage.ready(p); stage.setMode(p, 'textured', true); stage.pose(p, f); const keep = [], names = []; stage.root.traverse(x => { keep.push([x, x.userData]); x.userData = {}; }); for (const o of p.objects) { const g = stage.nodes.get(o.id)?.group; if (g) { names.push([g, g.name]); g.name = o.name; } }
  try { return new Uint8Array(await new GLTFExporter().parseAsync(stage.root, { binary: true, onlyVisible: true })); } finally { for (const [x, u] of keep) x.userData = u; for (const [g, n] of names) g.name = n; }
}
