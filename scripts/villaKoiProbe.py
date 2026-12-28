"""Run the same rain walk as villaProbe while the lens stays directly over the pond."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright
from villaProbe import FLAGS, measure, prepare, ready


# Redirect only the main camera. Keep the character, rain, shadow maps and mirror
# cameras live. Check the actual batch and the shader's visibility masks.
LENS = """() => {
  const v = __divaPerf.viewer;
  const camera = new v._camera.constructor().copy(v._camera, false);
  camera.position.set(-.45, 3.96, -7.28);
  camera.lookAt(-.45, -.115, -8.68);
  camera.fov = 69;
  camera.updateProjectionMatrix();
  const u = v.home.root.getObjectByName('garden-pond').material.uniforms;
  const render = v._renderer.render;
  const counts = window.koiStats = { main: 0, batch: 0, allSix: 0 };
  v._renderer.render = function(scene, c) {
    if (scene.children[0]?.name === 'nishikigoi') counts.batch++;
    if (c !== v._camera) return render.call(this, scene, c);
    const result = render.call(this, scene, camera);
    counts.main++;
    if (u.koiBodies.value === 63 && u.koiWakes.value === 63) counts.allSix++;
    return result;
  };
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:3134")
    parser.add_argument("--out", type=Path, default=Path("docs/villa-qa/koi/pond"))
    parser.set_defaults(baseline=False)
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True,
                                     args=FLAGS + ["--disable-frame-rate-limit"])
        page, _, _ = ready(browser, args.url.rstrip("/") + "/?perfprobe=1", False, errors)
        page.evaluate(LENS)
        prepare(page, "rain", args)
        page.evaluate("() => { for (const k in koiStats) koiStats[k]=0; }")
        result = measure(page, "rain", 30, 1)
        counts = page.evaluate("koiStats")
        print(counts)
        if errors or min(counts.values()) < result["frames"]:
            raise RuntimeError(f"Not all six fish rendered throughout the sample: {counts}, {errors}")
        result.update(koi=counts, chrome=browser.version, camera="fixed overhead")
        (args.out / "report.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    main()
