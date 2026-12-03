/* Motion and interaction driver, loaded on every page after site.js. The CSS owns every animation; this file only
     1. turns the header solid once you leave the top (observer on a sentinel, no scroll listener),
     2. splits [data-split] headlines into words, numbers [data-stagger] children, adds .in when they scroll into view,
     3. counts the big numbers up when they appear,
     5. builds prev / next buttons and a progress bar for [data-carousel] rows, and the sliding logo band ([data-marquee]),
     6. switches the pinned scroll stages ([data-stage]) on where they work, and tracks which step of the home sequence is current.
   Under prefers-reduced-motion nothing is hidden or counted: everything is shown at once.
   window.__aceMotion tells the safety timer in each page's head that this file ran. */
{
window.__aceMotion = true;
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const hasIO = "IntersectionObserver" in window;

/* 1. header */
const top = document.getElementById("top");
if (top && hasIO) {
  const s = document.createElement("div");
  s.style.cssText = "position:absolute;top:0;left:0;width:1px;height:48px;pointer-events:none";
  document.body.prepend(s);
  new IntersectionObserver(([e]) => top.classList.toggle("scrolled", !e.isIntersecting)).observe(s);
}

/* 2. headline words, list order, reveal on view */
const all = $$("[data-split],[data-reveal],[data-stagger],[data-lit]");
if (reduced || !hasIO) {
  all.forEach(el => el.classList.add("in"));
} else {
  // Walk the heading's nodes so inline <em> and <span> survive; each word gets its own mask.
  const words = (node, n) => {
    const frag = document.createDocumentFragment();
    node.childNodes.forEach(ch => {
      if (ch.nodeType === 3) ch.textContent.split(/(\s+)/).forEach(tok => {
        if (!tok) return;
        if (/^\s+$/.test(tok)) { frag.append(" "); return; }
        const mask = document.createElement("span"), inner = document.createElement("span");
        mask.className = "w"; mask.setAttribute("aria-hidden", "true");
        inner.textContent = tok; inner.style.setProperty("--i", n.i++);
        mask.append(inner); frag.append(mask);
      });
      else if (ch.nodeType === 1) { const c = ch.cloneNode(false); c.append(words(ch, n)); frag.append(c); }
    });
    return frag;
  };
  $$("[data-split]").forEach(h => {
    h.setAttribute("aria-label", h.textContent.trim().replace(/\s+/g, " "));   // screen readers get the sentence, not word fragments
    const kids = words(h, { i: 0 }); h.textContent = ""; h.append(kids);
    h.classList.add("is-split");
  });
  $$("[data-stagger]").forEach(list => [...list.children].forEach((k, i) => k.style.setProperty("--i", i)));
  // A fully clipped element (the wipe start state) counts as not intersecting, so for wipes we watch the parent instead.
  const watch = new Map();
  all.forEach(el => { const t = el.dataset.reveal === "wipe" ? el.parentElement : el; watch.set(t, [...(watch.get(t) || []), el]); });
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { watch.get(e.target).forEach(el => el.classList.add("in")); io.unobserve(e.target); }
  }), { threshold: 0, rootMargin: "100000px 0px -6% 0px" });   // root reaches far above the screen, so anything already scrolled past is revealed too
  watch.forEach((_, t) => io.observe(t));
}

/* 3. numbers count up (keeps any prefix or suffix, such as the + in 100+).
   The stats on the pinned stage count when the stage reveals them (phase 1), not when the page first reaches them. */
const stage = document.getElementById("scrolly");
const inPinned = el => stage && stage.contains(el) && stage.classList.contains("on");
let startStats = () => {};
if (!reduced && hasIO) {
  const done = new WeakSet();
  const run = el => {
    if (done.has(el)) return; done.add(el);
    const m = el.dataset.final.match(/^(\D*)(\d[\d,]*)(.*)$/); if (!m) return;
    const end = +m[2].replace(/,/g, ""), t0 = performance.now();
    const tick = t => { const k = Math.min(1, (t - t0) / 1300); el.textContent = m[1] + Math.round(end * (1 - Math.pow(1 - k, 4))) + m[3]; if (k < 1) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  };
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && !inPinned(e.target)) { run(e.target); io.unobserve(e.target); } }), { threshold: .6 });
  $$(".stats b,.fig-tile b").forEach(el => {
    el.dataset.final = el.textContent.trim();
    const m = el.dataset.final.match(/^(\D*)(\d[\d,]*)(.*)$/); if (!m) return;
    el.textContent = m[1] + "0" + m[3]; io.observe(el);
  });
  startStats = () => { if (stage) $$("[data-final]", stage).forEach(run); };
}

/* 3b. pinned scroll stages. A [data-stage] section is a tall track with one sticky stage inside it. It gets .on only where that
   works: a wide screen, motion allowed, and scroll-linked animation supported. Everywhere else the plain layout stays. */
const stageEls = $$("[data-stage]");
const mqPin = matchMedia("(min-width: 900px) and (prefers-reduced-motion: no-preference)");
const canPin = () => hasIO && mqPin.matches && window.CSS && CSS.supports("animation-timeline", "view()");
const applyStages = () => { const on = canPin(); stageEls.forEach(el => el.classList.toggle("on", on)); if (!on) startStats(); };
applyStages(); mqPin.addEventListener("change", applyStages);

if (stage && hasIO) {
  // The home sequence, measured in vh from the moment the stage pins: 0 card grows, 1 stats show (then the card spreads to fill the screen).
  // Each phase is a block behind the stage; the one crossing the top of the screen is current.
  const MARKS = [0, 70, 215];
  const regions = MARKS.slice(0, -1).map((m, k) => {
    const r = document.createElement("i"); r.className = "sc-sent"; r.setAttribute("aria-hidden", "true"); r.dataset.k = k;
    r.style.cssText = `top:${m}vh;height:${MARKS[k + 1] - m}vh`; stage.append(r); return r;
  });
  const pio = new IntersectionObserver(es => {
    const hit = es.filter(e => e.isIntersecting).map(e => +e.target.dataset.k).sort((a, b) => b - a)[0];
    if (hit === undefined) return;
    if (hit >= 1 && stage.classList.contains("on")) startStats();
  }, { rootMargin: "0px 0px -99% 0px" });
  regions.forEach(r => pio.observe(r));
}

/* 3c. services page, case studies. The pinned stage moves the cases by scroll alone (CSS). This only keeps the tab semantics true
   (the case in view is the selected tab) and makes a tab click or arrow key scroll to its case, so what you chose is what you see.
   Each case owns 70vh of the track, the same number as css/services.css. */
const cs = document.getElementById("cases");
if (cs && hasIO && cs.querySelector(".cf-tab")) {
  const SEG = 70, tabs = $$(".cf-tab", cs), panels = $$(".cf-panel", cs);
  const show = k => { cs.dataset.cstep = k; tabs.forEach((t, j) => { t.setAttribute("aria-selected", j === k); t.tabIndex = j === k ? 0 : -1; panels[j].classList.toggle("on", j === k); panels[j].tabIndex = j === k ? 0 : -1; }); };   // pinned, the other panels are on the page but invisible, so keep focus off them
  const regions = tabs.map((_, k) => {
    const r = document.createElement("i"); r.className = "cs-sent"; r.setAttribute("aria-hidden", "true"); r.dataset.k = k;
    r.style.cssText = `position:absolute;left:0;width:1px;pointer-events:none;top:${k * SEG}vh;height:${SEG}vh`; cs.append(r); return r;
  });
  const cio = new IntersectionObserver(es => {
    if (!cs.classList.contains("on")) return;
    const hit = es.filter(e => e.isIntersecting).map(e => +e.target.dataset.k).sort((a, b) => b - a)[0];
    if (hit !== undefined && hit !== +cs.dataset.cstep) show(hit);
  }, { rootMargin: "0px 0px -99% 0px" });
  regions.forEach(r => cio.observe(r));
  show(0);
  mqPin.addEventListener("change", () => show(Math.max(0, tabs.findIndex(t => t.getAttribute("aria-selected") === "true"))));
  const goCase = k => {
    if (!cs.classList.contains("on") || +cs.dataset.cstep === k) return;
    scrollTo({ top: cs.getBoundingClientRect().top + scrollY + (k * SEG + SEG / 2) * innerHeight / 100, behavior: "instant" });
  };
  tabs.forEach((t, k) => { t.addEventListener("click", () => goCase(k)); t.addEventListener("focus", () => goCase(k)); });
}

/* 3e. services page, client highlights: split a [data-wordlit] paragraph into words (spans around each word, the spaces stay plain text, so the
   words read exactly as before). CSS lights each word as it crosses the screen (css/services.css .lw). Not under reduced motion. */
if (!reduced && window.CSS && CSS.supports("animation-timeline", "view()")) {
  $$("[data-wordlit]").forEach(el => {
    const walk = node => { [...node.childNodes].forEach(n => {
      if (n.nodeType === 3) { const f = document.createDocumentFragment(); n.textContent.split(/(\s+)/).forEach(t => { if (!t) return; if (/^\s+$/.test(t)) f.append(t); else { const w = document.createElement("span"); w.className = "lw"; w.textContent = t; f.append(w); } }); n.replaceWith(f); }
      else if (n.nodeType === 1) walk(n); }); };
    walk(el);
    // inline words all read the paragraph's scroll progress, so each gets its own slot (--k, 0 for the first word to 1 for the last) and lights in reading order
    const ws = $$(".lw", el); ws.forEach((w, i) => w.style.setProperty("--k", (ws.length > 1 ? i / (ws.length - 1) : 0).toFixed(3)));
  });
}

/* 3d. team page: the glass island. As a group's title and description scroll up they fold into the island: each frame the scroll position sets
   how far (0 to 1) they have travelled to the island's spot, and they move, shrink and fade by exactly that much, so scrolling back unfolds them.
   Near the end of the trip (0.9) the island pops in carrying the group's name, and it goes when that group's people have left the screen.
   The island's text sits in a data attribute drawn by CSS, so it is not a second copy of the title for screen readers or search.
   Reduced motion: no folding, the island simply appears and goes at the same moments. */
const tgroups = $$("#team .group");
if (tgroups.length) {
  const isl = document.createElement("div"); isl.className = "island"; isl.setAttribute("aria-hidden", "true");
  const tx = document.createElement("span"); tx.className = "t"; isl.append(tx); document.body.append(isl);
  const LINE = 112, END_Y = 150;                       // the title is "in" when its centre is 150px from the top; LINE is just under the menu bar
  const G = tgroups.map(g => ({ g, head: g.querySelector(".ghead"), h2: g.querySelector("h2"), p: g.querySelector(".ghead p"), row: g.querySelector(".people") }));
  let cur = -1, raf = 0, fs = [];
  const sizes = () => { fs = G.map(x => parseFloat(getComputedStyle(x.h2).fontSize) || 48); };
  const ease = t => t * t * (3 - 2 * t);
  const update = () => {
    raf = 0;
    const startY = Math.min(innerHeight * .55, 440), pillY = parseFloat(getComputedStyle(isl).top) + isl.offsetHeight / 2, pillX = innerWidth / 2;
    // read everything first, then write (no layout thrash)
    const r = G.map(x => { const hr = x.head.getBoundingClientRect(); return { top: hr.top, left: hr.left, row: x.row.getBoundingClientRect().bottom }; });
    let k = -1;
    G.forEach((x, i) => {
      const cy = r[i].top + x.h2.offsetTop + x.h2.offsetHeight / 2;
      const raw = Math.max(0, Math.min(1, (startY - cy) / (startY - END_Y))), e = ease(raw);
      if (raw >= .9 && r[i].row > LINE + 60) k = i;
      if (reduced) return;
      if (raw <= 0) { x.h2.style.transform = x.p.style.transform = x.h2.style.opacity = x.p.style.opacity = ""; return; }
      const fold = (el, left, top, w, h, endScale, fade) => {
        const dx = pillX - (left + w / 2), dy = pillY - (top + h / 2), sc = 1 + (endScale - 1) * e;
        el.style.transform = `translate(${(dx * e).toFixed(1)}px,${(dy * e).toFixed(1)}px) scale(${sc.toFixed(3)})`;
        el.style.opacity = (1 - ease(Math.max(0, Math.min(1, (raw - fade) / (1 - fade))))).toFixed(3);
      };
      fold(x.h2, r[i].left + x.h2.offsetLeft, r[i].top + x.h2.offsetTop, x.h2.offsetWidth, x.h2.offsetHeight, Math.max(.2, 24 / fs[i]), .5);   // ends at the island text size
      fold(x.p, r[i].left + x.p.offsetLeft, r[i].top + x.p.offsetTop, x.p.offsetWidth, x.p.offsetHeight, .14, .3);   // the description is gone first
    });
    if (k === cur) return;
    const was = cur; cur = k;
    if (k < 0) { isl.classList.remove("on"); return; }
    tx.dataset.t = G[k].h2.getAttribute("aria-label") || G[k].h2.textContent.trim();
    isl.classList.add("on");
    if (was >= 0 && !reduced) tx.animate([{ opacity: 0, translate: "0 8px" }, { opacity: 1, translate: "0 0" }], { duration: 320, easing: "cubic-bezier(.16,1,.3,1)" });
  };
  const queue = () => { if (!raf) raf = requestAnimationFrame(update); };
  addEventListener("scroll", queue, { passive: true }); addEventListener("resize", () => { sizes(); queue(); });
  addEventListener("load", () => { sizes(); queue(); });
  sizes(); update();
}

/* 5b. logo band (alumni placements). Four copies of the logo set, each sliding left by 100% of its own width, so the loop is seamless.
   Speed matches the reference's, about 43px a second. The copies carry no text (the names live once, in the first set) and are hidden from
   screen readers. Not built under reduced motion, so the logos stay a still, complete, wrapped row. */
$$("[data-marquee]").forEach(m => {
  const set = m.querySelector(".m-set"); if (reduced || !set) return;
  for (let i = 0; i < 3; i++) {
    const c = set.cloneNode(true); c.setAttribute("aria-hidden", "true");
    c.querySelectorAll(".sr").forEach(x => x.remove());
    m.append(c);
  }
  m.classList.add("on");
  const speed = () => m.style.setProperty("--dur", Math.max(20, set.getBoundingClientRect().width / 43).toFixed(1) + "s");
  speed(); if ("ResizeObserver" in window) new ResizeObserver(speed).observe(set); addEventListener("load", speed);
});

/* 5. carousels: buttons, progress, and disabled ends (no scroll listener: observers on the first and last card) */
$$("[data-carousel]").forEach((sc, i) => {
  const wrap = document.createElement("div"); wrap.className = "car"; sc.before(wrap); wrap.append(sc);
  const ctrl = document.createElement("div"); ctrl.className = "car-ctrl";
  ctrl.innerHTML = '<button type="button" class="car-btn car-prev" aria-label="Previous"></button><div class="car-bar" aria-hidden="true"><i></i></div><button type="button" class="car-btn car-next" aria-label="Next"></button>';
  wrap.append(ctrl);
  const prev = ctrl.querySelector(".car-prev"), next = ctrl.querySelector(".car-next"), bar = ctrl.querySelector("i");
  const step = dir => { const c = sc.firstElementChild, w = c ? c.getBoundingClientRect().width + 16 : 320; sc.scrollBy({ left: dir * w, behavior: reduced ? "auto" : "smooth" }); };
  prev.addEventListener("click", () => step(-1)); next.addEventListener("click", () => step(1));
  if (window.CSS && CSS.supports("animation-timeline: scroll()")) {
    const name = "--car" + i; sc.style.scrollTimeline = name + " inline"; wrap.style.timelineScope = name; bar.style.animationTimeline = name;
  }
  if (hasIO && sc.children.length) {
    const first = sc.firstElementChild, last = sc.lastElementChild;
    const io = new IntersectionObserver(es => es.forEach(e => { (e.target === first ? prev : next).disabled = e.isIntersecting; }), { root: sc, threshold: .98 });
    io.observe(first); io.observe(last);
  }
});
}

/* 7. one screen per scroll. On a wide screen with a mouse or trackpad, every scroll gesture (a wheel notch, a trackpad swipe, PageDown, Space, the arrow keys)
   moves to the NEXT snap point, whatever section it is in, and the rest of that gesture's momentum is swallowed so it moves exactly one.
   CSS scroll-snap alone cannot promise that: a small flick snaps back to where it started. Snap points are the top of every section and then every
   screen-height inside a taller one, so the pinned sequences (home photo card, story cards, Services, case file, About roles) stop at each phase
   and nothing is skipped or out of reach. Points are rebuilt whenever the page height changes (team and story cards are built by site.js).
   Not on phones or tablets, not under reduced motion; window.__aceNoSnap switches it off (the layout tests use that). The scrollbar, links and
   find-in-page still move the page freely. */
{
  const root = document.documentElement;
  const wide = matchMedia("(min-width:900px) and (hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)");
  let pts = [], timer = 0, busy = false, lastWheel = 0, endTimer = 0;
  const on = () => wide.matches && !window.__aceNoSnap;
  // Stops inside the pinned sequences are picked by phase (a stop is a moment where the picture is complete), in vh after the section's top.
  const STAGE = {
    scrolly: (T, s, vh) => { const w = s.querySelector(".clients .wrap"); return [T, T + vh, w ? Math.round(w.getBoundingClientRect().top + scrollY - vh * .14) : T + vh * 1.9]; },
    storystage: (T, s, vh) => [0, 100, 200].map(k => T + k * vh / 100),
    svcstage: (T, s, vh) => [0, 66, 138, 208, 300].map(k => T + k * vh / 100),
    cases: (T, s, vh) => { const n = s.querySelectorAll(".cf-panel").length || 6, a = [0]; for (let i = 1; i < n - 1; i++) a.push(70 * i + 28); a.push(70 * (n - 1) + 20); return a.map(k => T + k * vh / 100); },
    run: (T, s, vh) => [0, 128, 230].map(k => T + k * vh / 100)
  };
  const BLOCKS = ".wrap > *, .group, .time > li, .cards > *, .steps > li, .ladder > *";
  const build = () => {
    pts = [];
    if (!on()) { root.classList.remove("snap"); return; }
    const vh = innerHeight, max = Math.max(0, root.scrollHeight - vh), stops = [], blocks = [];
    document.querySelectorAll("main>section, .foot").forEach(s => {
      const r = s.getBoundingClientRect(), T = getComputedStyle(s).position === "sticky" ? 0 : Math.round(r.top + scrollY);
      const f = s.classList.contains("on") && STAGE[s.id];
      if (f) f(T, s, vh).forEach(y => stops.push({ y: Math.round(y), hard: true }));
      else {
        // a section of Team groups opens where the first group's title has folded into the menu pill, not part-way through the fold
        const g = s.querySelector(".group .ghead h2"), gy = g ? Math.round(g.closest(".ghead").getBoundingClientRect().top + scrollY + g.offsetTop + g.offsetHeight / 2 - 140) : 0;
        stops.push({ y: g && Math.abs(gy - T) < vh * .3 ? gy : T, hard: false });
        s.querySelectorAll(BLOCKS).forEach(el => {
          if (el.closest("[aria-hidden=true]")) return;
          const h = el.matches(".group") && el.querySelector(".ghead h2");
          // a Team group: stop where its title has folded into the menu pill (title centre 140px from the top) with the portraits fully in view
          if (h) { const hd = h.closest(".ghead"); blocks.push(Math.round(hd.getBoundingClientRect().top + scrollY + h.offsetTop + h.offsetHeight / 2 - 140)); }
          else if (!el.matches(".wrap > .group")) blocks.push(Math.round(el.getBoundingClientRect().top + scrollY) - 112);   // a block's top, clear of the menu bar
        });
      }
    });
    // clean list: sorted, inside the page, no two within a tenth of a screen
    const base = []; stops.sort((a, b) => a.y - b.y).forEach(o => { o.y = Math.max(0, Math.min(o.y, max)); const l = base[base.length - 1]; if (!l || o.y - l.y > vh * .12) base.push(o); });
    if (!base.length || base[base.length - 1].y < max - vh * .12) base.push({ y: max, hard: false });
    // fill any gap taller than a screen with equal steps, each nudged to the nearest block top
    const out = [];
    base.forEach((o, i) => {
      out.push(o.y); const nx = base[i + 1]; if (!nx || o.hard) return;
      const gap = nx.y - o.y, n = Math.ceil(gap / vh - .02); let prev = o.y;
      for (let k = 1; k < n; k++) {
        const ideal = o.y + gap * k / n; let c = ideal, best = vh * .22;
        blocks.forEach(y => { const d = Math.abs(y - ideal); if (d < best && y - prev <= vh && nx.y - y <= (n - k) * vh + vh * .05) { best = d; c = y; } });
        out.push(Math.round(c)); prev = Math.round(c);
      }
    });
    pts = [...new Set(out)].sort((a, b) => a - b);
    root.dataset.snapPoints = pts.join(",");
    root.classList.add("snap");
  };
  const later = () => { clearTimeout(timer); timer = setTimeout(build, 160); };
  // one move: glide to the next point with our own frame-by-frame animation (the browser's built-in smooth scroll can stop part-way, ours always lands exactly);
  // busy until it has landed AND the wheel has been quiet for 130ms, which swallows trackpad momentum
  let raf = 0;
  const release = () => { clearTimeout(endTimer); endTimer = setTimeout(() => { if (performance.now() - lastWheel < 130) release(); else busy = false; }, 160); };
  const glide = to => {
    cancelAnimationFrame(raf); busy = true; clearTimeout(endTimer);
    const from = scrollY, dist = to - from, dur = Math.min(1000, Math.max(520, Math.abs(dist) * .55)), t0 = performance.now();
    const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;   // ease in and out
    const step = now => {
      const t = Math.min(1, (now - t0) / dur);
      scrollTo({ top: t < 1 ? from + dist * ease(t) : to, behavior: "instant" });   // "instant" beats the page's scroll-behavior:smooth
      if (t < 1) raf = requestAnimationFrame(step); else release();
    };
    raf = requestAnimationFrame(step);
  };
  const go = dir => {
    const y = Math.round(scrollY), next = dir > 0 ? pts.find(p => p > y + 4) : [...pts].reverse().find(p => p < y - 4);
    if (next === undefined) return false;
    glide(next); return true;
  };
  addEventListener("pointerdown", () => { cancelAnimationFrame(raf); if (busy) { busy = false; clearTimeout(endTimer); } });   // grabbing the scrollbar or touching hands control back
  addEventListener("wheel", e => {
    if (!on() || !pts.length || e.ctrlKey || e.metaKey || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
    const now = performance.now(); const quiet = now - lastWheel > 130; lastWheel = now;
    e.preventDefault();
    if (busy || !e.deltaY) return;
    if (!quiet && Math.abs(e.deltaY) < 4) return;
    go(e.deltaY > 0 ? 1 : -1);
  }, { passive: false });
  addEventListener("keydown", e => {
    if (!on() || !pts.length || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target; if (t !== document.body && t !== root) return;   // never steal keys from a focused control (tabs, links, buttons)
    const k = e.key; let dir = 0;
    if (k === "PageDown" || k === "ArrowDown" || (k === " " && !e.shiftKey)) dir = 1;
    else if (k === "PageUp" || k === "ArrowUp" || (k === " " && e.shiftKey)) dir = -1;
    else if (k === "Home") { e.preventDefault(); if (!busy) glide(0); return; }
    else if (k === "End") { e.preventDefault(); if (!busy) glide(pts[pts.length - 1]); return; }
    if (!dir) return;
    e.preventDefault(); if (!busy) go(dir);
  });
  new ResizeObserver(later).observe(document.body);
  addEventListener("resize", later); addEventListener("load", later);
  wide.addEventListener("change", later);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);
  build();
}
