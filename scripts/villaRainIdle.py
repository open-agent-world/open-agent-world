"""Check the full-size rain view after the visit and wake animations have ended."""
import json
from playwright.sync_api import sync_playwright

from villaProbe import FLAGS, ROOT, measure, ready, visit


def check(port):
    out = ROOT / "docs/villa-qa/closeup/rain"
    out.mkdir(exist_ok=True, parents=True)
    errors = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            channel="chrome", headless=True, args=FLAGS + ["--disable-frame-rate-limit"]
        )
        page, _, _ = ready(browser, f"http://127.0.0.1:{port}/?perfprobe=1", False, errors)
        visit(page, "bridge")
        page.evaluate("""() => {
            window.v = __divaPerf.viewer;
            v.setHome(v.sky, 'rain', 'on');
        }""")
        page.wait_for_timeout(4800)
        page.wait_for_function("""() => v.home.animatedRain && !v.navigator.isWalking &&
            performance.now() > v._wakeUntil && v.frameCapFor(performance.now()) === 60""")
        row = measure(page, "rain-standing", 15, 1)
        assert row["walk"] == 0 and not errors, errors
        for key in ["before", "after"]:
            assert row[key]["rainAmount"] >= 0.9 and row[key]["weatherVisible"]
            assert row[key]["antialias"] and row[key]["reflectionBuffer"] == [768, 480]
        page.evaluate("v.setHome(v.sky, 'rain', 'off')")
        page.wait_for_timeout(2500)
        assert page.evaluate("!v.home.animatedRain && v.frameCapFor(performance.now()) === 30")
        (out / 'standing.json').write_text(json.dumps(row, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("port", type=int)
    check(parser.parse_args().port)
