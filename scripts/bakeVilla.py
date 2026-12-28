"""Bake the static house on a local game instance. Requires Chrome, Playwright and g++."""
import argparse
import gzip
from pathlib import Path
import subprocess
import tempfile

from playwright.sync_api import sync_playwright
from villaProbe import ROOT, FLAGS, ready

GEOMETRY = """()=>{
 const root = __divaPerf.viewer.home.root;
 root.updateMatrixWorld(true);
 const pieces=[], lights=[];
 root.traverse(o=>{
   if(o.isSprite && o.material.blending===2){
     const p=o.position.clone().setFromMatrixPosition(o.matrixWorld);
     lights.push(p.x,p.y-root.position.y,p.z,o.scale.x);
   }
   if(!o.isMesh || o.isInstancedMesh || !o.material.isMeshStandardMaterial ||
       o.material.transparent || o.name.startsWith('door-') ||
       !/^(villa-|courtyard-|garden-bark)/.test(o.material.name) ||
       /light|glow|leaf|foliage|moss/.test(o.material.name)) return;
   const g=o.geometry, idx=g.index, v=g.attributes.position;
   const out=new Float32Array((idx?idx.count:v.count)*3), p=o.position.clone();
   for(let i=0;i<out.length/3;i++){
     p.fromBufferAttribute(v,idx?idx.getX(i):i).applyMatrix4(o.matrixWorld);
     p.y-=root.position.y; p.toArray(out,i*3);
   }
   pieces.push(out);
 });
 const blob=new Blob([new Uint32Array([lights.length/4]),new Float32Array(lights),...pieces]);
 const a=document.createElement('a');a.download='villa.bin';a.href=URL.createObjectURL(blob);a.click();
 return [pieces.length,lights.length/4,blob.size];
}"""

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('port', type=int)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as work:
        path = Path(work)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='chrome',headless=True,args=FLAGS)
            errors = []
            page,_,_ = ready(browser, f'http://127.0.0.1:{args.port}/?perfprobe=1', True, errors)
            with page.expect_download() as event:
                print('batches, lamps, bytes',page.evaluate(GEOMETRY),flush=True)
            event.value.save_as(path/'villa.bin')
            browser.close()
            if errors:
                raise RuntimeError(errors)
        exe = path/'bake.exe'
        subprocess.run(['g++','-std=c++17','-O3','-fopenmp','-static',str(ROOT/'scripts/bakeVilla.cpp'),'-o',str(exe)],check=True)
        subprocess.run([str(exe)],cwd=path,check=True)
        data = (path/'probes.bin').read_bytes()
        assert len(data) == 272*104*344*4
        dest = ROOT/'public/villa/indirect.bin.gz'
        dest.parent.mkdir(exist_ok=True)
        dest.write_bytes(gzip.compress(data,compresslevel=5,mtime=0))
        contacts = (path/'contact.bin').read_bytes()
        assert len(contacts) == 2176*2752*2
        detail = dest.with_name('contact.bin.gz')
        detail.write_bytes(gzip.compress(contacts,compresslevel=5,mtime=0))
        print('baked bytes',dest.stat().st_size,detail.stat().st_size)
