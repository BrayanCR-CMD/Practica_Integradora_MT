/* =========================================================================
 * diagram.js
 * Genera (como SVG) el diagrama de estados de la Máquina de Turing con
 * distribución circular automática. Los estados se pueden ARRASTRAR para
 * reorganizar el diagrama cuando hay muchos nodos y se solapa la información.
 * Expone window.TMDiagram.
 * ========================================================================= */
(function (global) {
  "use strict";

  var NODE_R = 27;

  var THEME = {
    edge: "#6b7a99",
    edgeActive: "#4f9cff",
    nodeFill: "#182234",
    nodeStroke: "#48597a",
    nodeText: "#e9eef8",
    finalRing: "#8fd3ff",
    initial: "#35d07f",
    nodeFillActive: "#22354f",
    nodeStrokeActive: "#4f9cff",
    text: "#c8d3e6"
  };

  /* Posiciones personalizadas por máquina: se conservan al redibujar
   * (por ejemplo, al avanzar paso a paso durante la ejecución). */
  var layoutStore = { sig: null, positions: null };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function disp(sym, blank) {
    return global.TMParser ? global.TMParser.displaySym(sym, blank) : sym;
  }

  function labelText(t, blank) {
    return disp(t.read, blank) + " \u2192 " + disp(t.write, blank) + ", " + t.dir;
  }

  function edgePoint(p, towardX, towardY, r) {
    var vx = towardX - p.x, vy = towardY - p.y;
    var l = Math.hypot(vx, vy) || 1;
    return { x: p.x + (vx / l) * r, y: p.y + (vy / l) * r };
  }

  /* Etiqueta multilínea dentro de un <g> con transform, para poder moverla
   * simplemente cambiando su transform al arrastrar. */
  function labelGroup(lines, x, y, cls) {
    var out = '<g class="edge-label-group" transform="translate(' + x + ' ' + y + ')">';
    out += '<text class="' + (cls || "") + '" x="0" y="0" text-anchor="middle">';
    for (var i = 0; i < lines.length; i++) {
      out += '<tspan x="0" dy="' + (i === 0 ? 0 : 15) + '">' + esc(lines[i]) + "</tspan>";
    }
    out += "</text></g>";
    return out;
  }

  /* Geometría de un par de transiciones (from -> to).
   * Devuelve { d: <path d>, x, y } con la posición de la etiqueta. */
  function computeEdge(from, to, positions, hasReverse) {
    var A = positions[from];
    var B = positions[to];
    if (!A || !B) return null;

    if (from === to) {
      /* ---- auto-bucle ---- */
      var a1 = -0.6, a2 = 0.6;
      var S = { x: A.x + NODE_R * Math.sin(a1), y: A.y - NODE_R * Math.cos(a1) };
      var E = { x: A.x + NODE_R * Math.sin(a2), y: A.y - NODE_R * Math.cos(a2) };
      var h = NODE_R + 50;
      var C1 = { x: A.x - 36, y: A.y - h };
      var C2 = { x: A.x + 36, y: A.y - h };
      return {
        d: "M " + S.x + " " + S.y + " C " + C1.x + " " + C1.y + " " + C2.x + " " + C2.y + " " + E.x + " " + E.y,
        x: A.x,
        y: A.y - h - 30
      };
    }

    /* ---- arco entre dos nodos ---- */
    var dx = B.x - A.x, dy = B.y - A.y;
    var dist = Math.hypot(dx, dy) || 1;
    var px = -dy / dist, py = dx / dist;
    var sign = hasReverse ? (from < to ? 1 : -1) : 1;
    var off = (hasReverse ? 0.24 : 0.13) * dist * sign;
    var Cx = (A.x + B.x) / 2 + px * off;
    var Cy = (A.y + B.y) / 2 + py * off;

    var start = edgePoint(A, Cx, Cy, NODE_R);
    var end = edgePoint(B, Cx, Cy, NODE_R);

    var mx = 0.25 * start.x + 0.5 * Cx + 0.25 * end.x;
    var my = 0.25 * start.y + 0.5 * Cy + 0.25 * end.y;
    var tx = end.x - start.x, ty = end.y - start.y;
    var tl = Math.hypot(tx, ty) || 1;
    var nx = -ty / tl, ny = tx / tl;
    if ((Cx - mx) * nx + (Cy - my) * ny < 0) { nx = -nx; ny = -ny; }

    return {
      d: "M " + start.x + " " + start.y + " Q " + Cx + " " + Cy + " " + end.x + " " + end.y,
      x: mx + nx * 16,
      y: my + ny * 16
    };
  }

  /* Distribución circular automática inicial. */
  function circularLayout(states) {
    var positions = {};
    var n = states.length;
    if (n === 1) {
      positions[states[0]] = { x: 190, y: 140 };
      return positions;
    }
    var radius = Math.max(115, n * 30);
    var cx = radius + 90, cy = radius + 90;
    for (var i = 0; i < n; i++) {
      var ang = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      positions[states[i]] = {
        x: cx + radius * Math.cos(ang),
        y: cy + radius * Math.sin(ang)
      };
    }
    return positions;
  }

  /* Firma de la máquina: identifica la disposición guardada. */
  function signature(machine) {
    var t = machine.transitions.map(function (x) {
      return x.from + "," + x.read + ">" + x.to + "," + x.write + "," + x.dir;
    }).join(";");
    return machine.states.join(",") + "|" + machine.q0 + "|" + machine.finals.join(",") + "|" + t;
  }

  function computeViewBox(positions) {
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    Object.keys(positions).forEach(function (s) {
      var p = positions[s];
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    });
    var pad = NODE_R + 66;
    return {
      x: minX - pad - 52,
      y: minY - pad,
      w: (maxX - minX) + 2 * pad + 104,
      h: (maxY - minY) + 2 * pad
    };
  }

  function render(container, machine, opts) {
    opts = opts || {};
    var blank = machine.blank;
    var states = machine.states.slice();
    var activeState = opts.activeState || null;
    var active = opts.activeTransition || null;

    if (!states.length) {
      container.innerHTML = '<p class="placeholder">Sin estados.</p>';
      return;
    }

    var sig = signature(machine);
    var positions;
    if (layoutStore.sig === sig && layoutStore.positions) {
      // Reutiliza la disposición actual (incluye nodos arrastrados por el usuario).
      positions = layoutStore.positions;
    } else {
      positions = circularLayout(states);
    }
    // Garantiza una posición para cada estado.
    states.forEach(function (s) {
      if (!positions[s]) positions[s] = { x: 200, y: 200 };
    });

    // Agrupa transiciones por par (from -> to)
    var pairs = Object.create(null);
    var pairKeys = Object.create(null);
    machine.transitions.forEach(function (t) {
      var k = t.from + "\u0000" + t.to;
      if (!pairs[k]) pairs[k] = { from: t.from, to: t.to, list: [] };
      pairs[k].list.push(t);
      pairKeys[k] = true;
    });

    var edgesSvg = "";

    Object.keys(pairs).forEach(function (k) {
      var pair = pairs[k];
      var isActive = !!active &&
        active.from === pair.from && active.to === pair.to &&
        pair.list.some(function (t) { return t.read === active.read; });

      var hasReverse = !!pairKeys[pair.to + "\u0000" + pair.from];
      var geo = computeEdge(pair.from, pair.to, positions, hasReverse);
      if (!geo) return;

      var color = isActive ? THEME.edgeActive : THEME.edge;
      var marker = isActive ? "url(#tm-arrow-active)" : "url(#tm-arrow)";
      var labels = pair.list.map(function (t) { return labelText(t, blank); });

      edgesSvg +=
        '<g class="edge' + (isActive ? " is-active" : "") + '"' +
        ' data-from="' + esc(pair.from) + '" data-to="' + esc(pair.to) + '">' +
        '<path d="' + geo.d + '" fill="none" stroke="' + color + '" stroke-width="1.8" marker-end="' + marker + '"/>' +
        labelGroup(labels, geo.x, geo.y, "edge-label") +
        "</g>";
    });

    /* ---- nodos ---- */
    var nodesSvg = "";
    states.forEach(function (s) {
      var p = positions[s];
      var isActive = activeState === s;
      var fill = isActive ? THEME.nodeFillActive : THEME.nodeFill;
      var stroke = isActive ? THEME.nodeStrokeActive : THEME.nodeStroke;
      var isFinal = machine.finals.indexOf(s) !== -1;

      nodesSvg += '<g class="node' + (isActive ? " is-active" : "") + '" data-state="' + esc(s) + '">';
      nodesSvg += '<circle cx="' + p.x + '" cy="' + p.y + '" r="' + NODE_R +
        '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2"/>';
      if (isFinal) {
        nodesSvg += '<circle cx="' + p.x + '" cy="' + p.y + '" r="' + (NODE_R - 5) +
          '" fill="none" stroke="' + THEME.finalRing + '" stroke-width="1.5"/>';
      }
      nodesSvg += '<text x="' + p.x + '" y="' + (p.y + 5) + '" text-anchor="middle" ' +
        'class="node-label">' + esc(s) + "</text>";
      nodesSvg += "</g>";
    });

    /* ---- flecha de estado inicial ---- */
    var startSvg = "";
    var P0 = positions[machine.q0];
    if (P0) {
      var sx = P0.x - NODE_R - 48;
      startSvg =
        '<g class="initial-arrow">' +
        '<line x1="' + sx + '" y1="' + P0.y + '" x2="' + (P0.x - NODE_R - 2) + '" y2="' + P0.y +
        '" stroke="' + THEME.initial + '" stroke-width="2" marker-end="url(#tm-arrow-init)"/>' +
        '<text x="' + (sx - 6) + '" y="' + (P0.y - 9) + '" text-anchor="middle" class="initial-label">inicio</text>' +
        "</g>";
    }

    var vb = computeViewBox(positions);

    var svg =
      '<svg id="tmSvg" xmlns="http://www.w3.org/2000/svg" viewBox="' +
      vb.x + " " + vb.y + " " + vb.w + " " + vb.h + '" preserveAspectRatio="xMidYMid meet">' +
      "<defs>" +
      '<marker id="tm-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="' + THEME.edge + '"/></marker>' +
      '<marker id="tm-arrow-active" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="' + THEME.edgeActive + '"/></marker>' +
      '<marker id="tm-arrow-init" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="' + THEME.initial + '"/></marker>' +
      "</defs>" +
      edgesSvg + startSvg + nodesSvg +
      "</svg>";

    container.innerHTML = svg;

    // Guarda la disposición para conservarla en el siguiente redibujado.
    layoutStore.sig = sig;
    layoutStore.positions = positions;

    attachDrag(container, machine, positions);
  }

  /* Habilita arrastrar y soltar los estados del diagrama. */
  function attachDrag(container, machine, positions) {
    var svg = container.querySelector("#tmSvg");
    if (!svg) return;

    var nodes = svg.querySelectorAll("g.node");
    var edges = svg.querySelectorAll("g.edge");
    var initial = svg.querySelector("g.initial-arrow");

    var pairKeys = Object.create(null);
    Array.prototype.forEach.call(edges, function (g) {
      pairKeys[g.getAttribute("data-from") + "\u0000" + g.getAttribute("data-to")] = true;
    });

    function toSvg(evt) {
      var pt = svg.createSVGPoint();
      pt.x = evt.clientX;
      pt.y = evt.clientY;
      var m = svg.getScreenCTM();
      if (!m) return { x: evt.clientX, y: evt.clientY };
      var r = pt.matrixTransform(m.inverse());
      return { x: r.x, y: r.y };
    }

    function moveNode(g, x, y) {
      var cs = g.querySelectorAll("circle");
      for (var i = 0; i < cs.length; i++) {
        cs[i].setAttribute("cx", x);
        cs[i].setAttribute("cy", y);
      }
      var t = g.querySelector(".node-label");
      if (t) { t.setAttribute("x", x); t.setAttribute("y", y + 5); }
    }

    function updateEdges(stateName) {
      for (var i = 0; i < edges.length; i++) {
        var g = edges[i];
        var from = g.getAttribute("data-from");
        var to = g.getAttribute("data-to");
        if (from !== stateName && to !== stateName) continue;
        var hasReverse = !!pairKeys[to + "\u0000" + from];
        var geo = computeEdge(from, to, positions, hasReverse);
        if (!geo) continue;
        var path = g.querySelector("path");
        if (path) path.setAttribute("d", geo.d);
        var lg = g.querySelector(".edge-label-group");
        if (lg) lg.setAttribute("transform", "translate(" + geo.x + " " + geo.y + ")");
      }
    }

    function updateInitial() {
      if (!initial) return;
      var P0 = positions[machine.q0];
      if (!P0) return;
      var sx = P0.x - NODE_R - 48;
      var line = initial.querySelector("line");
      if (line) {
        line.setAttribute("x1", sx);
        line.setAttribute("y1", P0.y);
        line.setAttribute("x2", P0.x - NODE_R - 2);
        line.setAttribute("y2", P0.y);
      }
      var txt = initial.querySelector("text");
      if (txt) {
        txt.setAttribute("x", sx - 6);
        txt.setAttribute("y", P0.y - 9);
      }
    }

    function fitViewBox() {
      var vb = computeViewBox(positions);
      svg.setAttribute("viewBox", vb.x + " " + vb.y + " " + vb.w + " " + vb.h);
    }

    Array.prototype.forEach.call(nodes, function (g) {
      g.addEventListener("pointerdown", function (evt) {
        if (evt.button !== undefined && evt.button !== 0) return;
        evt.preventDefault();

        var stateName = g.getAttribute("data-state");
        var start = positions[stateName];
        if (!start) return;

        var origin = { x: start.x, y: start.y };
        var p0 = toSvg(evt);
        var moved = false;

        g.classList.add("is-dragging");
        try { g.setPointerCapture(evt.pointerId); } catch (e) { /* ignore */ }

        function onMove(e) {
          var p = toSvg(e);
          var nx = origin.x + (p.x - p0.x);
          var ny = origin.y + (p.y - p0.y);
          positions[stateName] = { x: nx, y: ny };
          moveNode(g, nx, ny);
          updateEdges(stateName);
          if (stateName === machine.q0) updateInitial();
          moved = true;
        }

        function onUp() {
          g.removeEventListener("pointermove", onMove);
          g.removeEventListener("pointerup", onUp);
          g.removeEventListener("pointercancel", onUp);
          g.classList.remove("is-dragging");
          try { g.releasePointerCapture(evt.pointerId); } catch (e) { /* ignore */ }
          if (moved) fitViewBox();
        }

        g.addEventListener("pointermove", onMove);
        g.addEventListener("pointerup", onUp);
        g.addEventListener("pointercancel", onUp);
      });
    });
  }

  /* Vuelve a la distribución circular automática. */
  function resetLayout() {
    layoutStore.sig = null;
    layoutStore.positions = null;
  }

  global.TMDiagram = { render: render, resetLayout: resetLayout };
})(window);
