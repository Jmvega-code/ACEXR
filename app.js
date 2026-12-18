/* Obsidian Arc · AceXR Daily Tracker. Static renderer for GitHub Pages. */
(function () {
  "use strict";

  var THEME = {
    font: "ui-sans-serif, -apple-system, BlinkMacSystemFont, sans-serif",
    bg: "#0c0e13",
    text: "#f4f0e6",
    secondary: "#c4bdb0",
    border: "rgba(226, 197, 109, 0.28)",
    borderStrong: "rgba(226, 197, 109, 0.62)",
    borderFaint: "rgba(226, 197, 109, 0.16)",
    fill: "#1c1f28",
    series: "#e2c56d",
    stop: "#8fd6d2",
  };

  var SESSION_LABEL = {
    heavy_squat: "Squat pesado",
    light_bench_run: "Banca ligera + run",
    heavy_pull: "Pull pesado",
    run: "Run",
    heavy_bench: "Banca pesada",
    light_legs_run: "Pierna ligera + run",
    rest: "Descanso",
    skipped: "Saltado",
  };

  var DOW_ES = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  var MON_ES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

  var state = {
    data: null,
    meta: null,
    viewDate: "",
    trend: "",
  };

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function fmtN(n, dec) {
    if (n === null || n === undefined || !Number.isFinite(Number(n))) return "—";
    return Number(n).toFixed(dec).replace(".", ",");
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function isoDow(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return -1;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay();
  }

  function fmtDay(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return iso;
    return (DOW_ES[isoDow(iso)] || "") + " " + Number(m[3]) + " " + (MON_ES[Number(m[2]) - 1] || "");
  }

  function fmtShortDay(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    return m ? Number(m[3]) + " " + (MON_ES[Number(m[2]) - 1] || "") : iso;
  }

  function kindLabel(item) {
    return item.match_total ? "Total de match" : typeLabel(item.type);
  }

  function typeLabel(t) {
    return t === "precision" ? "Precisión" : "Velocidad";
  }

  function lookup(map, name) {
    if (!map || !name) return null;
    if (Object.prototype.hasOwnProperty.call(map, name)) return map[name];
    var trimmed = String(name).trim();
    if (Object.prototype.hasOwnProperty.call(map, trimmed)) return map[trimmed];
    var keys = Object.keys(map);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].trim() === trimmed) return map[keys[i]];
    }
    return null;
  }

  function aceScoreTier(score) {
    if (score === null || score === undefined || !Number.isFinite(Number(score)) || Number(score) <= 0) return null;
    var s = Number(score);
    if (s >= 175) return { name: "Ace", officialHex: "#FF0D44", textDark: "#FF3361" };
    if (s >= 150) return { name: "Diamond", officialHex: "#2BFAFA", textDark: "#2BFAFA" };
    if (s >= 125) return { name: "Platinum", officialHex: "#9C51B6", textDark: "#C97CE6" };
    if (s >= 100) return { name: "Gold", officialHex: "#FFCC00", textDark: "#FFCC00" };
    if (s >= 70) return { name: "Silver", officialHex: "#808080", textDark: "#B8C0CC" };
    if (s >= 40) return { name: "Bronze", officialHex: "#BE7F42", textDark: "#D99655" };
    return { name: "Steel", officialHex: "#0B1B42", textDark: "#7FA2F5" };
  }

  function precisionDay(iso, st) {
    var reasons = [];
    if (st && st.pain !== null && st.pain !== undefined && Number(st.pain) > 3) reasons.push("dolor " + fmtN(st.pain, 0) + "/10");
    if (st && st.rpe !== null && st.rpe !== undefined && Number(st.rpe) >= 9) reasons.push("RPE " + fmtN(st.rpe, 1));
    if (reasons.length) return { restricted: true, reasons: reasons, planned: false };
    var dow = isoDow(iso);
    if (dow !== 3 && dow !== 5) return { restricted: false, reasons: [], planned: false };
    var sess = st && st.session ? st.session : null;
    if (!sess) {
      return {
        restricted: true,
        reasons: [dow === 3 ? "miércoles de pull pesado, según el plan" : "viernes de banca pesada, según el plan"],
        planned: true,
      };
    }
    if (sess === "heavy_pull") return { restricted: true, reasons: ["miércoles de pull pesado"], planned: false };
    if (sess === "heavy_bench") return { restricted: true, reasons: ["viernes de banca pesada"], planned: false };
    return { restricted: false, reasons: [], planned: false };
  }

  function imageSrc(challenge) {
    var stages = (state.meta && state.meta.stages) || {};
    var meta = lookup(stages, challenge);
    if (!meta || !meta.local_file) return "";
    var base = String(meta.local_file).split("/").pop();
    if (!base) return "";
    return "./images/" + encodeURIComponent(base);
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
    var baseY = 146;
    var scale = Math.min((right - left) / Math.max(1, xMax - xMin), (baseY - top) / Math.max(1, yMax));
    var cxData = (xMin + xMax) / 2;
    var cxPx = (left + right) / 2;
    function px(x) { return cxPx + (x - cxData) * scale; }
    function py(y) { return baseY - y * scale; }
    var xL = px(xMin);
    var xR = px(xMax);

    var levels = [];
    targets.forEach(function (t) {
      if (!levels.some(function (v) { return Math.abs(v - t.y_yd) < 0.01; })) levels.push(t.y_yd);
    });
    levels.sort(function (a, b) { return b - a; });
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
    var labelOrder = targets.map(function (_, i) { return i; }).sort(function (a, b) {
      return targets[b].y_yd - targets[a].y_yd || targets[a].x_yd - targets[b].x_yd;
    });
    var labelPos = targets.map(function () { return { x: 0, y: 0 }; });
    labelOrder.forEach(function (i) {
      var t = targets[i];
      var tx = px(t.x_yd);
      var ty = py(t.y_yd);
      var lw = mapYdLabel(t.y_yd, isApprox).length * 5.6;
      var sameRow = targets.filter(function (o, k) { return k !== i && Math.abs(o.y_yd - t.y_yd) < 0.01; }).length;
      var cands = sameRow >= 2
        ? [[0, -11], [0, 19], [-26, 4], [26, 4], [-22, -11], [22, -11], [-22, 19], [22, 19], [0, 30], [0, -22], [-40, 4], [40, 4]]
        : [[0, 19], [0, -11], [22, 19], [-22, 19], [22, -11], [-22, -11], [26, 4], [-26, 4], [0, 30], [0, -22], [34, 19], [-34, 19]];
      var chosen = null;
      for (var c = 0; c < cands.length; c++) {
        var dx = cands[c][0];
        var dy = cands[c][1];
        var lx = tx + dx;
        var ly = ty + dy;
        var box = { x1: lx - lw / 2 - 1, y1: ly - 9, x2: lx + lw / 2 + 1, y2: ly + 2 };
        if (box.x1 < 4 || box.x2 > W - 4 || box.y1 < 18 || box.y2 > baseY - 1) continue;
        if (targetBoxes.some(function (o) { return overlaps(box, o); })) continue;
        if (placedBoxes.some(function (o) { return overlaps(box, o); })) continue;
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

    var dMin = map.dist_min_yd != null ? map.dist_min_yd : Math.min.apply(null, targets.map(function (t) { return t.y_yd; }));
    var dMax = map.dist_max_yd != null ? map.dist_max_yd : Math.max.apply(null, targets.map(function (t) { return t.y_yd; }));
    var rangeText = Math.abs(dMax - dMin) < 0.01
      ? mapYdLabel(dMin, isApprox)
      : mapYdLabel(dMin, isApprox).replace(" yd", "") + "–" + mapYdLabel(dMax, false);
    var arrowId = "smm-arrow-" + String(challenge).replace(/[^A-Za-z0-9]+/g, "-");
    var hasStop = targets.some(function (t) { return Boolean(t.stop); });
    var boxPx = Math.max(9, (map.box_size_yd || 1) * scale);
    var boxDepthPx = Math.min(12, Math.max(7, boxPx * 0.6));
    var midBoxX = boxes.reduce(function (s, b) { return s + px(b.x_yd); }, 0) / boxes.length;
    var dashGuides = "2 3";
    var parts = [];
    parts.push('<figure class="map ' + (isApprox ? "map-approx" : "map-official") + '">');
    parts.push(
      '<svg class="map-svg" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' +
      esc("Mini mapa cenital de " + challenge + ": " + targets.length + " blancos, distancias " + rangeText + " (" + map.source_label + ")") +
      '">'
    );
    parts.push("<defs><marker id=\"" + esc(arrowId) + "\" viewBox=\"0 0 10 10\" refX=\"8\" refY=\"5\" markerWidth=\"6\" markerHeight=\"6\" orient=\"auto-start-reverse\">");
    parts.push('<path d="M 1 1 L 8 5 L 1 9" fill="none" stroke="' + THEME.secondary + '" stroke-width="1.4"/></marker></defs>');
    parts.push('<g stroke="' + THEME.borderStrong + '" stroke-width="1" fill="none">');
    parts.push('<path d="M 6 16 L 6 6 L 16 6"/><path d="M 304 6 L 314 6 L 314 16"/>');
    parts.push('<path d="M 6 169 L 6 179 L 16 179"/><path d="M 304 179 L 314 179 L 314 169"/></g>');
    parts.push('<text x="20" y="15" fill="' + THEME.secondary + '" font-family="' + THEME.font + '" font-size="9" letter-spacing="0.08em">');
    parts.push(isApprox ? "VISTA CENITAL · APROXIMADA" : "VISTA CENITAL · A ESCALA");
    parts.push("</text>");
    levels.forEach(function (v, i) {
      parts.push('<line x1="' + n2(xL) + '" y1="' + n2(py(v)) + '" x2="' + n2(xR) + '" y2="' + n2(py(v)) + '" stroke="' + THEME.border + '" stroke-width="0.8" stroke-dasharray="' + dashGuides + '"/>');
      parts.push('<text x="' + n2(left - 5) + '" y="' + n2(levelLabelY[i]) + '" text-anchor="end" fill="' + THEME.secondary + '" font-family="' + THEME.font + '" font-size="9.5">' + esc(mapYdLabel(v, isApprox)) + "</text>");
    });
    parts.push('<line x1="' + n2(xL) + '" y1="' + baseY + '" x2="' + n2(xR) + '" y2="' + baseY + '" stroke="' + THEME.borderStrong + '" stroke-width="1"' + (isApprox ? ' stroke-dasharray="4 3"' : "") + "/>");
    parts.push('<line x1="' + n2(px(0)) + '" y1="' + n2(py(yMax) - 6) + '" x2="' + n2(px(0)) + '" y2="' + baseY + '" stroke="' + THEME.borderFaint + '" stroke-width="0.8"' + (isApprox ? ' stroke-dasharray="2 3"' : "") + "/>");
    (map.barriers || []).forEach(function (b) {
      parts.push('<line x1="' + n2(px(b.x1_yd)) + '" y1="' + n2(py(b.y1_yd)) + '" x2="' + n2(px(b.x2_yd)) + '" y2="' + n2(py(b.y2_yd)) + '" stroke="' + THEME.secondary + '" stroke-width="3"' + (isApprox ? ' stroke-dasharray="4 2"' : "") + "/>");
    });
    parts.push('<line x1="' + n2(midBoxX) + '" y1="' + n2(baseY - boxDepthPx - 2) + '" x2="' + n2(midBoxX) + '" y2="' + n2(baseY - boxDepthPx - 16) + '" stroke="' + THEME.secondary + '" stroke-width="1" marker-end="url(#' + esc(arrowId) + ')"/>');
    boxes.forEach(function (b) {
      var bx = px(b.x_yd);
      var anchor = boxes.length > 1 ? (b.x_yd < 0 ? "end" : "start") : "middle";
      var tx = boxes.length > 1 ? (b.x_yd < 0 ? bx - boxPx / 2 - 3 : bx + boxPx / 2 + 3) : bx;
      parts.push('<rect x="' + n2(bx - boxPx / 2) + '" y="' + baseY + '" width="' + n2(boxPx) + '" height="' + n2(boxDepthPx) + '" fill="' + THEME.fill + '" stroke="' + THEME.text + '" stroke-width="1"/>');
      parts.push('<circle cx="' + n2(bx) + '" cy="' + n2(baseY + boxDepthPx / 2) + '" r="1.8" fill="' + THEME.text + '"/>');
      parts.push('<text x="' + n2(tx) + '" y="' + n2(baseY + boxDepthPx + 11) + '" text-anchor="' + anchor + '" fill="' + THEME.secondary + '" font-family="' + THEME.font + '" font-size="9.5">' + esc(b.label) + "</text>");
    });
    targets.forEach(function (t, i) {
      var tx = px(t.x_yd);
      var ty = py(t.y_yd);
      var isStop = Boolean(t.stop);
      var stroke = isStop ? THEME.stop : t.no_shoot ? THEME.secondary : THEME.series;
      var sw = isStop ? 2.2 : 1.6;
      if (t.shape === "round" || t.shape === "popper") {
        parts.push('<circle cx="' + n2(tx) + '" cy="' + n2(ty) + '" r="6.5" fill="' + THEME.bg + '" stroke="' + stroke + '" stroke-width="' + sw + '"/>');
      } else {
        var rw = t.shape === "metric" ? 11 : 14;
        var rh = t.shape === "metric" ? 16 : 11;
        parts.push('<rect x="' + n2(tx - rw / 2) + '" y="' + n2(ty - rh / 2) + '" width="' + rw + '" height="' + rh + '" fill="' + THEME.bg + '" stroke="' + stroke + '" stroke-width="' + sw + '"/>');
      }
      if (t.no_shoot) {
        parts.push('<line x1="' + n2(tx - 5) + '" y1="' + n2(ty + 5) + '" x2="' + n2(tx + 5) + '" y2="' + n2(ty - 5) + '" stroke="' + THEME.secondary + '" stroke-width="1.2"/>');
      }
      parts.push('<text x="' + n2(tx) + '" y="' + n2(ty + 3.2) + '" text-anchor="middle" fill="' + (isStop ? THEME.stop : THEME.text) + '" font-family="' + THEME.font + '" font-size="' + (String(t.id).length > 1 ? 7.5 : 9) + '" font-weight="600">' + esc(t.id) + "</text>");
      parts.push('<text x="' + n2(labelPos[i].x) + '" y="' + n2(labelPos[i].y) + '" text-anchor="middle" fill="' + THEME.text + '" font-family="' + THEME.font + '" font-size="10.5" font-weight="500" stroke="' + THEME.bg + '" stroke-width="3" paint-order="stroke">' + esc(mapYdLabel(t.y_yd, isApprox)) + "</text>");
    });
    parts.push("</svg>");
    var caption = (isApprox ? "Plano aproximado · distancias estimadas (" : "Plano oficial · distancias reales en yardas (") +
      (map.source_label || "") + ") · " + rangeText + (hasStop ? " · SP = stop plate" : "");
    parts.push('<figcaption class="map-caption">' + esc(caption) + "</figcaption></figure>");
    return parts.join("");
  }

  function arcPath(cx, cy, r, from, to, maxV) {
    function ang(v) { return Math.PI * (1 - Math.max(0, Math.min(1, v / maxV))); }
    function pt(v, radius) {
      return [cx + radius * Math.cos(ang(v)), cy - radius * Math.sin(ang(v))];
    }
    var a = pt(from, r);
    var b = pt(to, r);
    return "M " + n2(a[0]) + " " + n2(a[1]) + " A " + r + " " + r + " 0 0 1 " + n2(b[0]) + " " + n2(b[1]);
  }

  function realDataVisual(best) {
    var score = best.ace_score || 0;
    var pb = best.hist_best_ace;
    var PAR = 100;
    var W = 320;
    var cx = W / 2;
    var cy = 112;
    var R = 92;
    var maxV = Math.max(score, pb || 0, PAR) * 1.15 || 1;
    function ang(v) { return Math.PI * (1 - Math.max(0, Math.min(1, v / maxV))); }
    function pt(v, r) { return [cx + r * Math.cos(ang(v)), cy - r * Math.sin(ang(v))]; }
    var parIn = pt(PAR, R - 12);
    var parOut = pt(PAR, R + 12);
    var parL = pt(PAR, R + 24);
    var pctPar = score > 0 ? Math.round((score / PAR) * 1000) / 10 : 0;
    var html = '<div class="gauge"><svg viewBox="0 0 ' + W + ' 150" role="img" aria-label="' +
      esc("Medidor de Ace Score de " + best.challenge + ": mejor " + fmtN(score, 1) + ", Par 100" + (pb != null ? ", PB " + fmtN(pb, 1) : "")) +
      '">';
    html += '<path d="' + arcPath(cx, cy, R, 0, maxV, maxV) + '" fill="none" stroke="' + THEME.fill + '" stroke-width="12"/>';
    if (score > 0) html += '<path d="' + arcPath(cx, cy, R, 0, score, maxV) + '" fill="none" stroke="' + THEME.series + '" stroke-width="12"/>';
    html += '<line x1="' + n2(parIn[0]) + '" y1="' + n2(parIn[1]) + '" x2="' + n2(parOut[0]) + '" y2="' + n2(parOut[1]) + '" stroke="' + THEME.text + '" stroke-width="1.5"/>';
    html += '<text x="' + n2(parL[0]) + '" y="' + n2(parL[1]) + '" text-anchor="middle" fill="' + THEME.secondary + '" font-size="10">Par 100</text>';
    if (pb != null && pb > 0) {
      var pbOut = pt(pb, R + 12);
      var pbIn = pt(pb, R - 12);
      var pbLabel = pt(pb, R + 24);
      html += '<line x1="' + n2(pbIn[0]) + '" y1="' + n2(pbIn[1]) + '" x2="' + n2(pbOut[0]) + '" y2="' + n2(pbOut[1]) + '" stroke="' + THEME.stop + '" stroke-width="2.5"/>';
      html += '<text x="' + n2(Math.max(24, Math.min(W - 24, pbLabel[0]))) + '" y="' + n2(Math.abs(pb - PAR) / maxV < 0.12 ? pbLabel[1] - 11 : pbLabel[1]) + '" text-anchor="middle" fill="' + THEME.secondary + '" font-size="10">PB ' + esc(fmtN(pb, 0)) + "</text>";
    }
    html += '<text x="' + cx + '" y="' + (cy - 22) + '" text-anchor="middle" fill="' + THEME.text + '" font-size="26">' + esc(fmtN(best.ace_score, 1)) + "</text>";
    html += '<text x="' + cx + '" y="' + (cy - 6) + '" text-anchor="middle" fill="' + THEME.secondary + '" font-size="10">mejor Ace Score del día</text>';
    html += '<text x="' + cx + '" y="' + (cy + 10) + '" text-anchor="middle" fill="' + THEME.secondary + '" font-size="10">' + esc(fmtN(pctPar, 0) + " % de Par") + "</text>";
    html += "</svg></div>";
    var attempts = (best.attempt_scores || []).filter(function (v) { return Number.isFinite(v); });
    if (attempts.length >= 2) {
      var bTop = 14, bBot = 92, bLeft = 8, bRight = W - 8;
      var bMax = Math.max.apply(null, attempts.concat([PAR])) * 1.1 || 1;
      var slot = (bRight - bLeft) / attempts.length;
      var barW = Math.max(2, Math.min(18, slot * 0.68));
      var bestVal = Math.max.apply(null, attempts);
      var parY = bBot - (PAR / bMax) * (bBot - bTop);
      var nOver = attempts.filter(function (v) { return v >= PAR; }).length;
      html += '<svg viewBox="0 0 ' + W + ' 108" role="img" aria-label="' + esc("Intentos de " + best.challenge + " ese día, en orden") + '">';
      html += '<line x1="' + bLeft + '" y1="' + bBot + '" x2="' + bRight + '" y2="' + bBot + '" stroke="' + THEME.border + '"/>';
      attempts.forEach(function (v, i) {
        var h = (Math.max(0, v) / bMax) * (bBot - bTop);
        var x = bLeft + i * slot + (slot - barW) / 2;
        var shown = Math.max(h, v > 0 ? 1 : 0);
        html += '<rect x="' + n2(x) + '" y="' + n2(bBot - shown) + '" width="' + n2(barW) + '" height="' + n2(shown) + '" fill="' + (v === bestVal && v > 0 ? THEME.series : "#3a3f4a") + '"/>';
      });
      html += '<line x1="' + bLeft + '" y1="' + n2(parY) + '" x2="' + bRight + '" y2="' + n2(parY) + '" stroke="' + THEME.secondary + '" stroke-dasharray="3 3"/>';
      html += '<text x="' + bLeft + '" y="104" fill="' + THEME.secondary + '" font-size="10">' + attempts.length + " intentos en orden · " + nOver + " ≥ Par</text>";
      html += "</svg>";
    }
    html += '<p class="shot-caption">' + esc(best.shots + " disparos · " + kindLabel(best) + " · datos reales") + "</p>";
    return html;
  }

  function stat(label, value, sub) {
    return '<div><span class="stat-label">' + esc(label) + '</span><span class="stat-value">' + esc(value) +
      (sub ? '<span class="stat-sub"> · ' + esc(sub) + "</span>" : "") + "</span></div>";
  }

  function drillCard(best, restricted, stageMap, index) {
    var tier = aceScoreTier(best.ace_score);
    var color = tier ? tier.textDark : "#f4f0e6";
    var histBest = best.hist_best_ace;
    var goldHf = best.gold_threshold;
    var isGold = goldHf != null && best.hit_factor != null && best.hit_factor >= goldHf;
    var goldDiff = goldHf != null && best.hit_factor != null ? best.hit_factor - goldHf : null;
    // Las métricas del portal son de un intento concreto: solo valen si es el mejor del día.
    var sampleIsBest = best.sample_ace_score != null && best.ace_score != null && Math.abs(best.sample_ace_score - best.ace_score) < 0.05;
    var hasPortal = sampleIsBest && (best.sample_accuracy_pct != null || best.sample_precision_pct != null || best.sample_speed != null);
    var rules = [];
    if (best.mandatory_reloads > 0) rules.push("Recargas obligatorias: " + best.mandatory_reloads);
    if (best.uprange_start) rules.push("Inicio uprange");
    if (best.creator) rules.push("Creador: " + best.creator);
    var pct = best.pct_of_pb;
    var fillPct = pct != null ? Math.max(0, Math.min(100, pct)) : 0;
    var histAvg = best.hist_avg_ace;
    var avgMark = histBest != null && histBest > 0 && histAvg != null ? Math.max(0, Math.min(100, (histAvg / histBest) * 100)) : null;
    var typeText = restricted && !best.match_total && best.type !== "precision" ? "Velocidad · en día de precisión" : kindLabel(best);
    var src = imageSrc(best.challenge);
    var title = best.series ? best.challenge + " · " + best.series : best.challenge;
    var visual = "";
    if (src) {
      visual = '<div class="shot"><img class="stage-photo" src="' + esc(src) + '" alt="' + esc("Imagen real del stage " + best.challenge + " en AceXR") +
        '" ' + (index < 2 ? 'loading="eager" fetchpriority="' + (index === 0 ? "high" : "auto") + '"' : 'loading="lazy"') +
        ' decoding="async" data-stage="' + esc(best.challenge) + '"></div>';
      visual += '<p class="shot-caption">' + esc(best.shots + " disparos · " + kindLabel(best) + " · imagen real de AceXR") + "</p>";
    } else {
      visual = realDataVisual(best);
    }
    if (stageMap && stageMap.targets && stageMap.targets.length) visual += stageMiniMap(stageMap, best.challenge);

    var html = '<article class="card frame" data-challenge="' + esc(best.challenge) + '"><div class="card-grid"><div class="visual">' + visual + '</div><div>';
    html += '<div class="card-title"><h3>' + esc(title) + "</h3>";
    if (best.pb) html += '<span class="pill">PB</span>';
    if (isGold) html += '<span class="pill pill-gold">Gold</span>';
    html += '</div><p class="kicker">' + esc(typeText) + "</p>";
    html += '<div class="score-row"><div><span class="stat-label">Ace Score · mejor hoy</span><div class="score-line">';
    html += '<span class="score" style="color:' + color + '">' + esc(fmtN(best.ace_score, 2)) + "</span>";
    if (tier) {
      html += '<span class="tier" style="color:' + tier.textDark + ";border-color:" + tier.textDark + '"><span class="dot" style="background:' + tier.officialHex + '"></span>' + esc(tier.name) + "</span>";
    }
    html += '</div></div><div><span class="stat-label">Nivel vs PB</span><div class="level-value">' + esc(best.level_vs_pb || "—") + "</div></div></div>";
    if (pct != null) {
      html += '<div class="bar-wrap"><div class="bar"><div class="bar-fill" style="width:' + fillPct + '%"></div>';
      if (avgMark != null) html += '<div class="bar-avg" style="left:calc(' + avgMark + '% - 1px)" title="Media histórica"></div>';
      html += '</div><div class="bar-meta"><span class="stat-label">' + esc(fmtN(pct, 1) + " % de tu PB") + "</span>";
      if (avgMark != null) html += '<span class="stat-label">▏ media histórica ' + esc(fmtN(histAvg, 2)) + "</span>";
      html += "</div></div>";
    }
    html += '<div class="stats">';
    html += stat("Media hoy", fmtN(best.avg_ace_score, 2));
    html += stat("Media histórica", fmtN(histAvg, 2), best.hist_attempts != null ? best.hist_attempts + " int." : "");
    html += stat("Mejor histórico (PB)", fmtN(histBest, 2));
    html += stat("Hit Factor", fmtN(best.hit_factor, 2));
    html += stat("Tiempo", best.time_s != null ? fmtN(best.time_s, 2) + " s" : "—", best.avg_time_s != null ? "media " + fmtN(best.avg_time_s, 2) + " s" : "");
    html += stat("Intentos hoy · puntos", best.attempts + " · " + best.points);
    if (goldHf != null) {
      var gap = goldDiff == null ? "" : goldDiff >= 0 ? "+" + fmtN(goldDiff, 2) + " HF" : "faltan " + fmtN(Math.abs(goldDiff), 2) + " HF";
      html += stat("Umbral Gold (HF)", fmtN(goldHf, 2), gap);
    }
    html += "</div>";
    if (hasPortal) {
      html += '<div class="metrics">';
      html += stat("Accuracy", best.sample_accuracy_pct != null ? fmtN(best.sample_accuracy_pct, 0) + " %" : "—");
      html += stat("Precision", best.sample_precision_pct != null ? fmtN(best.sample_precision_pct, 1) + " %" : "—");
      html += stat("Speed", best.sample_speed != null ? fmtN(best.sample_speed, 1) : "—");
      html += "</div>";
    }
    if (rules.length) html += '<span class="rule-line">' + esc(rules.join(" · ")) + "</span>";
    if (best.description || best.coach_note) {
      html += '<div><button type="button" class="text-btn" data-detail aria-expanded="false">Ver descripción y estrategia</button>';
      html += '<div class="detail" hidden>';
      if (best.description) html += "<div><h4>Descripción oficial (AceXR)</h4><p>" + esc(best.description) + "</p></div>";
      if (best.coach_note) html += "<div><h4>" + esc("Estrategia (Calibre)" + (best.sample_ace_score != null && !sampleIsBest ? " · sobre otro intento, de " + fmtN(best.sample_ace_score, 2) : "")) + "</h4><p>" + esc(best.coach_note) + "</p></div>";
      html += "</div></div>";
    }
    html += "</div></div></article>";
    return html;
  }

  function statusFor(data, date, day) {
    if (day && day.status) return day.status;
    var rows = data.status_days || [];
    for (var i = 0; i < rows.length; i++) if (rows[i].date === date) return rows[i];
    return null;
  }

  function latestStatus(data) {
    var rows = (data.status_days || []).slice().filter(function (s) { return s && s.date; });
    rows.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    return rows[0] || null;
  }

  function sessionName(st) {
    if (!st || !st.session) return "Sin registro";
    return SESSION_LABEL[st.session] || st.session;
  }

  function ruleSentence(iso, st) {
    var rule = precisionDay(iso, st);
    if (!rule.restricted) return "Sin restricción de precisión.";
    return "Solo precisión (" + rule.reasons.join(" · ") + (rule.planned ? "; Pulso aún no ha registrado ese día" : "") + ").";
  }

  function calloutHtml(iso, st) {
    var rule = precisionDay(iso, st);
    if (!rule.restricted) return "";
    var lead = iso === todayISO() ? "Hoy solo precisión." : "Solo precisión el " + fmtDay(iso) + ".";
    var body = "Juega los stages que quieras, pero lentos y buscando todo A, sin mirar el tiempo. (" +
      rule.reasons.join(" · ") + (rule.planned ? "; Pulso aún no ha registrado ese día" : "") + ")";
    return '<div class="callout"><strong>' + esc(lead) + "</strong>" + esc(body) + "</div>";
  }

  function pulsoCard(data, day, date) {
    var shown = statusFor(data, date, day);
    var latest = latestStatus(data);
    var html = '<section class="pulso frame" aria-labelledby="pulso-title">';
    html += '<p class="eyebrow">Pulso</p><h2 id="pulso-title">Preparación de entrenamiento</h2>';
    html += '<div class="pulso-grid">';
    html += stat("Día mostrado", fmtDay(date));
    html += stat("Sesión", shown ? sessionName(shown) : "Sin registro");
    html += stat("RPE", shown ? fmtN(shown.rpe, 1) : "—");
    html += stat("Dolor", shown && shown.pain != null ? fmtN(shown.pain, 0) + "/10" : "—");
    html += "</div>";
    html += '<p class="timing">' + esc(ruleSentence(date, shown)) + "</p>";
    if (latest && latest.date !== date) {
      html += '<p class="timing">Último registro de Pulso: ' + esc(fmtDay(latest.date) + " · " + sessionName(latest) + " · RPE " + fmtN(latest.rpe, 1) + " · dolor " + (latest.pain != null ? fmtN(latest.pain, 0) + "/10" : "—") + ". " + ruleSentence(latest.date, latest)) + "</p>";
    } else if (latest && latest.date === date) {
      html += '<p class="timing">Este es el último registro de Pulso.</p>';
    }
    html += calloutHtml(date, shown);
    html += '<p class="timing">Mejor antes de entrenar o ~2 h después.</p></section>';
    return html;
  }

  function kpis(day) {
    var all = (day && day.best) || [];
    var best = all.filter(function (b) { return !b.match_total; });
    var totals = all.filter(function (b) { return b.match_total; }).reduce(function (s, b) { return s + (b.attempts || 0); }, 0);
    var scored = best.filter(function (b) { return b.ace_score > 0; });
    var top = best[0] || null;
    var withGold = best.filter(function (b) { return b.gold_threshold != null && b.hit_factor != null; });
    var gold = withGold.filter(function (b) { return b.hit_factor >= b.gold_threshold; });
    var pbs = all.filter(function (b) { return b.pb; }).length;
    var attempts = best.reduce(function (s, b) { return s + (b.attempts || 0); }, 0);
    var avg = scored.length ? scored.reduce(function (s, b) { return s + b.ace_score; }, 0) / scored.length : null;
    var gaps = withGold.map(function (b) { return b.hit_factor - b.gold_threshold; });
    var avgGap = gaps.length ? gaps.reduce(function (a, b) { return a + b; }, 0) / gaps.length : null;
    var tier = top ? aceScoreTier(top.ace_score) : null;
    function cell(label, value, sub) {
      return '<article class="kpi"><span class="stat-label">' + esc(label) + '</span><span class="kpi-value"' +
        (label === "Mejor Ace" && tier ? ' style="color:' + tier.textDark + '"' : "") + ">" + esc(value) +
        '</span>' + (sub ? '<span class="kpi-sub">' + esc(sub) + "</span>" : "") + "</article>";
    }
    var gapText = avgGap == null ? "" : (avgGap >= 0 ? "+" : "−") + fmtN(Math.abs(avgGap), 2) + " HF de media";
    return '<div class="kpis">' +
      cell("Stages", String(best.length), "") +
      cell("Mejor Ace", top ? fmtN(top.ace_score, 2) : "—", top ? top.challenge : "") +
      cell("Sobre Gold", withGold.length ? gold.length + "/" + withGold.length : "—", gapText) +
      cell("Marcas PB", String(pbs), "") +
      cell("Media Ace", fmtN(avg, 2), "") +
      cell("Intentos", String(attempts), totals ? "+ " + totals + (totals === 1 ? " total" : " totales") + " de match" : "") +
      "</div>";
  }

  function tierLegend() {
    var rows = [
      ["Steel", "1–39", "#0B1B42", "#7FA2F5"],
      ["Bronze", "40–69", "#BE7F42", "#D99655"],
      ["Silver", "70–99", "#808080", "#B8C0CC"],
      ["Gold", "100–124", "#FFCC00", "#FFCC00"],
      ["Platinum", "125–149", "#9C51B6", "#C97CE6"],
      ["Diamond", "150–174", "#2BFAFA", "#2BFAFA"],
      ["Ace", "175+", "#FF0D44", "#FF3361"],
    ];
    return '<div class="legend">' + rows.map(function (r) {
      return '<span class="tier" style="color:' + r[3] + ";border-color:" + r[3] + '"><span class="dot" style="background:' + r[2] + '"></span>' + esc(r[0] + " " + r[1]) + "</span>";
    }).join("") + "</div>";
  }

  function trendChart(points) {
    if (!points || points.length < 2) {
      return '<p class="empty">Hace falta al menos dos días jugados en 30 días para dibujar la tendencia.</p>';
    }
    var W = 640, H = 200, padL = 48, padR = 16, padT = 18, padB = 32;
    var vals = points.map(function (p) { return p.ace; });
    var max = Math.max.apply(null, vals);
    var min = Math.min.apply(null, vals);
    var ceiling = Math.ceil(max * 1.05);
    var floor = Math.max(0, Math.floor(min * 0.9));
    var span = Math.max(1, ceiling - floor);
    function x(i) { return padL + i * (W - padL - padR) / (points.length - 1); }
    function y(v) { return padT + (1 - (v - floor) / span) * (H - padT - padB); }
    var d = points.map(function (p, i) { return (i ? "L" : "M") + n2(x(i)) + " " + n2(y(p.ace)); }).join(" ");
    var html = '<div class="chart"><svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Tendencia del Ace Score">';
    html += '<line x1="' + padL + '" y1="' + n2(y(ceiling)) + '" x2="' + (W - padR) + '" y2="' + n2(y(ceiling)) + '" stroke="' + THEME.borderFaint + '"/>';
    html += '<line x1="' + padL + '" y1="' + n2(y(floor)) + '" x2="' + (W - padR) + '" y2="' + n2(y(floor)) + '" stroke="' + THEME.borderFaint + '"/>';
    html += '<text x="' + (padL - 8) + '" y="' + n2(y(ceiling) + 4) + '" text-anchor="end" fill="' + THEME.secondary + '" font-size="11">' + esc(fmtN(ceiling, 0)) + "</text>";
    html += '<text x="' + (padL - 8) + '" y="' + n2(y(floor) + 4) + '" text-anchor="end" fill="' + THEME.secondary + '" font-size="11">' + esc(fmtN(floor, 0)) + "</text>";
    html += '<path d="' + d + '" fill="none" stroke="' + THEME.series + '" stroke-width="2"/>';
    points.forEach(function (p, i) {
      html += '<circle cx="' + n2(x(i)) + '" cy="' + n2(y(p.ace)) + '" r="3.5" fill="' + THEME.bg + '" stroke="' + THEME.series + '" stroke-width="2"/>';
      html += '<text x="' + n2(x(i)) + '" y="' + (H - 10) + '" text-anchor="middle" fill="' + THEME.secondary + '" font-size="11">' + esc(fmtShortDay(p.date)) + "</text>";
    });
    html += "</svg></div>";
    return html;
  }

  function historySection(data) {
    var stages = data.stages || [];
    var selected = stages.filter(function (s) { return s.challenge === state.trend; })[0] || stages[0] || null;
    var html = '<section class="panel frame" id="historico"><h2>AceXR · Histórico y tendencias</h2>';
    html += '<p class="timing">Mejores marcas por stage, tendencia de 30 días y días recientes con la sesión, el RPE y el dolor de Pulso.</p>';
    if (stages.length) {
      html += '<div class="table-wrap"><table><thead><tr><th>Stage</th><th>Tipo</th><th class="num">Mejor histórico</th><th class="num">Mejor 30 d</th><th class="num">Mediana 30 d</th><th class="num">Último</th><th class="num">Días 30 d</th></tr></thead><tbody>';
      stages.forEach(function (st) {
        html += "<tr><td>" + esc(st.challenge) + "</td><td>" + esc(kindLabel(st)) + '</td><td class="num">' + esc(fmtN(st.best_ace, 1)) +
          '</td><td class="num">' + esc(fmtN(st.best_ace_30d, 1)) + '</td><td class="num">' + esc(fmtN(st.median_ace_30d, 1)) +
          '</td><td class="num">' + esc(fmtN(st.last_ace, 1) + " · " + fmtShortDay(st.last_date)) + '</td><td class="num">' + esc(String(st.days_played_30d)) + "</td></tr>";
      });
      html += "</tbody></table></div>";
      html += '<label class="field"><span>Tendencia del Ace Score (30 días)</span><select id="trend-stage">';
      stages.forEach(function (st) {
        html += '<option value="' + esc(st.challenge) + '"' + (selected && selected.challenge === st.challenge ? " selected" : "") + ">" + esc(st.challenge) + "</option>";
      });
      html += "</select></label>";
      var trend = ((selected && selected.trend_30d) || []).filter(function (p) { return p.ace != null; });
      html += trendChart(trend);
    }
    var dates = {};
    (data.days || []).forEach(function (d) { dates[d.date] = true; });
    (data.status_days || []).forEach(function (d) { dates[d.date] = true; });
    var recent = Object.keys(dates).sort().reverse().slice(0, 10);
    if (recent.length) {
      html += '<div class="table-wrap"><table><thead><tr><th>Día</th><th>Sesión (Pulso)</th><th class="num">RPE</th><th class="num">Dolor</th><th class="num">Stages</th><th>Mejor Ace</th></tr></thead><tbody>';
      recent.forEach(function (date) {
        var day = (data.days || []).filter(function (d) { return d.date === date; })[0];
        var st = statusFor(data, date, day);
        var top = day ? day.best.filter(function (b) { return !b.match_total; })[0] || null : null;
        html += "<tr><td>" + esc(fmtDay(date)) + "</td><td>" + esc(st && st.session ? sessionName(st) : "—") +
          '</td><td class="num">' + esc(fmtN(st ? st.rpe : null, 1)) + '</td><td class="num">' + esc(st && st.pain != null ? fmtN(st.pain, 0) + "/10" : "—") +
          '</td><td class="num">' + (day ? day.best.filter(function (b) { return !b.match_total; }).length : 0) + "</td><td>" + esc(top ? fmtN(top.ace_score, 1) + " · " + top.challenge : "—") + "</td></tr>";
      });
      html += "</tbody></table></div>";
    }
    var updated = data.updated_at ? data.updated_at.slice(0, 16).replace("T", " ") : "—";
    html += '<p class="sources">Fuentes: resultados de AceXR de Calibre (daily-results.jsonl, cada noche ~11:30 PM PT); RPE y dolor de Pulso (daily-status.jsonl); tipo de stage según Calibre (stage-types.json): es criterio del coach, no un dato de AceXR, y un stage no listado cuenta como velocidad. Estadísticas semanales lun–dom de Nexo, los lunes ~7:15 AM PT. Actualizado: ' + esc(updated) + " (PT).</p>";
    html += "</section>";
    return html;
  }

  function render() {
    var data = state.data;
    var app = document.getElementById("app");
    var y = window.scrollY;
    var days = (data.days || []).slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    if (!state.viewDate || !days.some(function (d) { return d.date === state.viewDate; })) {
      state.viewDate = data.latest_date || (days[0] && days[0].date) || "";
    }
    var day = days.filter(function (d) { return d.date === state.viewDate; })[0] || null;
    var shownStatus = statusFor(data, state.viewDate, day);
    var rule = precisionDay(state.viewDate, shownStatus);
    var updated = data.updated_at ? fmtDay(data.updated_at.slice(0, 10)) + " · " + data.updated_at.slice(11, 16) + " PT" : "—";
    var html = '<header class="mast"><div><p class="eyebrow">Juan Manuel Vega</p><h1>Obsidian Arc <span>AceXR</span></h1>';
    html += '<p class="lede">Daily Tracker · registro de Calibre, 14–17 dic 2026</p>';
    html += '<nav class="jump"><a href="#dia">Día</a><a href="#historico">Histórico</a></nav></div>';
    html += '<p class="updated">Actualizado<br>' + esc(updated) + "</p></header>";
    html += '<div class="rule" aria-hidden="true"><span></span><span></span></div>';
    html += pulsoCard(data, day, state.viewDate);
    html += '<section id="dia"><div class="section-head"><h2>AceXR · Daily challenges</h2>';
    html += "<p>" + esc((state.viewDate === todayISO() ? "Hoy" : "Día mostrado") + ": " + fmtDay(state.viewDate) + " · mejor intento por stage. Registro de Calibre.") + "</p></div>";
    html += '<div class="daybar" role="tablist" aria-label="Día a mostrar">';
    days.forEach(function (d) {
      var n = d.best.filter(function (b) { return !b.match_total; }).length;
      var on = d.date === state.viewDate;
      html += '<button type="button" class="day" role="tab" data-date="' + esc(d.date) + '" aria-pressed="' + (on ? "true" : "false") + '">' +
        esc(fmtDay(d.date) + " · " + n + " " + (n === 1 ? "stage" : "stages")) + "</button>";
    });
    html += "</div>";
    html += '<p class="timing">Mejor antes de entrenar o ~2 h después.</p>';
    if (state.viewDate !== todayISO()) {
      html += '<p class="timing">' + esc("Mostrando " + fmtDay(state.viewDate) + (rule.restricted ? " · ese día era solo precisión (" + rule.reasons.join(" · ") + ")" : "") + ".") + "</p>";
    }
    html += calloutHtml(state.viewDate, shownStatus);
    html += kpis(day);
    if (day && day.best.length) {
      html += '<div class="cards">';
      day.best.forEach(function (b, i) {
        var map = lookup(data.stage_maps || {}, b.challenge);
        html += drillCard(b, rule.restricted, map, i);
      });
      html += "</div>";
      html += tierLegend();
      html += '<p class="footnote">El color y rango del Ace Score siguen la escala oficial de AceXR (Steel 1–39, Bronze 40–69, Silver 70–99, Gold 100–124, Platinum 125–149, Diamond 150–174, Ace 175+). El punto de cada insignia usa el hex oficial; el texto usa la variante de contraste para fondo oscuro. «Nivel vs PB» es una escala personal respecto a tu mejor Ace Score histórico de ese stage. Los stages con medidas oficiales muestran plano a escala; el resto muestra un plano aproximado estimado a partir de diagramas y capturas reales. Accuracy, Precision y Speed solo aparecen cuando el intento guardado por Calibre es el mejor del día.</p>';
    } else {
      html += '<p class="empty">' + esc(fmtDay(state.viewDate) + ": Calibre no registró stages de AceXR ese día.") + "</p>";
    }
    html += "</section>";
    html += historySection(data);
    html += '<footer class="site-foot"><p>Obsidian Arc · AceXR Daily Tracker · <a href="https://jmvega-code.github.io/ACEXR/">jmvega-code.github.io/ACEXR</a></p></footer>';
    app.innerHTML = html;
    window.scrollTo(0, y);
  }

  function bind() {
    var app = document.getElementById("app");
    app.addEventListener("click", function (event) {
      var dayBtn = event.target.closest("[data-date]");
      if (dayBtn) {
        state.viewDate = dayBtn.getAttribute("data-date");
        render();
        var dia = document.getElementById("dia");
        if (dia) dia.scrollIntoView({ block: "start" });
        return;
      }
      var toggle = event.target.closest("[data-detail]");
      if (toggle) {
        var panel = toggle.parentElement.querySelector(".detail");
        var open = panel.hasAttribute("hidden");
        if (open) panel.removeAttribute("hidden");
        else panel.setAttribute("hidden", "");
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
        toggle.textContent = open ? "Ocultar detalle" : "Ver descripción y estrategia";
      }
    });
    app.addEventListener("change", function (event) {
      if (event.target && event.target.id === "trend-stage") {
        state.trend = event.target.value;
        render();
        var hist = document.getElementById("historico");
        if (hist) hist.scrollIntoView({ block: "start" });
      }
    });
  }

  function fail(message) {
    document.getElementById("app").innerHTML = '<p class="error"><strong>No se pudo cargar el registro.</strong><br>' + esc(message) + "</p>";
  }

  function loadLocal() {
    // Con file:// el navegador bloquea fetch; los mismos datos van en un script.
    return new Promise(function (resolve, reject) {
      var tag = document.createElement("script");
      tag.src = "./data/acexr_local.js";
      tag.onload = function () { resolve([window.ACEXR_LOCAL.daily, window.ACEXR_LOCAL.meta]); };
      tag.onerror = function () { reject(new Error("Falta data/acexr_local.js. Regenera los datos con --local-out.")); };
      document.head.appendChild(tag);
    });
  }

  function boot() {
    bind();
    var load = window.location.protocol === "file:" ? loadLocal() : Promise.all([
      fetch("./data/acexr_daily.json").then(function (r) {
        if (!r.ok) throw new Error("data/acexr_daily.json (" + r.status + ")");
        return r.json();
      }),
      fetch("./data/stage-metadata.json").then(function (r) {
        if (!r.ok) throw new Error("data/stage-metadata.json (" + r.status + ")");
        return r.json();
      }),
    ]);
    load.then(function (pair) {
      state.data = pair[0];
      state.meta = pair[1];
      state.viewDate = state.data.latest_date || "2026-12-17";
      render();
    }).catch(function (err) {
      fail(err && err.message ? err.message : "Error de red. Sirve la carpeta con un servidor HTTP; file:// bloquea el JSON.");
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
