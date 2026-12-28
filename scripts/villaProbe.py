"""独立 Chrome + Playwright 舞台实测。需要本机 Chrome 和 pip install playwright。

python scripts/villaProbe.py http://127.0.0.1:3100
python scripts/villaProbe.py http://127.0.0.1:3131 --baseline
python scripts/villaProbe.py http://127.0.0.1:3100 --scenarios stairs --rounds 1 --seconds 10 --out scratch/stairs

仅访问已经启动的本地服务。默认要求 Next.js 生产静态文件、硬件 WebGL 和 2560×1440。
--baseline 使用原版花房，允许开发构建，缩短取样。--stock-refresh 保留 Chrome 合成器限帧。
"""

import argparse
import json
import math
import re
import sys
import time
from datetime import datetime, timezone
from importlib.metadata import version
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


SIZE = [2560, 1440]
ROOT = Path(__file__).resolve().parents[1]
LABELS = {
    "idle": "客厅待机",
    "preview": "工具预览",
    "blur": "失焦待机",
    "rain": "雨中庭院步行",
    "stairs": "楼梯厅与书房往返",
    "dance": "全身舞蹈《極楽浄土》",
}
CASES = ["idle", "rain", "stairs", "dance", "lifecycle"]
FLAGS = [
    "--enable-gpu", "--ignore-gpu-blocklist", "--disable-software-rasterizer",
    "--use-angle=d3d11", "--autoplay-policy=no-user-gesture-required", "--mute-audio",
]

# 读取舞台实际使用的 WebGL 上下文。独立创建的测试 canvas 可能走另一块显卡。
STATE = """() => {
  const v = window.__divaPerf.viewer, r = v._renderer, g = r?.getContext();
  const d = g?.getExtension('WEBGL_debug_renderer_info'), p = v.model?.navRoot?.position;
  const main = [...document.scripts].find(s => /\\/main-app[.-]/.test(s.src));
  const weather = v.home?.root.getObjectByName('outdoor-weather');
  const pond = v.home?.root.getObjectByName('garden-pond')?.getRenderTarget?.();
  return {
    mainScript: main?.src, model: v.loadedCharacterId, room: v.room, sky: v.sky,
    position: p && [p.x, v.navigator.elevation, p.z], camera: v.cameraInfo,
    viewport: [innerWidth, innerHeight], dpr: devicePixelRatio,
    renderer: d && g.getParameter(d.UNMASKED_RENDERER_WEBGL),
    buffer: g && [g.drawingBufferWidth, g.drawingBufferHeight],
    antialias: g?.getContextAttributes()?.antialias, lost: g?.isContextLost(),
    memory: r && {...r.info.memory, programs: r.info.programs?.length},
    rainAmount: weather?.material.uniforms.amount.value.x, weatherVisible: weather?.visible,
    reflectionBuffer: pond && [pond.width, pond.height], lightReady: v.homeLightReady?.(),
    canvases: document.querySelectorAll('#vrm-canvas').length,
    preview: v.preview, hidden: document.hidden, focused: document.hasFocus(),
    stats: v.perfStats(),
  };
}"""

# 只观察主循环提交完毕、frameCount 递增的帧。第 0 帧作时间锚点，N 帧对应 N 个间隔。
# 不修改 paintTiming、模型动画、渲染方法或相机。rAF 只作调度频率对照。
SAMPLE = """({seconds, scenario}) => new Promise((resolve, reject) => {
  const v = __divaPerf.viewer, original = v.renderFrame, r = v._renderer;
  const times = [], frameWork = [], calls = [], triangles = [], rooms = {};
  let t0, first, raf = 0, request, walk = 0, dance = 0, minY = Infinity, maxY = -Infinity;
  let distance = 0, x, z, maxTextures = 0, maxGeometries = 0, maxPrograms = 0;
  const timer = setTimeout(() => end('等待主舞台绘制超时'), seconds * 1000 + 10000);
  const tick = () => { raf++; request = requestAnimationFrame(tick); };
  const end = (error, elapsed) => {
    clearTimeout(timer);
    cancelAnimationFrame(request);
    delete v.renderFrame;
    if (v.renderFrame !== original) v.renderFrame = original;
    if (error) return reject(new Error(error));
    resolve({
      first, last: v.frameCount, elapsed, raf, times, frameWork, calls, triangles,
      walk, dance, rooms, minY, maxY, distance, maxTextures, maxGeometries, maxPrograms,
    });
  };
  v.renderFrame = function(...args) {
    const count = v.frameCount;
    const started = performance.now();
    const result = original.apply(this, args);
    const now = performance.now();
    if (v.frameCount === count) return result;
    if (__divaPerf.viewer !== v || v._renderer !== r || v.frameCount !== count + 1)
      return end('采样期间渲染器或主帧计数异常');
    if (window.probeError) return end(window.probeError);
    if (t0 === undefined) {
      t0 = now;
      first = v.frameCount;
      request = requestAnimationFrame(tick);
      return result;
    }
    const p = v.model.navRoot.position, y = v.navigator.elevation;
    times.push(now - t0);
    frameWork.push(now - started);
    calls.push(r.info.render.calls);
    triangles.push(r.info.render.triangles);
    rooms[v.room] = (rooms[v.room] || 0) + 1;
    if (v.navigator.isWalking) walk++;
    if (v.danceRun?.playing && v._sound?.isPlaying) dance++;
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    if (x !== undefined) distance += Math.hypot(p.x - x, p.z - z);
    x = p.x; z = p.z;
    maxTextures = Math.max(maxTextures, r.info.memory.textures);
    maxGeometries = Math.max(maxGeometries, r.info.memory.geometries);
    maxPrograms = Math.max(maxPrograms, r.info.programs.length);
    if (scenario === 'dance' && dance !== times.length) return end('舞曲或动作提前结束');
    if (now - t0 >= seconds * 1000) end(null, now - t0);
    return result;
  };
})"""

ROUTE = """route => {
  const v = __divaPerf.viewer;
  (async () => {
    let step = 0;
    while (true) {
      const target = route[step++ % route.length];
      const ok = typeof target === 'string' ? await v.visitRoom(target) :
        await v.navigator.walkTo(target[0], target[1], 0);
      if (!ok) throw new Error('行走失败 ' + JSON.stringify(target));
      await new Promise(requestAnimationFrame);
    }
  })().catch(e => window.probeError = String(e));
}"""


def p95(items):
    return sorted(items)[math.ceil(len(items) * 0.95) - 1]


def measure(page, case, seconds, run):
    before = state(page)
    raw = page.evaluate(SAMPLE, {"scenario": case, "seconds": seconds})
    after = state(page)
    timestamps = [0] + raw.pop("times")
    intervals = [round(b - a, 3) for a, b in zip(timestamps, timestamps[1:])]
    work = [round(t, 3) for t in raw.pop("frameWork")]
    calls, triangles = raw.pop("calls"), raw.pop("triangles")
    frames = raw["last"] - raw["first"]
    if len(intervals) != frames or len(work) != frames or frames == 0:
        raise RuntimeError("渲染帧计数与采样点数不符")
    for snap in (before, after):
        if snap["preview"] != (case == "preview") or snap["stats"]["unfocused"] != (case == "blur"):
            raise RuntimeError(f"{case} 窗口或预览状态与目标不符")
        if case == "rain" and snap.get("rainAmount") is not None and (
                not snap["weatherVisible"] or snap["rainAmount"] < 0.9):
            raise RuntimeError("庭院雨效未生效")
    if case in ("rain", "stairs") and (not raw["walk"] or raw["distance"] < 0.1):
        raise RuntimeError(f"{case} 缺少实际位移，拒绝用待机数据代替")
    if case == "stairs" and seconds >= 25 and raw["maxY"] - raw["minY"] < 2.5:
        raise RuntimeError("未观察到跨层行走")
    duration = raw.pop("elapsed") / 1000
    slow = sum(i > 33.3 for i in intervals)
    short = sum(i < 8 for i in intervals)
    row = dict(case=case, run=run, frames=frames, seconds=round(duration, 6),
               fps=round(frames / duration, 2), p95Ms=p95(intervals), slowFrames=slow,
               shortFrames=short, frameWorkP95Ms=p95(work), frameWorkMs=work,
               slowPct=round(100 * slow / frames, 2), rafHz=round(raw["raf"] / duration, 2),
               callsP95=p95(calls), trianglesP95=p95(triangles), **raw,
               before=before, after=after, intervalsMs=intervals)
    print(f"{case} #{run}  {row['fps']} FPS  P95 {row['p95Ms']} ms  >33.3 ms {slow}/{frames}"
          f"  <8 ms {short}  renderFrame P95 {row['frameWorkP95Ms']} ms", flush=True)
    return row


def state(page):
    result = page.evaluate(STATE)
    gpu = result.get("renderer", "")
    if not gpu or re.search("swiftshader|software|llvmpipe|warp|basic render|softpipe", gpu, re.I):
        raise RuntimeError(f"无法确认硬件 WebGL，拒绝运行。渲染器 {gpu!r}")
    w, h = result["buffer"]
    width_ok = w == SIZE[0] or result["preview"] and 0 < w < SIZE[0]
    if result["lost"] or not width_ok or h != SIZE[1] or result["canvases"] != 1:
        raise RuntimeError(f"画布未满足采样条件 {result}")
    return result


class LifecycleTab:
    """Playwright 常规页面强制焦点仿真。另建隔离上下文，让 Chrome 原生切换标签。"""

    def __init__(self, browser, url, errors):
        self.cdp = browser.new_browser_cdp_session()
        self.context = self.cdp.send("Target.createBrowserContext")
        self.stage = self.cdp.send("Target.createTarget", {**self.context, "url": "about:blank"})
        self.other = self.cdp.send("Target.createTarget", {**self.context, "url": "about:blank"})
        self.cdp.send("Target.activateTarget", self.stage)
        self.session = self.cdp.send("Target.attachToTarget", self.stage)
        self.responses = {}
        self.sequence = 0

        def receive(event):
            if event["sessionId"] != self.session["sessionId"]:
                return
            message = json.loads(event["message"])
            if "id" in message:
                self.responses[message["id"]] = message
            elif message.get("method") == "Runtime.exceptionThrown":
                info = message["params"]["exceptionDetails"]
                errors.append(info.get("exception", {}).get("description", info["text"]))

        self.cdp.on("Target.receivedMessageFromTarget", receive)
        self.send("Runtime.enable")
        self.send("Emulation.setDeviceMetricsOverride", width=SIZE[0], height=SIZE[1],
                  deviceScaleFactor=1, mobile=False)
        self.send("Page.navigate", url=url)
        self.wait_for_function("location.href !== 'about:blank' && document.readyState !== 'loading'")

    def send(self, method, **params):
        self.sequence += 1
        req = dict(id=self.sequence, method=method, params=params)
        self.cdp.send("Target.sendMessageToTarget", {**self.session, "message": json.dumps(req)})
        deadline = time.monotonic() + 30
        while self.sequence not in self.responses:
            if time.monotonic() > deadline:
                raise TimeoutError(f"Chrome 调用超时 {method}")
            time.sleep(0.025)
            self.cdp.send("Browser.getVersion")  # 让 Playwright 分派已收到的子会话事件
        response = self.responses.pop(self.sequence)
        if "error" in response:
            raise RuntimeError(response["error"])
        return response["result"]

    def evaluate(self, expression):
        expression = f"({expression})()" if expression.startswith("() =>") else expression
        result = self.send("Runtime.evaluate", expression=expression, returnByValue=True)
        if "exceptionDetails" in result:
            raise RuntimeError(result["exceptionDetails"])
        return result["result"].get("value")

    def wait_for_function(self, expression, timeout=60000):
        deadline = time.monotonic() + timeout / 1000
        while not self.evaluate(expression):
            if time.monotonic() > deadline:
                raise TimeoutError(f"等待超时 {expression}")
            time.sleep(0.1)

    def activate(self, stage):
        self.cdp.send("Target.activateTarget", self.stage if stage else self.other)
        self.wait_for_function("!document.hidden" if stage else "document.hidden")

    def close(self):
        self.cdp.send("Target.disposeBrowserContext", self.context)
        self.cdp.detach()


def ready(browser, url, baseline, errors, native=False):
    if native:
        page = LifecycleTab(browser, url, errors)
    else:
        page = browser.new_page(viewport=dict(zip(("width", "height"), SIZE)), device_scale_factor=1,
                                reduced_motion="no-preference")
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.set_default_timeout(60000)
        page.goto(url, wait_until="domcontentloaded", timeout=120000)
    page.wait_for_function("""() => {
      const v = window.__divaPerf?.viewer;
      return v?.loadedCharacterId && v?.home && v?.navigator && v.frameCount > 10;
    }""", timeout=120000)
    page.evaluate("() => { const v=__divaPerf.viewer; v.setWander(false); v.setMovementLocked(false); }")
    time.sleep(2.6)
    start = state(page)
    production = bool(re.search(r"/main-app-[0-9a-f]+\.js", start.get("mainScript", "")))
    if not production and not baseline:
        raise RuntimeError(f"未检测到 Next 生产脚本，当前页面 {start.get('mainScript')}")
    return page, start, production


def shot(page, out, name):
    page.screenshot(path=out / f"{name}.jpg", type="jpeg", quality=91, timeout=20000)


def visit(page, room):
    page.evaluate("""id => {
      window.arrival = null;
      __divaPerf.viewer.visitRoom(id).then(ok => window.arrival = ok)
        .catch(e => window.arrival = String(e));
    }""", room)
    page.wait_for_function("window.arrival !== null")
    if page.evaluate("window.arrival") is not True:
        raise RuntimeError(f"无法抵达 {room}")


def prepare(page, case, args):
    if case == "rain":
        page.evaluate("() => { const v=__divaPerf.viewer; v.setHome(v.sky, 'rain', 'on'); }")
        visit(page, "garden" if args.baseline else "veranda")
        path = [[1.6, 6.4], [-1.45, 6.4]] if args.baseline else ["pavilion", "veranda"]
        page.evaluate(ROUTE, path)
        if not args.baseline:
            page.wait_for_function("__divaPerf.viewer.room === 'bridge' || window.probeError")
        page.wait_for_timeout(850)
    elif case == "stairs":
        visit(page, "hall")
        page.evaluate(ROUTE, ["study", "hall"])
        page.wait_for_function("__divaPerf.viewer.navigator.elevation > 1 || window.probeError")
        shot(page, args.out, "stairs")
        page.wait_for_function("""() => {
          const v=__divaPerf.viewer;
          return (v.room==='study' && v.navigator.elevation>3 && v.model.navRoot.position.z>1)
            || window.probeError;
        }""")
        shot(page, args.out, "study")
        page.wait_for_function("__divaPerf.viewer.navigator.elevation < 3.3 || window.probeError")
        return
    elif case == "dance":
        page.evaluate("""() => {
          const v=__divaPerf.viewer, base='/assets/dances/vidol-dance-gokuraku/';
          v.dance(base+'gokuraku.vmd', base+'Gokuraku%20jodo.mp3')
            .catch(e => window.probeError = String(e));
        }""")
        page.wait_for_function("__divaPerf.viewer.danceRun?.playing || window.probeError")
        page.wait_for_timeout(2500)
    if page.evaluate("window.probeError"):
        raise RuntimeError(page.evaluate("window.probeError"))
    if case == "rain" and not args.baseline:
        weather = state(page)
        if not weather.get("weatherVisible") or weather.get("rainAmount", 0) < 0.9:
            raise RuntimeError("庭院未渲染雨效")
    shot(page, args.out, case)
    page.wait_for_timeout(700)


def idle_modes(page, seconds, rows):
    page.evaluate("__divaPerf.setPanel(true)")
    page.wait_for_function("__divaPerf.viewer.preview")
    page.wait_for_timeout(2300)
    rows.append(measure(page, "preview", seconds, 1))
    page.evaluate("__divaPerf.setPanel(false)")
    page.wait_for_function("!__divaPerf.viewer.preview")
    page.wait_for_timeout(2300)
    # Playwright 会让后台标签保持可见，换标签还可能暂停 rAF。只向真实监听器送事件。
    page.evaluate("window.dispatchEvent(new FocusEvent('blur'))")
    page.wait_for_function("__divaPerf.viewer.perfStats().unfocused")
    rows.append(measure(page, "blur", seconds, 1))
    page.evaluate("window.dispatchEvent(new FocusEvent('focus'))")


def stopped(page, ms):
    first = page.evaluate("__divaPerf.viewer.perfStats()")
    time.sleep(ms / 1000)
    last = page.evaluate("__divaPerf.viewer.perfStats()")
    frames = last["frameCount"] - first["frameCount"]
    return dict(ms=ms, first=first, last=last, frames=frames, hidden=page.evaluate("document.hidden"),
                passed=frames == 0 and not last["loopActive"] and not last["wantLoop"])


def lifecycle(page, cycles):
    data = {"initial": state(page), "cycles": [], "visibility": "Chrome Target.activateTarget"}
    for i in range(cycles):
        page.evaluate("__divaPerf.setRoom(false)")
        page.wait_for_function("__divaPerf.viewer.isStageEmpty")
        time.sleep(0.65)
        empty = state(page)
        page.evaluate("__divaPerf.setRoom(true)")
        page.wait_for_function("!!__divaPerf.viewer.home")
        time.sleep(1.8)
        home = state(page)
        page.activate(False)
        hidden = stopped(page, 1300)
        page.activate(True)
        page.wait_for_function(f"__divaPerf.viewer.frameCount > {hidden['last']['frameCount']}")
        data["cycles"].append(dict(run=i+1, empty=empty, home=home, hidden=hidden, restored=state(page)))
        print(f"cycle {i+1}  {empty['memory']} -> {home['memory']}  hidden {hidden['frames']}", flush=True)
    page.evaluate("__divaPerf.viewer.teardown()")
    data["teardown"] = stopped(page, 1500)
    data["teardown"]["rendererReleased"] = page.evaluate("!__divaPerf.viewer._renderer")
    return data


def aggregate(rows):
    result = {}
    for case in LABELS:
        batch = [s for s in rows if s["case"] == case]
        if not batch:
            continue
        intervals = [t for s in batch for t in s["intervalsMs"]]
        frames = len(intervals)
        duration = sum(s["seconds"] for s in batch)
        slow = sum(s["slowFrames"] for s in batch)
        result[case] = dict(rounds=len(batch), seconds=round(duration, 3), frames=frames,
                            fps=round(frames / duration, 2), p95Ms=p95(intervals),
                            slowFrames=slow, slowPct=round(100 * slow / frames, 2))
    return result


def write_report(args, report):
    out = args.out
    report["summary"] = aggregate(report["samples"])
    (out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    head = report["start"]
    labels = dict(LABELS)
    if args.baseline:
        labels["rain"] = "雨天花房步行"
    title = "原版短时基线" if args.baseline else "别墅舞台性能实测"
    build = "生产构建" if report["production"] else "开发构建"
    lines = [
        f"# {title}（{build}）", "",
        f"{report['createdAt']}，Chrome {report['chrome']}，Playwright {report['playwright']}。",
        f"舞台使用 {head['renderer']}，驱动 {report['device'].get('driverVersion', '未报告')}。",
        f"视口 2560×1440，DPR {head['dpr']}，默认人物 {head['model']}，初始天空 {head['sky']}。",
        "", "运行命令如下。服务需预先启动。", "",
        "~~~powershell", report["command"], "~~~", "",
        "每个场景用独立临时配置，截图和预热在采样窗外完成。活动场景连续分轮计时。"
        "以首个主画面提交为起点，用 viewer.frameCount 增量除以实测秒数。"
        "帧间隔取每次 renderFrame 提交后的 performance.now() 差，P95 取最近秩。"
        "汇总按全部用时和全部帧间隔计算。rAF 仅反映浏览器调度。", "",
        ("保留 Chrome 默认刷新限制。" if args.stock_refresh else
         "远程桌面可能限制浏览器至 32 Hz，添加 --disable-frame-rate-limit，保留舞台自身各档限帧。")
        + "这些数值衡量主画面提交频率，无法直接测量物理屏幕呈现频率。", "",
    ]
    if args.baseline:
        lines.extend(["原版没有庭院，以雨天花房往返代测。短测只供参考，无法与正式庭院负载直接对比。", ""])
        if (out / "original.png").exists():
            lines.extend(["另存有首次进入的[原始画面](original.png)和[设备读数](original.json)。", ""])
    else:
        lines.extend(["雨中从木廊经木桥往返茶亭。楼层间从楼梯厅往返书房。舞蹈使用内置动作和音频，采用默认全身镜头。", ""])
    lines.extend(["## 汇总", "", "| 场景 | 轮数 | 秒 | 主帧 | FPS | P95 毫秒 | 超过 33.3 毫秒 |",
                  "|---|---:|---:|---:|---:|---:|---:|"])
    for case, row in report["summary"].items():
        lines.append(f"| {labels[case]} | {row['rounds']} | {row['seconds']:.2f} | {row['frames']} | "
                     f"{row['fps']:.2f} | {row['p95Ms']} | {row['slowFrames']} ({row['slowPct']}%) |")
    lines.extend(["", "## 分轮记录", "",
                  "| 场景 | 轮次 | 实际缓冲区 | 主帧 | FPS | P95 毫秒 | 超过 33.3 毫秒 | rAF/s | 调用 P95 | 三角形 P95 |",
                  "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|"])
    for s in report["samples"]:
        w, h = s["before"]["buffer"]
        lines.append(f"| {labels[s['case']]} | {s['run']} | {w}×{h} | {s['frames']} | {s['fps']:.2f} | "
                     f"{s['p95Ms']} | {s['slowFrames']} ({s['slowPct']}%) | {s['rafHz']} | "
                     f"{s['callsP95']} | {s['trianglesP95']} |")
    if any(s.get("frameWorkMs") for s in report["samples"]):
        lines.extend(["", "## 帧间隔与主线程", "",
                      "短于 8 毫秒的间隔用于观察连续补帧。主帧耗时按 renderFrame 入口至返回计，"
                      "包含人物、场景更新和提交绘制时的等待，不能视为 GPU 的独立执行时间。"
                      "帧外时间为前一帧返回至本帧开始的间隔，含限帧、浏览器调度及其他任务。", "",
                      "| 场景 | 轮次 | 短于 8 毫秒 | 主帧耗时 P95 毫秒 | 帧外时间 P95 毫秒 | 最长间隔毫秒 |",
                      "|---|---:|---:|---:|---:|---:|"])
        for s in report["samples"]:
            if not s.get("frameWorkMs"):
                continue
            gaps = [round(t - w, 3) for t, w in zip(s["intervalsMs"], s["frameWorkMs"])]
            lines.append(f"| {labels[s['case']]} | {s['run']} | {s['shortFrames']} | "
                         f"{s['frameWorkP95Ms']} | {p95(gaps)} | {max(s['intervalsMs'])} |")
    lines.extend(["", "低功耗各档目标为待机 30、工具预览 20、失焦待机 15 FPS。"
                  "低功耗档的长间隔包含主动限帧。工具抽屉占用部分画布，失焦通过模拟 blur 事件触发。", ""])
    for case in ["idle", "rain", "stairs", "dance"]:
        selected = [s for s in report["samples"] if s["case"] == case]
        if not selected:
            continue
        proof = f"[{labels[case]}截图]({case}.jpg)"
        if case in ("rain", "stairs"):
            rooms = sorted({room for s in selected for room in s["rooms"]})
            distance = sum(s["distance"] for s in selected)
            proof += f"，累计水平位移 {distance:.2f} 米，经过 {'、'.join(rooms)}"
        if case == "stairs":
            proof += (f"，高度 {min(s['minY'] for s in selected):.2f} 至 "
                      f"{max(s['maxY'] for s in selected):.2f} 米，另见[书房截图](study.jpg)")
        if case == "dance":
            proof += f"，动作和音频同步播放时提交 {sum(s['dance'] for s in selected)} 帧"
        lines.extend([proof + "。", ""])
    if "lifecycle" in report:
        cycles = report["lifecycle"]
        hidden_method = ("隐藏测试在独立浏览器上下文切换真实标签，确认 document.hidden 后检查停绘。"
                         if cycles.get("visibility") else
                         "这次基线的隐藏测试用临时 document.hidden 和 visibilitychange 事件模拟。")
        lines.extend(["## 资源与停绘", "",
                      f"使用空场景切换接口。{hidden_method}卸载直接调用 viewer.teardown()。"
                      "恢复可见后逐轮确认再次绘制。", "",
                      "| 阶段 | 几何体 | 纹理 | 着色程序 | 舞台画布 | 隐藏后提交帧 |",
                      "|---|---:|---:|---:|---:|---:|"])

        def resources(title, row, hidden="—"):
            mem = row["memory"]
            lines.append(f"| {title} | {mem['geometries']} | {mem['textures']} | "
                         f"{mem['programs']} | {row['canvases']} | {hidden} |")

        resources("初始", cycles["initial"])
        for cycle in cycles["cycles"]:
            resources(f"空舞台 {cycle['run']}", cycle["empty"])
            resources(f"回到小屋 {cycle['run']}", cycle["restored"], cycle["hidden"]["frames"])
        stop = cycles["teardown"]
        lines.extend(["", f"卸载后 {stop['ms']} 毫秒内新增 {stop['frames']} 帧。"
                      f"渲染器{'已' if stop['rendererReleased'] else '未'}解绑。"
                      "表中资源为 Three.js 记录的对象数量，未计量显存字节。", ""])
    lines.append(f"捕获页面异常 {len(report['pageErrors'])} 条。原始帧间隔、行走距离、房间分布和资源峰值见 [report.json](report.json)。")
    if report.get("error"):
        lines.extend(["", "采样中断，以上只包含已完成的数据。", "", report["error"]])
    (out / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def parse_args():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("url", nargs="?", default="http://127.0.0.1:3100")
    p.add_argument("--baseline", action="store_true", help="原版短测，允许开发构建")
    p.add_argument("--stock-refresh", action="store_true", help="保留 Chrome 默认刷新限制")
    p.add_argument("--rounds", type=int, help="各活动场景轮数，默认 3")
    p.add_argument("--seconds", type=float, help="每轮活动秒数，默认 30")
    p.add_argument("--idle-seconds", type=float, help="各低功耗档秒数，默认 8")
    p.add_argument("--cycles", type=int, default=3, help="空场景与恢复循环次数，默认 3")
    p.add_argument("--scenarios", nargs="+", choices=CASES, default=CASES)
    p.add_argument("--out", type=Path, help="报告与截图目录")
    args = p.parse_args()
    target = urlsplit(args.url)
    if target.scheme not in ("http", "https") or target.hostname not in ("localhost", "127.0.0.1", "::1"):
        p.error("仅接受本地服务地址")
    args.url = f"{target.scheme}://{target.netloc}/?perfprobe=1"
    if args.rounds is None:
        args.rounds = 1 if args.baseline else 3
    if args.seconds is None:
        args.seconds = 8 if args.baseline else 30
    if args.idle_seconds is None:
        args.idle_seconds = 4 if args.baseline else 8
    if min(args.seconds, args.idle_seconds, args.rounds, args.cycles) < 1:
        p.error("采样时间、轮数、循环次数至少为 1")
    args.out = args.out or ROOT / "docs/villa-qa" / ("baseline" if args.baseline else "perf")
    args.out.mkdir(parents=True, exist_ok=True)
    return args


def main():
    args = parse_args()
    flags = FLAGS + ([] if args.stock_refresh else ["--disable-frame-rate-limit"])
    report = dict(createdAt=datetime.now(timezone.utc).isoformat(), url=args.url,
                  command="python scripts/villaProbe.py " + " ".join(sys.argv[1:]),
                  playwright=version("playwright"), flags=flags, samples=[], pageErrors=[])
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", headless=True, args=flags)
        report["chrome"] = browser.version
        gpu = browser.new_browser_cdp_session().send("SystemInfo.getInfo")["gpu"]
        report["device"] = gpu["devices"][0]
        try:
            for case in args.scenarios:
                page, start, production = ready(browser, args.url, args.baseline, report["pageErrors"],
                                                native=case == "lifecycle")
                if "start" not in report:
                    report.update(start=start, production=production)
                    print(f"{start['renderer']}  {start['buffer']}  {start['mainScript']}", flush=True)
                if case == "lifecycle":
                    report["lifecycle"] = lifecycle(page, args.cycles)
                else:
                    prepare(page, case, args)
                    if case == "idle":
                        report["samples"].append(measure(page, case, args.idle_seconds, 1))
                        idle_modes(page, args.idle_seconds, report["samples"])
                    else:
                        for i in range(args.rounds):
                            report["samples"].append(measure(page, case, args.seconds, i + 1))
                            write_report(args, report)
                page.close()
                write_report(args, report)
        except Exception as e:
            if "start" in report:
                report["error"] = str(e)
                write_report(args, report)
            raise
        finally:
            browser.close()
    print(args.out / "report.md", flush=True)
    life = report.get("lifecycle")
    if life and not (life["teardown"]["passed"] and life["teardown"]["rendererReleased"]
                     and all(c["hidden"]["passed"] for c in life["cycles"])):
        raise RuntimeError("隐藏或卸载后仍在绘制，请看报告")
    if report["pageErrors"]:
        raise RuntimeError(f"捕获页面异常 {report['pageErrors']}")


if __name__ == "__main__":
    if not sys.stdout.isatty():
        sys.stdout.reconfigure(encoding="utf-8")
    main()
