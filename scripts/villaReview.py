"""Capture the villa's built-in scene only. Use a local production server with ?perfprobe=1."""
import argparse
import base64
import json
from pathlib import Path

from playwright.sync_api import sync_playwright
from villaProbe import FLAGS, ROOT, ready

# World coordinates in metres, paired with a detail camera in each room.
ROOMS = {
    "lounge": [[1.82,1.42,3.59],[-.94,1.34,-1.69],61,[-.18,.89,.12],[-1.48,.591,-1.42]],
    "kitchen": [[-4.32,1.61,4.09],[-7.21,1.19,-.81],61,[-6.6,1.29,-.21],[-7.2,1,-1.7]],
    "garden": [[2.82,1.46,5.54],[-1.3,1.2,7.36],63,[1.89,1.16,6.1],[1.6,.73,8]],
    "hall": [[4.15,1.41,3.5],[6.75,1.76,-.97],68,[4.74,1.3,.19],[6.01,.85,-1.07]],
    "bedroom": [[2.19,4.96,7.74],[-.33,4.43,2.51],62,[-.17,4.51,4.7],[-.8,4,2.24]],
    "study": [[8.94,5.06,4.3],[6.61,4.51,.41],65,[7.52,4.71,1.43],[6.59,4.36,.19]],
    "bath": [[-4.16,4.96,3.48],[-7.68,4.43,-.91],64,[-7,4.63,.22],[-8,4.03,-1.23]],
    "balcony": [[-2.83,4.97,-2.79],[.78,.57,-9.77],62,[-2.62,4.68,-3.3],[-1.36,4.27,-4.14]],
    "maple": [[-3,1.41,-3.66],[.04,1,-9.13],55,[-4.5,1.12,-5.2],[-5.6,1.4,-5.5]],
    "villa": [[-2.85,1.86,-12.82],[.1,2.26,-2.9],63,[1.14,1.05,-3.05],[2.14,1.06,-2.15]],
    "pavilion": [[1.39,1.54,-9.7],[1.39,1.46,-14.28],60,[2.4,1.21,-14.19],[1.71,.71,-14.71]],
}
STILL = """([pos,target,fov])=>{
 const c=new v._camera.constructor().copy(v._camera,false);
 c.fov=fov; c.position.set(...pos); c.lookAt(...target); c.updateProjectionMatrix();
 const root=v.home.root;
 const objects=[];
 root.traverse(o=>{objects.push([o,o.visible]); if(/^(contact-shadow|leftFootShadow|rightFootShadow)$/.test(o.name)) o.visible=false;});
 const model=v.model.navRoot;
 model.visible=false;
 try {
   v._renderer.render(v._scene,c);
   return v._renderer.domElement.toDataURL('image/jpeg',.94);
 } finally {
   model.visible=true;
   for(const [o,on] of objects)o.visible=on;
 }
}"""
START_VIDEO = """()=>{
 const stream=v._renderer.domElement.captureStream(30);
 const chunks=[];
 const rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:6000000});
 rec.ondataavailable=e=>chunks.push(e.data);
 window.stopMovie=()=>new Promise(resolve=>{
   rec.onstop=()=>{
     stream.getTracks().forEach(t=>t.stop());
     const r=new FileReader();r.onload=()=>resolve(r.result);r.readAsDataURL(new Blob(chunks));
   };rec.stop();
 });
 rec.start();
}"""
PAN = """async views=>{
 const render=v._renderer.render.bind(v._renderer);
 const lens=new v._camera.constructor().copy(v._camera,false);
 const before=v.model.navRoot.visible;
 v.model.navRoot.visible=false;
 const hidden=[];
 v.home.root.traverse(o=>{if(o.visible&&/^(contact-shadow|leftFootShadow|rightFootShadow)$/.test(o.name)){o.visible=false;hidden.push(o)}});
 v._renderer.render=function(scene,c){
   if(c===v._camera) hidden.forEach(o=>o.visible=false);
   return render(scene,c===v._camera?lens:c)
 };
 try{
   for (const [i,[a,b,fov]] of views.entries()){
     const start=performance.now();
     await new Promise(resolve=>{
       const draw=()=>{
         const t=(performance.now()-start)/(i===0?3400:1700);
         lens.position.set(...a);lens.position.x+=(i===0?.83:.32)*Math.sin((t-.5)*Math.PI);
         lens.lookAt(...b);lens.fov=fov;lens.updateProjectionMatrix();
         if(t>1)resolve();else requestAnimationFrame(draw);
       };draw();
     });
   }
 }finally{v.model.navRoot.visible=before;v._renderer.render=render;hidden.forEach(o=>o.visible=true)}
}"""

def capture(page,out,mode):
    def snap(name):
        page.screenshot(path=out/(name+'.jpg'),quality=91)
    def save(name,data):
        (out/name).write_bytes(base64.b64decode(data.split(',')[1]))
        print(name,flush=True)
    def light(s,w='clear',ms=1750):
        page.evaluate("([s,w])=>{v.setHome(s,w,'on')}",[s,w])
        page.wait_for_function("v.homeLightReady()")
        page.wait_for_timeout(ms)
    def finish(name):
        save(name+'.webm',page.evaluate("stopMovie()"))
    page.evaluate("window.v=__divaPerf.viewer;true")
    if mode=='tour':
        snap('entry')
        light('sunny')
        save('default.png',page.evaluate("v.captureImage()"))
        for name,(pos,target,fov,detail,look) in ROOMS.items():
            save(name+'.jpg',page.evaluate(STILL,[pos,target,fov]))
            save(name+'-detail.jpg',page.evaluate(STILL,[detail,look,44]))
        page.evaluate(START_VIDEO)
        page.evaluate(PAN,list(ROOMS.values()))
        finish('parallax')
        page.evaluate(START_VIDEO)
        for s in ['sunny','sunset','night']:
            for w in ['clear','rain','snow','petals']:
                light(s,w,1450)
                save(s+'-'+w+'.jpg',page.evaluate(STILL,[[-1.1,1.43,-3.21],[1.11,1.21,-12.53],54]))
                if w=='clear':
                    save(s+'-portrait.jpg',page.evaluate("v.captureImage('image/jpeg')"))
                    save(s+'-lounge.jpg',page.evaluate(STILL,ROOMS['lounge'][:3]))
        finish('seasons')
    elif mode=='walk':
        light('sunny')
        for place in ['study','pavilion','bedroom']:
            if place=='pavilion':page.evaluate(START_VIDEO)
            assert page.evaluate("id=>v.visitRoom(id)",place)
            page.wait_for_timeout(1400)
            snap('arrival-'+place)
            if place=='pavilion':finish('walk')
    elif mode=='photo':
        records=[]
        for room,sky,w in [('lounge','sunny','clear'),('bridge','sunset','clear'),('pavilion','night','rain')]:
            if room!='lounge':assert page.evaluate('id=>v.visitRoom(id)',room)
            light(sky,w)
            for style in ['view','landscape','portrait']:
                result=page.evaluate("""async shot=>{
                  const start=v.cameraInfo,before=performance.now(),memory={...v._renderer.info.memory};
                  const image=await v.capturePhoto(shot);
                  const ms=performance.now()-before;
                  const bitmap=await createImageBitmap(image);
                  const result={shot,ms,start,end:v.cameraInfo,width:bitmap.width,height:bitmap.height,
                                size:image.size,memory,after:{...v._renderer.info.memory}};
                  bitmap.close();
                  window.lastShot=image;
                  return result;
                }""",style)
                print(room,result,flush=True)
                records.append(dict(room=room,sky=sky,weather=w,**result))
                if (room,style) in [('bridge','portrait'),('pavilion','landscape'),('lounge','view')]:
                    save('4k-'+room+'.png',page.evaluate("""new Promise(resolve=>{
                     const r=new FileReader();r.onload=()=>resolve(r.result);r.readAsDataURL(lastShot)
                    })"""))
        page.set_viewport_size(dict(width=540,height=960))
        page.wait_for_timeout(1000)
        portrait=page.evaluate("""async()=>{const x=await createImageBitmap(await v.capturePhoto());
            return [x.width,x.height]}""")
        print('vertical',portrait)
        snap('vertical')
        (out/'captures.json').write_text(json.dumps(dict(records=records,vertical=portrait),indent=2))

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('port',type=int)
    parser.add_argument('mode',choices=['tour','walk','photo'])
    args=parser.parse_args()
    folder=ROOT/'docs/villa-qa'/args.mode
    folder.mkdir(exist_ok=True,parents=True)
    errors=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True,args=FLAGS)
        url=f'http://127.0.0.1:{args.port}/?perfprobe=1'
        page,_,_=ready(browser,url,False,errors)
        page.set_viewport_size(dict(width=1280,height=720))
        page.wait_for_timeout(750)
        capture(page,folder,args.mode)
        browser.close()
    if errors:raise RuntimeError(errors)
