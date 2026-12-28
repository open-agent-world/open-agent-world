"""Reproduce a blocked autonomous target, then verify the route to the bridge."""
import argparse
import json

from playwright.sync_api import sync_playwright
from villaProbe import FLAGS, ROOT, ready, visit


def check(port):
    out = ROOT/'docs/villa-qa/closeup/navigation'
    out.mkdir(exist_ok=True,parents=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='chrome',headless=True,args=FLAGS)
        errors=[]
        page,_,_=ready(browser,f'http://127.0.0.1:{port}/?perfprobe=1',False,errors)
        page.set_viewport_size(dict(width=1280,height=720))
        page.evaluate("""()=>{
            window.v=__divaPerf.viewer;
            window.n=v.navigator;
            window.position=()=>({
                x:v.model.navRoot.position.x, z:v.model.navRoot.position.z,
                y:n.elevation, seat:n.sittingSeatId??null, room:v.room
            });
        }""")
        visit(page,'study')
        assert page.evaluate("()=>n.runAgentCommand(()=>n.sitAtSeatId('computer'))")
        page.wait_for_timeout(800)
        start=page.evaluate("position()")
        assert start['seat']=='computer'
        page.screenshot(path=out/'seated.jpg',quality=92)
        assert page.evaluate("()=>n.runAgentCommand(()=>n.walkTo(6.63,.91,Math.PI,true))")
        page.wait_for_timeout(450)
        finish=page.evaluate("position()")
        assert not finish['seat'] and finish['room']=='study' and abs(finish['y']-3.36)<0.01
        assert 0.01 < (finish['x']-6.63)**2+(finish['z']-.91)**2 < 1.4**2
        page.screenshot(path=out/'recovered.jpg',quality=92)
        assert page.evaluate("()=>n.runAgentCommand(()=>n.walkTo(1.38,-8.55,Math.PI,false))")
        page.wait_for_timeout(380)
        destination=page.evaluate("position()")
        assert destination['room']=='bridge'
        page.screenshot(path=out/'continued.jpg',quality=92)
        assert not errors, errors
        result=dict(seated=start,requested=[6.63,.91],reachable=finish,continued=destination,errors=errors)
        (out/'positions.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
        print(result)
        browser.close()


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('port',type=int)
    check(parser.parse_args().port)
