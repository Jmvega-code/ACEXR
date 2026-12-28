/* AceXR · Obsidian Arc. Datos relativos para GitHub Pages y apertura local. */
"use strict";

function loadLocal() {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "./data/acexr_local.js";
    script.onload = () => resolve(window.ACEXR_LOCAL?.daily);
    script.onerror = () => reject(new Error("Falta el registro local."));
    document.head.appendChild(script);
  });
}
async function loadDaily() {
  if (location.protocol === "file:") return loadLocal();
  const res = await fetch("./data/acexr_daily.json", { cache: "no-cache" });
  if (!res.ok) throw new Error("Error HTTP " + res.status);
  return res.json();
}

function normalize(daily) {
  if (!Array.isArray(daily?.days)) throw new Error("Formato de datos inesperado.");
  const photos = Object.create(null);
  for (const [key, file] of Object.entries(daily.photos || {})) {
    if (typeof file === "string" && /^[^\\/]+\.(png|jpe?g|webp)$/i.test(file)) {
      photos[key.trim()] = "./images/" + encodeURIComponent(file);
    }
  }
  const dates = daily.days
    .map((day) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date) || !Array.isArray(day.best)) throw new Error("Día inválido.");
      return {
        date: day.date,
        items: day.best
          .map((b) => {
            if (typeof b.challenge !== "string" || !Number.isFinite(b.ace_score))
              throw new Error("Resultado inválido.");
            const scores = (b.attempt_scores || []).filter(Number.isFinite);
            return {
              ...b,
              challenge: b.challenge.trim(),
              match_total: !!b.match_total,
              attempts: Number.isInteger(b.attempts) ? b.attempts : scores.length,
              scores: scores.length ? scores : [b.ace_score],
            };
          })
          .sort((a, b) => b.ace_score - a.ace_score),
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  return {
    dates,
    photos,
    maps: Object.assign(Object.create(null), daily.stage_maps),
    tips: Object.assign(Object.create(null), daily.stage_tips),
    updated: daily.updated_at,
    history: daily.stages || [],
  };
}

function showFailure() {
  const msg = document.createElement("section");
  msg.className = "nothing";
  msg.setAttribute("role", "alert");
  msg.textContent =
    location.protocol === "file:"
      ? "No se pudo abrir el registro local. Comprueba que data/acexr_local.js esté junto a los demás datos."
      : "No se pudo cargar el registro de AceXR. ";
  const retry = document.createElement("button");
  retry.textContent = "Reintentar";
  retry.onclick = () => location.reload();
  msg.append(retry);
  document.querySelector("#main").replaceChildren(msg);
}

function start(db) {
  const days = db.dates;
  if (!days.length) {
    document.querySelector("#main").innerHTML = '<p class="nothing">Aún no hay sesiones registradas.</p>';
    document.querySelector("#theme").hidden = true;
    return;
  }
  // Una foto opcional nunca debe ocultar las puntuaciones ni interrumpir la navegación.
  document.addEventListener(
    "error",
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement)) return;
      const placeholder = document.createElement("span");
      placeholder.className = img.className + " no-img";
      placeholder.innerHTML = icon("target", 24);
      placeholder.setAttribute("role", "img");
      placeholder.setAttribute("aria-label", "Foto no disponible");
      img.replaceWith(placeholder);
    },
    true,
  );

  const $ = (q) => document.querySelector(q),
    $$ = (q) => Array.from(document.querySelectorAll(q));
  const esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (x) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[x],
    );
  const all = days.flatMap((d, i) => d.items.map((r, j) => Object.assign(r, { day: i, id: i + "-" + j })));
  const firsts = [...new Map([...all].reverse().map((b) => [b.challenge, b])).values()].sort((a, b) =>
    a.challenge.localeCompare(b.challenge, "es"),
  );
  function selectGroup() {
    const rows = days[s.day].items;
    s.kind = rows.length > 0 && rows.every((b) => b.match_total);
  }
  const byId = (id) => all.find((r) => r.id === id);
  const fmt = (v, n = 2) => (v == null ? "—" : v.toFixed(n).replace(".", ","));
  const pad = (n) => String(n).padStart(2, "0");
  const dateText = (i, full = false) =>
    new Intl.DateTimeFormat("es-ES", {
      ...(full ? { weekday: "short", year: "numeric" } : {}),
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    })
      .format(new Date(days[i].date + "T12:00:00Z"))
      .replace(/[.,]/g, "");
  const labels = { session: "Sesión", history: "Histórico", catalog: "Catálogo" };
  const s = {
    day: 0,
    page: "session",
    slide: 0,
    kind: false,
    filter: "all",
    order: "score",
    query: "",
    history:
      firsts.find((b) => !b.match_total && all.some((x) => x.challenge === b.challenge && x.day !== b.day))
        ?.challenge || firsts[0]?.challenge,
    panel: "info",
    mobileChart: false,
  };
  selectGroup();
  const THEME = {
    font: "Barlow,sans-serif",
    bg: "#101416",
    text: "#f4f7f5",
    secondary: "#c6cecd",
    border: "#546162",
    borderStrong: "#879291",
    borderFaint: "#495052",
    fill: "#353d40",
    series: "var(--accent)",
    stop: "#75dddc",
  };
  const art = {
    session: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
    history: "M3 3v18h18M6 15l5-6 4 3 6-8m-5 0h5v5",
    catalog: "M2.5 5 9 2.5l6 2.5 6.5-2.5v16L15 21l-6-2.5L2.5 21zM9 2.5v16M15 5v16",
    date: "M3 5h18v16H3zM7.5 3v4m9-4v4M3 10h18M8 14h2m4 0h2m-8 3h2",
    theme: "M12 2 3.5 7v10l8.5 5 8.5-5V7z",
    down: "m6 9 6 6 6-6",
    next: "m9 5 7 7-7 7",
    back: "m15 5-7 7 7 7",
    expand: "M6 18 18 6M7 6h11v11",
    close: "m5 5 14 14M5 19 19 5",
    target: "M12 1v6m0 10v6M1 12h6m10 0h6M11 12h2",
    pulse: "M1 12h5l4-9 4 18 4-9h5",
    gold: "M7 3h10v6a5 5 0 0 1-10 0zM7 5H3v2c0 3 2 5 5 5m9-7h4v2c0 3-2 5-5 5m-4 2v4m-4 3h8m-6-3h4l2 3H8z",
    medal: "M7 14 4 21l5-2 3 3 2-6m4-2 2 7-5-2-3 3M9 9l2 2 4-4",
    list: "M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1",
    sort: "M5 6h14M5 12h14M5 18h14M10 4v4m5 2v4m-6 2v4",
    search: "m15 15 6 6",
    stack: "m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
    image: "M3 4h18v16H3zM3 18l5-5 3 3 5-6 5 6",
  };
  const extras = {
    target: '<circle cx="12" cy="12" r="8"/>',
    medal: '<circle cx="12" cy="9" r="7"/>',
    search: '<circle cx="10" cy="10" r="6.5"/>',
    image: '<circle cx="9" cy="9" r="1.3"/>',
    theme: '<path fill="currentColor" d="M12 5v14l6-3.5v-7z" stroke="none"/>',
  };
  const icon = (k, w = 18) =>
    `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.7" aria-hidden="true"><path d="${art[k]}"/>${extras[k] || ""}</svg>`;
  const cut = '<i class="slashes" aria-hidden="true"></i>';
  function rank(n) {
    return [
      [175, "Ace", "#ff4c65"],
      [150, "Diamond", "#61e8ee"],
      [125, "Platinum", "#cf99ff"],
      [100, "Gold", "#ffd15b"],
      [70, "Silver", "#cbd3dc"],
      [40, "Bronze", "#e8a56a"],
      [0.001, "Steel", "#8daeff"],
    ].find((t) => n >= t[0]);
  }
  function badge(n) {
    const r = rank(n);
    if (!r) return "";
    return `<span class="badge" style="--rank:${r[2]}"><svg width="15" height="16" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">${r[1] === "Ace" ? '<path d="M1 15 8 2h2l7 13-8-4-8 4Zm6-1 2 1 2-1-2 4Z"/>' : '<path d="m9 1 8 4v5l-8 7-8-7V5Z" opacity=".22"/><path d="M1 5 9 1l8 4v3L9 4 1 8Zm0 5 8-4 8 4-8 7z"/>'}</svg>${r[1]}</span>`;
  }
  function picture(b, cl = "thumb") {
    const src = db.photos[b.challenge];
    return src
      ? `<img alt="" class="${cl}" src="${esc(src)}" decoding="async" loading="${cl === "thumb" || cl === "tile-photo" ? "lazy" : "eager"}">`
      : `<span class="${cl} no-img">${icon("gold", 25)}</span>`;
  }
  function picker(key, cap, values, chosen, extra = "", ico = "") {
    const v = values.find((a) => String(a[0]) === String(chosen)) || values[0];
    return `<label class="picker ${extra}">${ico ? icon(ico) : ""}<span>${esc(v[1])}</span>${icon("down", 15)}<select aria-label="${cap}" id="${key}">${values.map((a) => `<option value="${esc(a[0])}" ${a === v ? "selected" : ""}>${esc(a[1])}</option>`).join("")}</select></label>`;
  }
  const stages = () => days[s.day].items.filter((b) => !b.match_total),
    active = () => stages()[s.slide];
  function setNav() {
    $("#nav").innerHTML = Object.entries(labels)
      .map(
        ([k, v]) =>
          `<button type="button" data-page="${k}" ${k === s.page ? 'aria-current="page"' : ""}>${icon(k, 17)}${v}</button>`,
      )
      .join("");
    $("#datePicker").innerHTML = picker(
      "date",
      "Elegir sesión",
      days.map((d, i) => [i, dateText(i, true)]),
      s.day,
      "calendar",
      "date",
    );
    if (Number.isFinite(Date.parse(db.updated)))
      $("#stamp").textContent =
        "Actualizado · " +
        new Intl.DateTimeFormat("es-ES", {
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "America/Los_Angeles",
        }).format(new Date(db.updated)) +
        " PT";
  }
  function dateHelp() {
    return [3, 5].includes(new Date(days[s.day].date + "T12:00:00Z").getUTCDay())
      ? `<span class="plan">${icon("target", 15)} Día de precisión · según el plan</span>`
      : "";
  }
  function summary() {
    const a = stages(),
      q = a.filter((b) => b.gold_threshold > 0 && b.hit_factor != null),
      g = q.filter((b) => b.hit_factor >= b.gold_threshold);
    return `<section class="indicators" aria-label="Resumen de sesión">${[
      ["target", "Stages", a.length],
      ["stack", "Intentos", a.reduce((n, b) => n + b.attempts, 0)],
      ["gold", "Gold o más", !q.length ? "—" : g.length + "<small>/" + q.length + "</small>"],
      ["medal", "Récords", a.filter((b) => b.pb).length],
    ]
      .map(
        ([ic, txt, v]) =>
          `<div class="indicator">${icon(ic, 27)}<div><div class="mono">${txt}</div><b>${v}</b></div></div>`,
      )
      .join("")}</section>`;
  }
  function reticle() {
    const ticks = Array.from(
      { length: 72 },
      (_, i) =>
        `<path transform="rotate(${i * 5} 120 120)" d="M120 16v${i % 9 === 0 ? 10 : i % 3 === 0 ? 5 : 2}"/>`,
    ).join("");
    return `<svg class="hud" viewBox="0 0 240 240" fill="none" stroke="currentColor" aria-hidden="true"><g opacity=".5">${ticks}<circle cx="120" cy="120" r="90" stroke-width=".6"/><circle cx="120" cy="120" r="57" stroke-dasharray="2 5" stroke-width=".7"/></g><path d="M120 1v36m0 166v36M1 120h36m166 0h36" opacity=".9"/><path d="M95 120h16m18 0h16M120 95v16m0 18v16" stroke-width="1.4"/><circle cx="120" cy="120" r="2" stroke="none" fill="var(--accent)"/><path d="M12 37V12h25m166 0h25v25m0 166v25h-25m-166 0H12v-25" stroke="var(--accent)" opacity=".95" stroke-width="1.5"/></svg>`;
  }
  function feature() {
    const b = active(),
      len = stages().length;
    const name = b.challenge.replace(/\s*\(SC-\d+\)$/, "");
    const [sn, sd] = fmt(b.ace_score).split(",");
    return `<section class="focus" aria-label="Stage destacado"><article class="feature">
 <div class="cover">${picture(b, "scenery")}</div><div class="cover-layer"></div>${reticle()}
 <div class="feature-copy">
 <div class="eyebrow">${cut}${s.slide === 0 ? "Mejor stage" : "Stage " + pad(s.slide + 1)}</div>
 <h2 class="stage-title ${name.length > 22 ? "small-title" : name.length > 16 ? "mid-title" : ""}">${esc(name)}</h2>
 <div class="hero-score"><strong>${sn}<span>,${sd}</span></strong><div><span class="mono">Ace Score</span>${badge(b.ace_score)}</div></div>
 <div class="hero-nums"><div><span>Hit factor</span><b>${fmt(b.hit_factor)}</b></div><div><span>Tiempo</span><b>${fmt(b.time_s)} <small>s</small></b></div><div><span>Intentos</span><b>${b.attempts}</b></div></div>
 <div class="hero-buttons"><button type="button" class="primary" data-open="${b.id}">Ver detalle ${icon("expand", 16)}</button>${db.maps[b.challenge] ? `<button type="button" class="secondary" data-open="${b.id}" data-mode="map">${icon("catalog", 17)} Plano</button>` : ""}</div></div>
 ${len > 1 ? `<div class="counter">${pad(s.slide + 1)} <em>/ ${pad(len)}</em></div><div class="carousel"><button class="square" data-shift="-1" aria-label="Stage anterior">${icon("back", 17)}</button><button class="square" data-shift="1" aria-label="Stage siguiente">${icon("next", 17)}</button></div>` : ""}</article>
 ${plotPanel(b)}</section>`;
  }
  function plotPanel(b) {
    return `<section class="plotpanel ${s.mobileChart ? "is-open" : ""}">
 <div class="panel-heading"><h2>Rendimiento</h2><span class="mono">${b.attempts} ${b.attempts === 1 ? "intento" : "intentos"}</span></div>
 <button type="button" class="chart-switch" aria-expanded="${s.mobileChart}" aria-controls="plotarea" data-switch="graph"><span>${icon("pulse", 19)} Rendimiento</span>${spark(b.scores)}${icon("down")}</button>
 <div id="plotarea">
 <div class="plot-key"><span class="key-line">Ace Score</span><span class="key-dot">Media · ${fmt(b.avg_ace_score)}</span></div>
 ${plot(b.scores, "mainPlot", null, b.avg_ace_score)}
 <div class="plot-stats"><div><span class="mono">Récord personal</span><b>${fmt(b.hist_best_ace)}</b></div><div><span class="mono">Media histórica</span><b>${fmt(b.hist_avg_ace)}</b></div><div><span class="mono">Del récord</span><b>${b.pct_of_pb != null ? fmt(b.pct_of_pb, 1) + " %" : "—"}</b></div></div></div></section>`;
  }
  function spark(values) {
    const hi = Math.max(...values, 1),
      lo = Math.min(...values, 0);
    return `<svg class="spark" viewBox="0 0 118 28" fill="none" aria-hidden="true"><polyline points="${values.map((v, i) => [(i * 116) / (values.length - 1 || 1) + 1, 25 - (22 * (v - lo)) / (hi - lo)].join(",")).join(" ")}" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
  }

  function mapYdLabel(v, approx) {
    var r = Math.round(v * 10) / 10;
    return (approx ? "~" : "") + (Number.isInteger(r) ? String(r) : r.toFixed(1)) + " yd";
  }

  function n2(v) {
    return String(Math.round(v * 100) / 100);
  }

  function stageMiniMap(map, challenge) {
    var isApprox = Boolean(map && map.approximate);
    var W = 320;
    var H = 185;
    var targets = (map.targets || []).filter(function (t) {
      return Number.isFinite(t.x_yd) && Number.isFinite(t.y_yd);
    });
    if (!targets.length) return "";
    var boxes = map.boxes && map.boxes.length ? map.boxes : [{ label: "Tirador", x_yd: 0, y_yd: 0 }];
    var boxHalf = (map.box_size_yd || 1) / 2;
    var xs = [];
    var ys = [0];
    targets.forEach(function (t) {
      xs.push(t.x_yd);
      ys.push(t.y_yd);
    });
    boxes.forEach(function (b) {
      xs.push(b.x_yd - boxHalf, b.x_yd + boxHalf);
      ys.push(b.y_yd);
    });
    (map.barriers || []).forEach(function (b) {
      xs.push(b.x1_yd, b.x2_yd);
      ys.push(b.y1_yd, b.y2_yd);
    });
    var xMin = Math.min.apply(null, xs) - 1.2;
    var xMax = Math.max.apply(null, xs) + 1.2;
    var yMax = Math.max.apply(null, ys);
    var left = 36;
    var right = W - 12;
    var top = 32;

    var gap = Infinity;
    targets.forEach((a, i) =>
      targets.slice(i + 1).forEach((b) => {
        gap = Math.min(gap, Math.max(Math.abs(a.x_yd - b.x_yd), Math.abs(a.y_yd - b.y_yd)));
      }),
    );
    var targetScale = Math.min(17 / gap, (right - left) / Math.max(1, xMax - xMin));
    var baseY = Math.min(309, Math.max(146, Math.ceil(top + yMax * targetScale)));
    H = baseY + 39;

    var scale = Math.min((right - left) / Math.max(1, xMax - xMin), (baseY - top) / Math.max(1, yMax));
    var cxData = (xMin + xMax) / 2;
    var cxPx = (left + right) / 2;
    function px(x) {
      return cxPx + (x - cxData) * scale;
    }
    function py(y) {
      return baseY - y * scale;
    }
    var xL = px(xMin);
    var xR = px(xMax);

    var levels = [];
    targets.forEach(function (t) {
      if (
        !levels.some(function (v) {
          return Math.abs(v - t.y_yd) < 0.01;
        })
      )
        levels.push(t.y_yd);
    });
    levels.sort(function (a, b) {
      return b - a;
    });
    var levelLabelY = [];
    levels.forEach(function (v) {
      var ly = py(v) + 3.5;
      var prev = levelLabelY.length ? levelLabelY[levelLabelY.length - 1] : null;
      if (prev !== null && ly - prev < 11) ly = prev + 11;
      levelLabelY.push(ly);
    });

    function overlaps(a, b) {
      return a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
    }
    var targetBoxes = targets.map(function (t) {
      var tx = px(t.x_yd);
      var ty = py(t.y_yd);
      var hw = t.shape === "round" || t.shape === "popper" ? 7.5 : t.shape === "metric" ? 6.5 : 8;
      var hh = t.shape === "metric" ? 9 : t.shape === "round" || t.shape === "popper" ? 7.5 : 6.5;
      return { x1: tx - hw, y1: ty - hh, x2: tx + hw, y2: ty + hh };
    });
    var boxPxLbl = Math.max(9, (map.box_size_yd || 1) * scale);
    var boxDepthPxLbl = Math.min(12, Math.max(7, boxPxLbl * 0.6));
    boxes.forEach(function (b) {
      targetBoxes.push({
        x1: px(b.x_yd) - boxPxLbl / 2 - 2,
        y1: baseY - 1,
        x2: px(b.x_yd) + boxPxLbl / 2 + 2,
        y2: baseY + boxDepthPxLbl + 13,
      });
    });
    var placedBoxes = [];
    var labelOrder = targets
      .map(function (_, i) {
        return i;
      })
      .sort(function (a, b) {
        return targets[b].y_yd - targets[a].y_yd || targets[a].x_yd - targets[b].x_yd;
      });
    var labelPos = targets.map(function () {
      return { x: 0, y: 0 };
    });
    labelOrder.forEach(function (i) {
      var t = targets[i];
      var tx = px(t.x_yd);
      var ty = py(t.y_yd);
      var lw = mapYdLabel(t.y_yd, isApprox).length * 5.6;
      var sameRow = targets.filter(function (o, k) {
        return k !== i && Math.abs(o.y_yd - t.y_yd) < 0.01;
      }).length;
      var cands =
        sameRow >= 2
          ? [
              [0, -11],
              [0, 19],
              [-26, 4],
              [26, 4],
              [-22, -11],
              [22, -11],
              [-22, 19],
              [22, 19],
              [0, 30],
              [0, -22],
              [-40, 4],
              [40, 4],
            ]
          : [
              [0, 19],
              [0, -11],
              [22, 19],
              [-22, 19],
              [22, -11],
              [-22, -11],
              [26, 4],
              [-26, 4],
              [0, 30],
              [0, -22],
              [34, 19],
              [-34, 19],
            ];
      var chosen = null;
      for (var c = 0; c < cands.length; c++) {
        var dx = cands[c][0];
        var dy = cands[c][1];
        var lx = tx + dx;
        var ly = ty + dy;
        var box = { x1: lx - lw / 2 - 1, y1: ly - 9, x2: lx + lw / 2 + 1, y2: ly + 2 };
        if (box.x1 < 4 || box.x2 > W - 4 || box.y1 < 18 || box.y2 > baseY - 1) continue;
        if (
          targetBoxes.some(function (o) {
            return overlaps(box, o);
          })
        )
          continue;
        if (
          placedBoxes.some(function (o) {
            return overlaps(box, o);
          })
        )
          continue;
        chosen = [lx, ly];
        placedBoxes.push(box);
        break;
      }
      if (!chosen) {
        chosen = [tx, ty + 19];
        placedBoxes.push({ x1: tx - lw / 2, y1: ty + 10, x2: tx + lw / 2, y2: ty + 21 });
      }
      labelPos[i] = { x: chosen[0], y: chosen[1] };
    });

    var dMin =
      map.dist_min_yd != null
        ? map.dist_min_yd
        : Math.min.apply(
            null,
            targets.map(function (t) {
              return t.y_yd;
            }),
          );
    var dMax =
      map.dist_max_yd != null
        ? map.dist_max_yd
        : Math.max.apply(
            null,
            targets.map(function (t) {
              return t.y_yd;
            }),
          );
    var rangeText =
      Math.abs(dMax - dMin) < 0.01
        ? mapYdLabel(dMin, isApprox)
        : mapYdLabel(dMin, isApprox).replace(" yd", "") + "–" + mapYdLabel(dMax, false);
    var arrowId = "smm-arrow-" + String(challenge).replace(/[^A-Za-z0-9]+/g, "-");
    var hasStop = targets.some(function (t) {
      return Boolean(t.stop);
    });
    var boxPx = Math.max(9, (map.box_size_yd || 1) * scale);
    var boxDepthPx = Math.min(12, Math.max(7, boxPx * 0.6));
    var midBoxX =
      boxes.reduce(function (s, b) {
        return s + px(b.x_yd);
      }, 0) / boxes.length;
    var dashGuides = "2 3";
    var parts = [];
    parts.push('<figure class="map ' + (isApprox ? "map-approx" : "map-official") + '">');
    parts.push(
      '<svg class="map-svg" viewBox="0 0 ' +
        W +
        " " +
        H +
        '" role="img" aria-label="' +
        esc(
          "Mini mapa cenital de " +
            challenge +
            ": " +
            targets.length +
            " blancos, distancias " +
            rangeText +
            " (" +
            map.source_label +
            ")",
        ) +
        '">',
    );
    parts.push(
      '<defs><marker id="' +
        esc(arrowId) +
        '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">',
    );
    parts.push(
      '<path d="M 1 1 L 8 5 L 1 9" fill="none" stroke="' +
        THEME.secondary +
        '" stroke-width="1.4"/></marker></defs>',
    );
    parts.push('<g stroke="' + THEME.borderStrong + '" stroke-width="1" fill="none">');
    parts.push('<path d="M 6 16 L 6 6 L 16 6"/><path d="M 304 6 L 314 6 L 314 16"/>');
    parts.push(
      '<path d="M 6 ' +
        (H - 16) +
        " L 6 " +
        (H - 6) +
        " L 16 " +
        (H - 6) +
        '"/><path d="M 304 ' +
        (H - 6) +
        " L 314 " +
        (H - 6) +
        " L 314 " +
        (H - 16) +
        '"/></g>',
    );
    parts.push(
      '<text x="20" y="15" fill="' +
        THEME.secondary +
        '" font-family="' +
        THEME.font +
        '" font-size="9" letter-spacing="0.08em">',
    );
    parts.push(isApprox ? "VISTA CENITAL · APROXIMADA" : "VISTA CENITAL · A ESCALA");
    parts.push("</text>");
    levels.forEach(function (v, i) {
      parts.push(
        '<line x1="' +
          n2(xL) +
          '" y1="' +
          n2(py(v)) +
          '" x2="' +
          n2(xR) +
          '" y2="' +
          n2(py(v)) +
          '" stroke="' +
          THEME.border +
          '" stroke-width="0.8" stroke-dasharray="' +
          dashGuides +
          '"/>',
      );
      parts.push(
        '<text x="' +
          n2(left - 5) +
          '" y="' +
          n2(levelLabelY[i]) +
          '" text-anchor="end" fill="' +
          THEME.secondary +
          '" font-family="' +
          THEME.font +
          '" font-size="9.5">' +
          esc(mapYdLabel(v, isApprox)) +
          "</text>",
      );
    });
    parts.push(
      '<line x1="' +
        n2(xL) +
        '" y1="' +
        baseY +
        '" x2="' +
        n2(xR) +
        '" y2="' +
        baseY +
        '" stroke="' +
        THEME.borderStrong +
        '" stroke-width="1"' +
        (isApprox ? ' stroke-dasharray="4 3"' : "") +
        "/>",
    );
    parts.push(
      '<line x1="' +
        n2(px(0)) +
        '" y1="' +
        n2(py(yMax) - 6) +
        '" x2="' +
        n2(px(0)) +
        '" y2="' +
        baseY +
        '" stroke="' +
        THEME.borderFaint +
        '" stroke-width="0.8"' +
        (isApprox ? ' stroke-dasharray="2 3"' : "") +
        "/>",
    );
    (map.barriers || []).forEach(function (b) {
      parts.push(
        '<line x1="' +
          n2(px(b.x1_yd)) +
          '" y1="' +
          n2(py(b.y1_yd)) +
          '" x2="' +
          n2(px(b.x2_yd)) +
          '" y2="' +
          n2(py(b.y2_yd)) +
          '" stroke="' +
          THEME.secondary +
          '" stroke-width="3"' +
          (isApprox ? ' stroke-dasharray="4 2"' : "") +
          "/>",
      );
    });
    parts.push(
      '<line x1="' +
        n2(midBoxX) +
        '" y1="' +
        n2(baseY - boxDepthPx - 2) +
        '" x2="' +
        n2(midBoxX) +
        '" y2="' +
        n2(baseY - boxDepthPx - 16) +
        '" stroke="' +
        THEME.secondary +
        '" stroke-width="1" marker-end="url(#' +
        esc(arrowId) +
        ')"/>',
    );
    boxes.forEach(function (b) {
      var bx = px(b.x_yd);
      var anchor = boxes.length > 1 ? (b.x_yd < 0 ? "end" : "start") : "middle";
      var tx = boxes.length > 1 ? (b.x_yd < 0 ? bx - boxPx / 2 - 3 : bx + boxPx / 2 + 3) : bx;
      parts.push(
        '<rect x="' +
          n2(bx - boxPx / 2) +
          '" y="' +
          baseY +
          '" width="' +
          n2(boxPx) +
          '" height="' +
          n2(boxDepthPx) +
          '" fill="' +
          THEME.fill +
          '" stroke="' +
          THEME.text +
          '" stroke-width="1"/>',
      );
      parts.push(
        '<circle cx="' +
          n2(bx) +
          '" cy="' +
          n2(baseY + boxDepthPx / 2) +
          '" r="1.8" fill="' +
          THEME.text +
          '"/>',
      );
      parts.push(
        '<text x="' +
          n2(tx) +
          '" y="' +
          n2(baseY + boxDepthPx + 11) +
          '" text-anchor="' +
          anchor +
          '" fill="' +
          THEME.secondary +
          '" font-family="' +
          THEME.font +
          '" font-size="9.5">' +
          esc(b.label) +
          "</text>",
      );
    });
    targets.forEach(function (t, i) {
      var tx = px(t.x_yd);
      var ty = py(t.y_yd);
      var isStop = Boolean(t.stop);
      var stroke = isStop ? THEME.stop : t.no_shoot ? THEME.secondary : THEME.series;
      var sw = isStop ? 2.2 : 1.6;
      if (t.shape === "round" || t.shape === "popper") {
        parts.push(
          '<circle cx="' +
            n2(tx) +
            '" cy="' +
            n2(ty) +
            '" r="6.5" fill="' +
            THEME.bg +
            '" stroke="' +
            stroke +
            '" stroke-width="' +
            sw +
            '"/>',
        );
      } else {
        var rw = t.shape === "metric" ? 11 : 12;
        var rh = t.shape === "metric" ? 16 : 11;
        parts.push(
          '<rect x="' +
            n2(tx - rw / 2) +
            '" y="' +
            n2(ty - rh / 2) +
            '" width="' +
            rw +
            '" height="' +
            rh +
            '" fill="' +
            THEME.bg +
            '" stroke="' +
            stroke +
            '" stroke-width="' +
            sw +
            '"/>',
        );
      }
      if (t.no_shoot) {
        parts.push(
          '<line x1="' +
            n2(tx - 5) +
            '" y1="' +
            n2(ty + 5) +
            '" x2="' +
            n2(tx + 5) +
            '" y2="' +
            n2(ty - 5) +
            '" stroke="' +
            THEME.secondary +
            '" stroke-width="1.2"/>',
        );
      }
      parts.push(
        '<text x="' +
          n2(tx) +
          '" y="' +
          n2(ty + 3.2) +
          '" text-anchor="middle" fill="' +
          (isStop ? THEME.stop : THEME.text) +
          '" font-family="' +
          THEME.font +
          '" font-size="' +
          (String(t.id).length > 1 ? 7.5 : 9) +
          '" font-weight="600">' +
          esc(t.id) +
          "</text>",
      );
      parts.push(
        '<text x="' +
          n2(labelPos[i].x) +
          '" y="' +
          n2(labelPos[i].y) +
          '" text-anchor="middle" fill="' +
          THEME.text +
          '" font-family="' +
          THEME.font +
          '" font-size="10.5" font-weight="500" stroke="' +
          THEME.bg +
          '" stroke-width="3" paint-order="stroke">' +
          esc(mapYdLabel(t.y_yd, isApprox)) +
          "</text>",
      );
    });
    parts.push("</svg>");
    var caption =
      (isApprox
        ? "Plano aproximado · distancias estimadas ("
        : "Plano oficial · distancias reales en yardas (") +
      (map.source_label || "") +
      ") · " +
      rangeText +
      (hasStop ? " · SP = stop plate" : "");
    parts.push('<figcaption class="map-caption">' + esc(caption) + "</figcaption></figure>");
    return parts.join("");
  }

  // Leyenda del plano: solo explica los símbolos que salen en ese stage.
  const MAP_WORDS = {
    clamshell: "Clamshell: papel que un no-shoot tapa y destapa.",
    péndulo: "Péndulo: papel que se balancea de lado a lado.",
    móvil: "Móvil: papel que cruza de un lado a otro.",
    dron: "Dron de metal.",
    estrella: "Estrella pequeña sobre un poste.",
    diana: "Diana cuadrada de papel.",
    pavo: "Pavo: no suma puntos, no le tires.",
  };
  function mapSymbol(t) {
    const name = t.size_label || "";
    if (t.stop) return ["stop", "Stop plate: va siempre el último y detiene el reloj."];
    if (t.id === "NS") return ["ns", "No-shoot: no le des, resta 10 puntos."];
    if (MAP_WORDS[name]) return [name, MAP_WORDS[name]];
    if (name.startsWith("Texas Star")) return ["star", "Texas Star: cinco platos en una rueda que gira al caer uno."];
    if (name.startsWith("rack")) return ["rack", `Rack: soporte con ${parseInt(name.slice(8), 10)} platos pequeños.`];
    if (name.startsWith("2 blancos"))
      return [name, "Dos blancos en el mismo sitio" + (name.includes("no-shoot") ? ", con un no-shoot entre ellos." : ", uno encima del otro.")];
    if (t.no_shoot) return ["covered", "Papel con un no-shoot delante: solo cuenta lo que queda libre."];
    if (t.shape === "metric") return ["paper", "Blanco de papel."];
    if (t.shape === "popper") return ["popper", "Popper: metal con forma de persona, cae al darle."];
    if (t.shape === "round") return ["plate", "Plato redondo de metal."];
    return ["steel", "Metal cuadrado o rectangular."];
  }
  function mapIds(ids) {
    const runs = [];
    for (const id of new Set(ids)) {
      const [, head, num] = /^(\D*)(\d*)$/.exec(id) || [, id, ""];
      const last = runs.at(-1);
      if (last && num && last.head === head && +num === last.to + 1) last.to = +num;
      else runs.push({ head, id, from: +num, to: +num });
    }
    return runs.map((r) => (r.to > r.from ? r.id + (r.to > r.from + 1 ? "–" : ", ") + r.head + r.to : r.id)).join(", ");
  }
  function mapKey(map) {
    const groups = new Map();
    const natural = (a, b) => String(a.id).localeCompare(String(b.id), "es", { numeric: true });
    for (const t of [...map.targets].sort(natural)) {
      const [key, text] = mapSymbol(t);
      if (!groups.has(key)) groups.set(key, { text, t, ids: [] });
      groups.get(key).ids.push(String(t.id));
    }
    const pic = (inner) => `<svg viewBox="0 0 26 22" width="31" height="26" aria-hidden="true">${inner}</svg>`;
    const shape = (t) => {
      const color = t.stop ? THEME.stop : t.no_shoot ? THEME.secondary : THEME.series;
      const line = `fill="${THEME.bg}" stroke="${color}" stroke-width="${t.stop ? 2.2 : 1.6}"`;
      const slash = t.no_shoot ? `<path d="M8 16L18 6" stroke="${THEME.secondary}" stroke-width="1.2"/>` : "";
      if (t.shape === "round" || t.shape === "popper") return pic(`<circle cx="13" cy="11" r="6.5" ${line}/>${slash}`);
      return pic((t.shape === "metric" ? `<rect x="7.5" y="3" width="11" height="16" ${line}/>` : `<rect x="7" y="5.5" width="12" height="11" ${line}/>`) + slash);
    };
    const row = (svg, name, text) => `<li>${svg}<span>${name ? `<b>${esc(name)}</b> ` : ""}${esc(text)}</span></li>`;
    const boxes = map.boxes && map.boxes.length ? map.boxes : [{ label: "Tirador" }];
    const rows = [
      row(
        pic(`<path d="M13 9V2m-3 3l3-3 3 3" fill="none" stroke="${THEME.secondary}"/><rect x="7" y="11" width="12" height="8" fill="${THEME.fill}" stroke="${THEME.text}"/><circle cx="13" cy="15" r="1.8" fill="${THEME.text}"/>`),
        boxes.map((b) => b.label).join(", "),
        "Tu sitio, visto desde arriba. La flecha marca hacia dónde disparas.",
      ),
    ];
    for (const g of groups.values()) rows.push(row(shape(g.t), mapIds(g.ids), g.text));
    if ((map.barriers || []).length)
      rows.push(row(pic(`<path d="M3 11H23" stroke="${THEME.secondary}" stroke-width="3"${map.approximate ? ' stroke-dasharray="4 2"' : ""}/>`), "", "Valla, pared, mesa o barril: tapa lo que tiene detrás."));
    rows.push(
      row(
        pic(`<path d="M1 11H25" stroke="${THEME.borderStrong}" stroke-dasharray="2 3"/>`),
        mapYdLabel(Math.min(...map.targets.map((t) => t.y_yd)), map.approximate),
        "Distancia hacia el fondo desde tu línea, en yardas (1 yd = 0,9 m)." +
          (map.approximate ? " El signo ~ quiere decir estimada." : "") +
          " Lo que está muy a un lado queda más lejos de lo que marca.",
      ),
    );
    return `<details class="map-key"${keyOpen ? " open" : ""}><summary>Cómo leer el plano</summary><ul>${rows.join("")}</ul></details>`;
  }
  let keyOpen = true;
  try {
    keyOpen = localStorage.getItem("acexr-leyenda") !== "cerrada";
  } catch {}

  // Consejos de instructor, escritos para cada stage en data/stage-tips.json.
  function coach(name) {
    const tip = db.tips[name];
    if (!tip) return "";
    return `<details class="coach"><summary>Cómo mejorar</summary>
 <h3>Tus intentos <small>${esc(tip.periodo)}</small></h3><p>${esc(tip.datos)}</p>
 <h3>Plan</h3><p>${esc(tip.plan)}</p>
 <h3>Técnica</h3><ul>${tip.tecnica.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
 <h3>Para practicar</h3><p>${esc(tip.practica)}</p></details>`;
  }

  const charts = new Map();
  function plot(values, id, dates = null, avg = null) {
    charts.set(id, { values, dates, avg });
    return `<div class="plot" id="${id}" tabindex="0" role="slider" aria-label="Ace Score · ${dates ? "fecha" : "intento"}" aria-valuemin="1" aria-valuemax="${values.length}" aria-valuenow="${values.length}" aria-valuetext="${dates ? dates.at(-1) : "Intento " + values.length} · ${fmt(values.at(-1))}"></div>`;
  }
  function drawChart(el) {
    const c = charts.get(el.id);
    if (!c || !el.offsetWidth) return;
    if (c.node === el && c.w === el.clientWidth && c.h === el.clientHeight) return;
    Object.assign(c, { node: el, w: el.clientWidth, h: el.clientHeight });
    const { values: v, dates, avg } = c,
      w = el.clientWidth,
      h = el.clientHeight,
      hi = Math.max(...v, 1),
      step = Math.ceil(hi / 4 / 10) * 10,
      top = step * 4;
    const left = 30,
      right = w - (dates ? 28 : 14),
      base = h - 27,
      head = 13,
      n = v.length;
    const daynums = dates && dates.map((x) => Date.parse(x)),
      x = (i) =>
        n === 1
          ? (left + right) / 2
          : left +
            (right - left) *
              (dates ? (daynums[i] - daynums[0]) / (daynums[n - 1] - daynums[0]) : i / (n - 1)),
      y = (a) => base - ((base - head) * a) / top;
    const xy = v.map((a, i) => [x(i), y(a)]),
      pts = xy.map((p) => p.join(" ")).join(" L");
    c.xy = xy;
    c.base = base;
    c.left = left;
    c.right = right;
    const grid = Array.from(
      { length: 5 },
      (_, i) =>
        `<path d="M${left} ${y(step * i)}H${right}" stroke="#343a3d" ${i ? 'stroke-dasharray="3 4"' : ""}/><text x="${left - 8}" y="${y(step * i) + 4}" text-anchor="end">${step * i}</text>`,
    ).join("");
    // Mantén legibles las fechas incluso con sesiones consecutivas y semanas sin actividad.
    const gap = dates ? 55 : 34,
      marks = [0];
    for (let i = 1; i < n - 1; i++) {
      if (x(i) - x(marks.at(-1)) >= gap && x(n - 1) - x(i) >= gap) marks.push(i);
    }
    if (n > 1) marks.push(n - 1);
    const ticks = marks
      .map(
        (i) =>
          `<text x="${x(i)}" y="${h - 4}" text-anchor="middle">${dates ? dateText(days.findIndex((d) => d.date === dates[i])) : i + 1}</text>`,
      )
      .join("");
    const grad = el.id + "grad",
      peak = v.indexOf(hi);
    el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient x1="0" y1="0" x2="0" y2="1" id="${grad}"><stop offset="0" stop-color="var(--accent)" stop-opacity=".27"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
 ${grid}${ticks}<path fill="url(#${grad})" d="M${pts} L${x(n - 1)} ${base}H${x(0)}Z"/>
 ${avg != null ? `<path fill="none" stroke="#b2babc" stroke-width="1.1" stroke-dasharray="5 5" d="M${left} ${y(avg)}H${right}"/>` : ""}
 <path d="M${pts}" fill="none" stroke="var(--accent)" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round"/>
 ${xy.map(([xx, yy], i) => (i === peak || n < 10 || i === n - 1 ? `<g>${i === peak ? `<circle cx="${xx}" cy="${yy}" r="8" fill="var(--accent)" opacity=".2"/>` : ""}<circle cx="${xx}" cy="${yy}" r="${i === peak ? 4.2 : 3.3}" fill="var(--accent)" stroke="var(--bg)" stroke-width="1.25"/></g>` : "")).join("")}
 <g class="cursor" opacity="0"><path stroke="var(--fg)" stroke-dasharray="3 3" opacity=".7" d="M0 ${head}V${base}"/><circle r="4" fill="var(--fg)" stroke="var(--bg)"/></g></svg><output hidden></output>`;
  }
  function probe(el, index) {
    const c = charts.get(el.id);
    if (!c?.xy) return;
    const i = Math.max(0, Math.min(c.xy.length - 1, index)),
      [x, y] = c.xy[i],
      g = el.querySelector(".cursor"),
      tip = el.querySelector("output");
    g.setAttribute("transform", "translate(" + x + " 0)");
    g.setAttribute("opacity", 1);
    g.querySelector("circle").setAttribute("cy", y);
    tip.hidden = false;
    tip.textContent =
      (c.dates ? dateText(days.findIndex((d) => d.date === c.dates[i])) : "Intento " + (i + 1)) +
      " · " +
      fmt(c.values[i]);
    el.setAttribute("aria-valuenow", i + 1);
    el.setAttribute("aria-valuetext", tip.textContent);
    tip.style.left = Math.min(el.clientWidth - tip.offsetWidth, Math.max(0, x - tip.offsetWidth / 2)) + "px";
    tip.style.top = (y < 38 ? y + 11 : y - 36) + "px";
  }
  const ro = new ResizeObserver((entries) => entries.forEach((e) => drawChart(e.target)));
  function watch() {
    ro.disconnect();
    $$(".plot").forEach((el) => {
      ro.observe(el);
      drawChart(el);
      const move = (e) => {
        const c = charts.get(el.id);
        if (!c.xy) return;
        const x = e.clientX - el.getBoundingClientRect().left;
        probe(
          el,
          c.xy.reduce((a, p, i) => (Math.abs(p[0] - x) < Math.abs(c.xy[a][0] - x) ? i : a), 0),
        );
      };
      function clear() {
        const g = el.querySelector(".cursor");
        if (g) {
          g.setAttribute("opacity", 0);
          el.querySelector("output").hidden = true;
        }
      }
      el.onpointermove = move;
      el.onpointerdown = move;
      el.onpointerleave = (e) => {
        if (e.pointerType !== "touch") clear();
      };
      el.onblur = clear;
      el.onkeydown = (e) => {
        const n = +el.getAttribute("aria-valuenow");
        const next = {
          ArrowLeft: n - 2,
          ArrowRight: n,
          Home: 0,
          ArrowDown: n - 2,
          ArrowUp: n,
          End: Number(el.getAttribute("aria-valuemax")) - 1,
        }[e.key];
        if (next != null) {
          e.preventDefault();
          probe(el, next);
        }
      };
    });
  }
  function PBTag(b) {
    return b.pb ? `<span class="new-pb" title="Récord personal de esa fecha">PB</span>` : "";
  }
  function kind(b) {
    return b.match_total ? "Total de match" : b.type === "precision" ? "Precisión" : "Velocidad";
  }
  function row(b, i) {
    return `<button type="button" class="result rowgrid" data-open="${b.id}"><span class="pos">${pad(i + 1)}</span>
 <span class="rowname">${picture(b)}<span><strong>${esc(b.challenge)} ${PBTag(b)}</strong><small>${kind(b)}<span class="xs"> · ${b.attempts} ${b.attempts === 1 ? "intento" : "intentos"}</span></small></span></span>
 <span class="num att">${b.attempts}</span><span class="num hf">${fmt(b.hit_factor)}</span><span class="num tm">${fmt(b.time_s)} s</span>
 <span class="meter">${b.pct_of_pb != null ? `<span class="track"><span style="width:${b.pct_of_pb}%"></span></span>${fmt(b.pct_of_pb, 1)} %` : "—"}</span>
 <span class="rs">${fmt(b.ace_score)}${badge(b.ace_score)}</span><span class="chev">${icon("next", 16)}</span></button>`;
  }
  const filters = [
    ["all", "Todos"],
    ["pb", "Récords"],
    ["speed", "Velocidad"],
    ["precision", "Precisión"],
    ["below", "Bajo Gold"],
  ];
  function listHeading() {
    const counts = [stages().length, days[s.day].items.length - stages().length];
    return `<div class="results-head"><div class="list-tabs">${["Stages", "Matches"].map((txt, i) => `<button data-kind="${i}" aria-pressed="${s.kind === !!i}" ${counts[i] ? "" : "disabled"}>${txt}<small>${counts[i]}</small></button>`).join("")}</div>
 <div class="filterrow">${dateHelp()}${picker("filter", "Filtrar resultados", s.kind ? filters.slice(0, 2) : filters, s.filter, "filter", "sort")}${picker(
   "order",
   "Ordenar resultados",
   [
     ["score", "Ace Score"],
     ["pct", "% del récord"],
     ["attempts", "Intentos"],
     ["name", "Nombre"],
   ],
   s.order,
   "sort-order",
   "list",
 )}</div></div>
 <section class="board" aria-label="Resultados"><div class="rowgrid heading mono"><span>#</span><span>${s.kind ? "Match" : "Stage"}</span><span class="att">Intentos</span><span class="hf">Hit factor</span><span class="tm">Tiempo</span><span class="meter">% del récord</span><span class="rs">Ace Score ${s.order === "score" ? icon("down", 13) : ""}</span><span></span></div><div id="rowset">${rowset()}</div></section>
 <p class="legend">PB indica un récord conseguido en esa fecha. El porcentaje se calcula sobre el récord personal actual. El resumen de sesión incluye solo stages.</p>`;
  }
  function rowset() {
    const tests = {
      all: (b) => true,
      pb: (b) => b.pb,
      precision: (b) => b.type === "precision",
      speed: (b) => b.type === "speed",
      below: (b) => b.gold_threshold != null && b.hit_factor < b.gold_threshold,
    };
    const order = {
      score: (a, b) => b.ace_score - a.ace_score,
      pct: (a, b) => b.pct_of_pb - a.pct_of_pb,
      attempts: (a, b) => b.attempts - a.attempts,
      name: (a, b) => a.challenge.localeCompare(b.challenge, "es"),
    };
    const group = days[s.day].items
      .filter((b) => b.match_total === s.kind && tests[s.filter](b))
      .sort(order[s.order]);
    return (
      group.map(row).join("") ||
      '<p class="nothing">No hay resultados con este filtro. <button data-reset>Ver todos</button></p>'
    );
  }
  function sessionFacts() {
    const a = stages(),
      best = a.map((b) => b.ace_score).filter((x) => x > 0);
    const mean = (v) => (v.length ? fmt(v.reduce((sum, x) => sum + x, 0) / v.length) : "—");
    const scores = a.flatMap((b) => b.scores);
    const matches = days[s.day].items.filter((b) => b.match_total);
    return `<div class="more-stats">${a.length ? `<span>Media de máximos positivos por stage <b>${mean(best)}</b></span><span>Media por intento <b>${mean(scores)}</b></span>` : ""}
 ${matches.length ? `<span>Totales de match <b>${matches.reduce((n, b) => n + b.attempts, 0)}</b></span><span>Récords de match <b>${matches.filter((b) => b.pb).length}</b></span>` : ""}</div>
 <details><summary>Escala de Ace Score</summary><div class="tiers">${[1, 40, 70, 100, 125, 150, 175].map((n) => `<span>${badge(n)} ${n}+</span>`).join("")}</div><p>Los rangos se asignan al mejor Ace Score. El indicador Gold o más compara el hit factor con el umbral de cada stage.</p></details>`;
  }
  function base() {
    if (!days[s.day].items.length)
      return `<h1 class="sr">Sesión</h1><p class="nothing">Sin resultados para el ${dateText(s.day, true)}.</p>`;
    return `<h1 class="sr">Sesión del ${dateText(s.day, true)}</h1>${stages().length ? summary() + `<div id="feature">${feature()}</div>` : ""}<section id="list">${listHeading()}</section>${sessionFacts()}`;
  }

  function trendRows() {
    return all.filter((r) => r.challenge === s.history).reverse();
  }
  function historyBody() {
    const a = trendRows(),
      b = a.at(-1);
    const summary = db.history.find((st) => st.challenge === b.challenge);
    return `<div class="historygrid"><article class="hist-picture">${picture(b, "hist-cover")}<div><span class="eyebrow">${cut}Récord personal</span><strong>${fmt(b.hist_best_ace)}</strong>${badge(b.hist_best_ace)}</div></article><section class="plotpanel"><div class="panel-heading"><h2>Mejor Ace por día</h2></div>
 <p class="legend">${a.length === 1 ? "Una sesión registrada en este periodo." : a.length + " sesiones en el periodo."} Selecciona un punto para ver el resultado.</p>${plot(
   a.map((r) => r.ace_score),
   "historyPlot",
   a.map((r) => days[r.day].date),
 )}
 <div class="plot-stats"><div><span class="mono">Media histórica</span><b>${fmt(b.hist_avg_ace)}</b></div><div><span class="mono">Intentos totales</span><b>${b.hist_attempts}</b></div><div><span class="mono">Último Ace</span><b>${fmt(b.ace_score)}</b></div></div></section></div>
 ${summary ? `<div class="more-stats"><span>Mejor en 30 días <b>${fmt(summary.best_ace_30d)}</b></span><span>Mediana de máximos en 30 días <b>${fmt(summary.median_ace_30d)}</b></span><span>Días jugados en 30 días <b>${esc(summary.days_played_30d)}</b></span></div>` : ""}
 <h2 class="subhead">Sesiones</h2><div class="board">${[...a]
   .reverse()
   .map(
     (r) =>
       `<button data-open="${r.id}" class="historyrow"><span>${dateText(r.day, true)}</span><span>${r.attempts} int.</span><span class="havg">Media &nbsp; ${fmt(r.avg_ace_score)}</span><strong>${fmt(r.ace_score)}</strong>${icon("next")}</button>`,
   )
   .join("")}</div>`;
  }
  function historyView() {
    if (!all.length) return '<p class="nothing">Aún no hay resultados para comparar.</p>';
    return `<div class="page-head"><div><p class="eyebrow">${cut}${dateText(days.length - 1, days[0].date.slice(0, 4) !== days.at(-1).date.slice(0, 4))} – ${dateText(0, true)}</p><h1>Histórico</h1></div>${picker(
      "history",
      "Elige un stage o match",
      firsts.map((b) => [b.challenge, (b.match_total ? "Match · " : "") + b.challenge]),
      s.history,
      "choose",
      "target",
    )}</div><div id="histbody">${historyBody()}</div>`;
  }
  function catalogItems() {
    const q = s.query.toLowerCase().trim();
    const items = firsts.filter((r) => !r.match_total && r.challenge.toLowerCase().includes(q));
    return (
      items
        .map(
          (b) =>
            `<button class="tile" data-open="${b.id}"><div class="tile-img">${picture(b, "tile-photo")}${db.maps[b.challenge] ? `<span>${icon("catalog", 15)} Plano</span>` : ""}</div><div class="tile-info"><strong>${esc(b.challenge)}</strong>${icon("expand")}<small>${kind(b)} · Récord ${fmt(b.hist_best_ace)}</small></div></button>`,
        )
        .join("") || '<p class="nothing">No se encontró ningún stage.</p>'
    );
  }
  function catalogView() {
    return `<div class="page-head"><div><p class="eyebrow">${cut}${firsts.filter((b) => !b.match_total).length} stages · ${Object.keys(db.maps).length} planos</p><h1>Catálogo</h1></div><label class="search">${icon("search", 18)}<input id="find" value="${esc(s.query)}" type="search" placeholder="Buscar stage" aria-label="Buscar stage"></label></div><div class="tiles" id="tiles">${catalogItems()}</div>`;
  }
  let detailState;
  const dialog = $("#detail");
  function modalContent(b) {
    if (s.panel === "map") {
      const map = db.maps[b.challenge];
      return stageMiniMap(map, b.challenge) + mapKey(map) + coach(b.challenge);
    }
    if (s.panel === "photo")
      return `<img class="photo-full" src="${esc(db.photos[b.challenge])}" alt="Captura del stage ${esc(b.challenge)}">`;
    const nums = [
      ["Hit factor", fmt(b.hit_factor)],
      ["Tiempo", fmt(b.time_s) + " s"],
      ["Puntos", b.points],
      ["Media del día", fmt(b.avg_ace_score)],
      ["Récord personal", fmt(b.hist_best_ace)],
      ["Media histórica", fmt(b.hist_avg_ace)],
    ];
    if (b.sample_ace_score === b.ace_score && b.sample_accuracy_pct != null)
      nums.push(
        ["Accuracy", fmt(b.sample_accuracy_pct, 0) + " %"],
        ["Precision", fmt(b.sample_precision_pct, 1) + " %"],
        ["Speed", fmt(b.sample_speed)],
      );
    return `<div class="modal-score"><div><span class="mono">Mejor Ace</span><strong>${fmt(b.ace_score)}</strong>${badge(b.ace_score)}</div><div><span class="mono">Del récord</span><b>${b.pct_of_pb != null ? fmt(b.pct_of_pb, 1) + " %" : "—"}</b></div></div>
 <dl class="details">${nums.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
 <div class="plot-key"><span class="key-line">${b.attempts} ${b.attempts === 1 ? "intento" : "intentos"}</span><span class="key-dot">Media · ${fmt(b.avg_ace_score)}</span></div>${plot(b.scores, "modalPlot", null, b.avg_ace_score)}
 ${b.gold_threshold ? `<p class="detail-note">Gold · HF ${fmt(b.gold_threshold)} &nbsp; / &nbsp; ${b.hit_factor >= b.gold_threshold ? "+" : ""}${fmt(b.hit_factor - b.gold_threshold)} HF</p>` : ""}
 ${b.creator || b.mandatory_reloads || b.uprange_start ? `<p class="detail-note">${[b.creator && "Creador · " + esc(b.creator), b.mandatory_reloads > 0 && "Recargas obligatorias · " + esc(b.mandatory_reloads), b.uprange_start && "Inicio uprange"].filter(Boolean).join(" / ")}</p>` : ""}
 ${coach(b.challenge)}
 ${b.coach_note ? `<details><summary>Nota de Calibre${b.sample_ace_score != null && b.sample_ace_score !== b.ace_score ? " · muestra de " + fmt(b.sample_ace_score) : ""}</summary><p>${esc(b.coach_note)}</p></details>` : ""}
 ${b.description ? `<details><summary>Descripción de AceXR</summary><p>${esc(b.description)}</p></details>` : ""}`;
  }
  function openDetail(id, mode = "info") {
    const b = byId(id);
    detailState = b;
    s.panel = mode;
    const tabs = [["info", "Resultados", "pulse"]];
    if (db.photos[b.challenge]) tabs.push(["photo", "Foto", "image"]);
    if (db.maps[b.challenge]) tabs.push(["map", "Plano", "catalog"]);
    dialog.innerHTML = `<div class="dialog-in"><div class="modalhead"><div><div class="eyebrow">${cut}${dateText(b.day, true)} · ${kind(b)}</div><h2 id="modal-title">${esc(b.challenge)}</h2></div><button class="square" aria-label="Cerrar detalle" data-close autofocus>${icon("close")}</button></div>
 ${tabs.length > 1 ? `<div class="detail-tabs">${tabs.map(([k, t, ic]) => `<button data-modal="${k}" aria-pressed="${k === mode}">${icon(ic, 16)}${t}</button>`).join("")}</div>` : ""}<div id="modalcontent">${modalContent(b)}</div>
 <button class="history-link" data-history="${b.id}">${icon("history", 17)} Ver histórico ${icon("next", 16)}</button></div>`;
    dialog.showModal();
    dialog.scrollTop = 0;
    watch();
  }
  function changeTheme(amber) {
    document.body.classList.toggle("amber", amber);
    const t = $("#theme");
    t.innerHTML = icon("theme", 22);
    t.title = "Cambiar a " + (amber ? "lima" : "ámbar");
    t.setAttribute("aria-label", t.title);
    t.setAttribute("aria-pressed", String(amber));
    try {
      localStorage.setItem("acexr-theme", amber ? "amber" : "lime");
    } catch {}
  }
  function renderPage() {
    setNav();
    $("#main").innerHTML = { session: base, history: historyView, catalog: catalogView }[s.page]();
    watch();
  }
  function announce(msg) {
    $("#live").textContent = msg;
  }
  function page(name) {
    s.page = name;
    renderPage();
    window.scrollTo(0, 0);
    $("#main").focus({ preventScroll: true });
    announce(labels[s.page]);
  }
  function shift(d) {
    const n = stages().length;
    s.slide = (s.slide + d + n) % n;
    $("#feature").innerHTML = feature();
    watch();
    $('#feature [data-shift="' + d + '"]')?.focus({ preventScroll: true });
    announce(active().challenge + " · " + fmt(active().ace_score));
  }
  // «toggle» no sube por el árbol: se escucha al bajar. Recuerda si cerraste la leyenda.
  dialog.addEventListener(
    "toggle",
    (e) => {
      if (!e.target.classList.contains("map-key")) return;
      keyOpen = e.target.open;
      try {
        localStorage.setItem("acexr-leyenda", keyOpen ? "abierta" : "cerrada");
      } catch {}
    },
    true,
  );
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    if (!btn) {
      if (e.target === dialog) {
        const r = dialog.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
          dialog.close();
      }
      return;
    }
    const a = btn.dataset;
    if (btn.id === "theme") {
      changeTheme(!document.body.classList.contains("amber"));
      announce(document.body.classList.contains("amber") ? "Ámbar" : "Lima");
    }
    if (a.page) page(a.page);
    if (a.shift) shift(+a.shift);
    if (a.switch) {
      s.mobileChart = !s.mobileChart;
      btn.setAttribute("aria-expanded", String(s.mobileChart));
      btn.parentElement.classList.toggle("is-open", s.mobileChart);
      if (s.mobileChart) drawChart(document.getElementById("mainPlot"));
    }
    if (a.kind != null) {
      s.kind = !!+a.kind;
      s.filter = "all";
      $("#list").innerHTML = listHeading();
      $('[data-kind="' + a.kind + '"]').focus({ preventScroll: true });
    }
    if (a.reset != null) {
      s.filter = "all";
      $("#list").innerHTML = listHeading();
      $("#filter").focus({ preventScroll: true });
    }
    if (a.open) openDetail(a.open, a.mode);
    if (a.close != null) dialog.close();
    if (a.modal) {
      s.panel = a.modal;
      $$("[data-modal]").forEach((el) => el.setAttribute("aria-pressed", String(el === btn)));
      $("#modalcontent").innerHTML = modalContent(detailState);
      watch();
    }
    if (a.history) {
      dialog.close();
      s.history = byId(a.history).challenge;
      page("history");
    }
  });
  document.addEventListener("change", (e) => {
    const el = e.target;
    if (el.id === "date") {
      Object.assign(s, {
        day: +el.value,
        page: "session",
        slide: 0,
        mobileChart: false,
        filter: "all",
        kind: false,
      });
      selectGroup();
      renderPage();
      window.scrollTo(0, 0);
      $("#date").focus({ preventScroll: true });
      announce("Sesión del " + dateText(s.day, true));
    }
    if (["filter", "order", "history"].includes(el.id)) {
      s[el.id] = el.value;
      el.closest(".picker").querySelector("span").textContent = el.selectedOptions[0].textContent;
      if (el.id === "history") {
        $("#histbody").innerHTML = historyBody();
        watch();
      } else {
        $("#rowset").innerHTML = rowset();
        announce($$(".result").length + " resultados");
      }
    }
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "find") {
      s.query = e.target.value;
      $("#tiles").innerHTML = catalogItems();
    }
  });
  dialog.onclose = () => {
    if (!dialog.open) {
      dialog.innerHTML = "";
      watch();
    }
  };
  let startX = 0,
    startY = 0;
  document.addEventListener(
    "touchstart",
    (e) => {
      if (e.target.closest(".feature")) {
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
      } else startX = 0;
    },
    { passive: true },
  );
  document.addEventListener(
    "touchend",
    (e) => {
      if (!startX) return;
      const t = e.changedTouches[0],
        dx = t.clientX - startX;
      startX = 0;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(t.clientY - startY) * 1.6 && stages().length > 1)
        shift(dx < 0 ? 1 : -1);
    },
    { passive: true },
  );
  let theme = false;
  try {
    theme = localStorage.getItem("acexr-theme") === "amber";
  } catch {}
  changeTheme(theme);
  renderPage();
}
loadDaily()
  .then(normalize)
  .then(start)
  .catch((err) => {
    console.error(err);
    showFailure();
  });
