/* =========================================================================
 * app.js
 * Orquesta la interfaz: entrada (archivo/manual), validación, diagrama,
 * ejecución de la cinta paso a paso e historial.
 * ========================================================================= */
(function () {
  "use strict";

  /* ---- ejemplos integrados --------------------------------------------- */
  var EXAMPLES = {
    "complemento-a2": {
      name: "Complemento a 2",
      text:
        "###Máquina de Turing para calcular complemento a2###\n" +
        "Q={q0,q1,q2,q3}\n" +
        "Σ={0,1}\n" +
        "T={0,1}\n" +
        "q0=q0\n" +
        "B=%\n" +
        "F={q3}\n" +
        "δ (q0,0)=(q0,1,R)\n" +
        "δ (q0,1)=(q0,0,R)\n" +
        "δ (q0,%)=(q1,%,L)\n" +
        "δ (q1,0)=(q3,1,R)\n" +
        "δ (q1,1)=(q2,0,L)\n" +
        "δ (q2,1)=(q2,0,L)\n" +
        "δ (q2,0)=(q3,1,S)\n" +
        "δ (q2,%)=(q3,1,S)"
    },
    "duplicador-unario": {
      name: "Duplicador de cadena unaria",
      text:
        "###Duplicador de cadena unaria###\n" +
        "Q={q0,q1,q2,q3,q4,q5,q6,q7,q8,q9}\n" +
        "Σ={1}\n" +
        "T={1,X,#,%}\n" +
        "q0=q0\n" +
        "B=%\n" +
        "F={q9}\n" +
        "δ(q0,1)=(q1,X,R)\n" +
        "δ(q0,#)=(q5,%,L)\n" +
        "δ(q0,%)=(q9,%,S)\n" +
        "δ(q1,1)=(q1,1,R)\n" +
        "δ(q1,%)=(q2,#,R)\n" +
        "δ(q1,#)=(q3,#,R)\n" +
        "δ(q2,%)=(q4,1,L)\n" +
        "δ(q3,1)=(q3,1,R)\n" +
        "δ(q3,%)=(q4,1,L)\n" +
        "δ(q4,1)=(q4,1,L)\n" +
        "δ(q4,#)=(q4,#,L)\n" +
        "δ(q4,X)=(q0,X,R)\n" +
        "δ(q5,X)=(q5,1,L)\n" +
        "δ(q5,%)=(q6,%,R)\n" +
        "δ(q6,1)=(q6,1,R)\n" +
        "δ(q6,%)=(q7,1,R)\n" +
        "δ(q7,1)=(q7,1,R)\n" +
        "δ(q7,%)=(q8,%,L)\n" +
        "δ(q8,1)=(q9,%,S)"
    }
  };

  var STATUS_TEXT = {
    accepted: { label: "Aceptada", cls: "ok" },
    halted: { label: "Detenida (sin transición)", cls: "warn" },
    timeout: { label: "Límite de pasos alcanzado", cls: "warn" },
    running: { label: "En ejecución", cls: "idle" }
  };

  /* ---- referencias del DOM --------------------------------------------- */
  function el(id) { return document.getElementById(id); }

  var dom = {
    tabs: document.querySelectorAll(".tab"),
    panels: document.querySelectorAll(".tab-panel"),
    fileInput: el("fileInput"),
    dropZone: el("dropZone"),
    manualInput: el("manualInput"),
    validateBtn: el("validateBtn"),
    clearBtn: el("clearBtn"),
    messages: el("messages"),
    historyList: el("historyList"),
    clearHistoryBtn: el("clearHistoryBtn"),
    summary: el("summary"),
    diagram: el("diagram"),
    resetLayoutBtn: el("resetLayoutBtn"),
    downloadSvgBtn: el("downloadSvgBtn"),
    wordInput: el("wordInput"),
    runBtn: el("runBtn"),
    runBadge: el("runBadge"),
    statusBadge: el("statusBadge"),
    firstBtn: el("firstBtn"),
    prevBtn: el("prevBtn"),
    playBtn: el("playBtn"),
    nextBtn: el("nextBtn"),
    lastBtn: el("lastBtn"),
    speedRange: el("speedRange"),
    stepCounter: el("stepCounter"),
    currentState: el("currentState"),
    currentHead: el("currentHead"),
    tape: el("tape"),
    logBody: el("logTable").querySelector("tbody")
  };

  /* ---- estado ----------------------------------------------------------- */
  var state = {
    machine: null,
    engine: null,
    formalization: "",
    run: null,
    step: 0,
    timer: null,
    historyId: null
  };

  /* ---- utilidades ------------------------------------------------------- */
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function dispSym(sym, blank) {
    if (sym === blank && (sym === " " || /^\s+$/.test(sym))) return "\u25A1";
    if (sym === " " || sym === "" || sym == null) return "\u25A1";
    return sym;
  }

  function setBadge(node, text, kind) {
    node.textContent = text;
    node.setAttribute("data-state", kind);
  }

  /* ---- mensajes --------------------------------------------------------- */
  function showMessages(result) {
    var html = "";
    if (result.errors.length) {
      html += '<div class="msg msg-error"><strong>Errores de formato (' + result.errors.length + ')</strong><ul>';
      result.errors.forEach(function (e) {
        html += "<li>" + (e.line ? "<b>Línea " + e.line + ":</b> " : "") + esc(e.msg) + "</li>";
      });
      html += "</ul></div>";
    }
    if (result.warnings.length) {
      html += '<div class="msg msg-warn"><strong>Avisos (' + result.warnings.length + ')</strong><ul>';
      result.warnings.forEach(function (w) {
        html += "<li>" + (w.line ? "<b>Línea " + w.line + ":</b> " : "") + esc(w.msg) + "</li>";
      });
      html += "</ul></div>";
    }
    if (!result.errors.length && !result.warnings.length) {
      html += '<div class="msg msg-ok">Formalización válida y determinista.</div>';
    } else if (!result.errors.length) {
      html += '<div class="msg msg-ok">Formalización válida (revisa los avisos).</div>';
    }
    dom.messages.innerHTML = html;
  }

  /* ---- carga y validación ---------------------------------------------- */
  function loadText(text, opts) {
    opts = opts || {};
    state.formalization = text;
    var result = TMParser.parse(text);
    showMessages(result);

    if (!result.ok) {
      state.machine = null;
      state.engine = null;
      setBadge(dom.statusBadge, "Máquina no válida", "error");
      dom.summary.innerHTML = '<p class="placeholder">Corrige los errores para continuar.</p>';
      dom.diagram.innerHTML = '<p class="placeholder">No hay diagrama.</p>';
      resetRun();
      setInputsEnabled(false);
      dom.downloadSvgBtn.disabled = true;
      dom.resetLayoutBtn.disabled = true;
      return false;
    }

    state.machine = result.machine;
    state.engine = new TuringMachine(result.machine);
    setBadge(dom.statusBadge, "Máquina válida · " + result.machine.states.length + " estados", "ok");
    renderSummary(result.machine);
    TMDiagram.render(dom.diagram, result.machine, {});
    setInputsEnabled(true);
    dom.downloadSvgBtn.disabled = false;
    dom.resetLayoutBtn.disabled = false;
    resetRun();

    if (!opts.skipHistory) {
      saveToHistory(null);
    }
    return true;
  }

  function setInputsEnabled(enabled) {
    dom.wordInput.disabled = !enabled;
    dom.runBtn.disabled = !enabled;
  }

  function renderSummary(m) {
    function chips(label, values, blank) {
      var shown = values.map(function (v) { return dispSym(v, blank); }).join(", ");
      return (
        '<div class="summary-item"><span class="summary-key">' + label + "</span>" +
        '<span class="summary-val">' + esc(shown) + "</span></div>"
      );
    }
    var html =
      '<div class="summary-item"><span class="summary-key">Nombre</span><span class="summary-val">' + esc(m.comment) + "</span></div>" +
      chips("Q (" + m.states.length + ")", m.states) +
      chips("Σ (" + m.sigma.length + ")", m.sigma) +
      chips("T (" + m.tape.length + ")", m.tape, m.blank) +
      '<div class="summary-item"><span class="summary-key">q₀</span><span class="summary-val">' + esc(m.q0) + "</span></div>" +
      chips("F", m.finals.length ? m.finals : ["∅"]) +
      '<div class="summary-item"><span class="summary-key">B</span><span class="summary-val">' + esc(dispSym(m.blank, m.blank)) + "</span></div>" +
      '<div class="summary-item"><span class="summary-key">δ</span><span class="summary-val">' + m.transitions.length + " transiciones</span></div>";
    dom.summary.innerHTML = html;
  }

  /* ---- historial -------------------------------------------------------- */
  function saveToHistory(runInfo) {
    if (!state.machine) return;
    var rec = {
      id: state.historyId,
      name: state.machine.comment,
      formalization: state.formalization,
      states: state.machine.states.length,
      transitions: state.machine.transitions.length,
      word: runInfo ? runInfo.word : (state.runWord || ""),
      status: runInfo ? runInfo.status : (state.lastStatus || null),
      finalTape: runInfo ? runInfo.finalTape : (state.lastTape || null)
    };
    var saved = TMHistory.add(rec);
    state.historyId = saved.id;
    state.runWord = rec.word;
    state.lastStatus = rec.status;
    state.lastTape = rec.finalTape;
    renderHistory();
  }

  function renderHistory() {
    var items = TMHistory.list();
    if (!items.length) {
      dom.historyList.innerHTML = '<li class="history-empty muted">Aún no hay máquinas validadas.</li>';
      return;
    }
    dom.historyList.innerHTML = items.map(function (r) {
      var st = r.status ? STATUS_TEXT[r.status] : null;
      var badge = st ? '<span class="pill ' + st.cls + '">' + st.label + "</span>" : '<span class="pill idle">sin ejecutar</span>';
      var tape = r.finalTape ? '<div class="hist-tape">Cinta: <code>' + esc(r.finalTape) + "</code></div>" : "";
      return (
        '<li class="history-item" data-id="' + r.id + '">' +
        '<div class="hist-main">' +
        '<div class="hist-name">' + esc(r.name) + "</div>" +
        '<div class="hist-meta">' + r.states + " estados · " + r.transitions + " transiciones · " +
        new Date(r.createdAt).toLocaleString() + "</div>" +
        tape + "</div>" +
        '<div class="hist-side">' + badge +
        '<button class="btn btn-icon btn-tiny" data-del="' + r.id + '" title="Eliminar">✕</button>' +
        "</div></li>"
      );
    }).join("");
  }

  /* ---- ejecución -------------------------------------------------------- */
  function resetRun() {
    stopPlay();
    state.run = null;
    state.step = 0;
    dom.logBody.innerHTML = "";
    dom.tape.innerHTML = '<p class="placeholder">Ejecuta la máquina para ver la cinta.</p>';
    dom.currentState.textContent = "—";
    dom.currentHead.textContent = "—";
    dom.stepCounter.textContent = "Paso 0 / 0";
    setBadge(dom.runBadge, "Sin ejecución", "idle");
    setTransport(false);
  }

  function setTransport(enabled) {
    [dom.firstBtn, dom.prevBtn, dom.nextBtn, dom.lastBtn].forEach(function (b) { b.disabled = !enabled; });
    dom.playBtn.disabled = !enabled;
  }

  function execute() {
    if (!state.engine) return;
    var word = dom.wordInput.value.trim();

    var run = state.engine.run(word, { maxSteps: 2000 });
    if (run.invalidSymbols.length) {
      dom.messages.innerHTML =
        '<div class="msg msg-error"><strong>Palabra de entrada inválida</strong><ul><li>' +
        "Los símbolos " + run.invalidSymbols.map(function (s) { return '"' + esc(s) + '"'; }).join(", ") +
        " no pertenecen al alfabeto Σ = { " + state.machine.sigma.join(", ") + " }.</li></ul></div>";
      return;
    }

    state.run = run;
    state.step = 0;

    buildLog(run);
    setTransport(true);

    var st = STATUS_TEXT[run.status] || STATUS_TEXT.running;
    setBadge(dom.runBadge, st.label, st.cls);

    showStep(0);

    var finalSnap = run.steps[run.steps.length - 1];
    var finalTape = TMTapeUtil.toString(finalSnap.tape, run.blank);
    saveToHistory({ word: word, status: run.status, finalTape: finalTape });

    if (run.status === "accepted") {
      setBadge(dom.runBadge, "Aceptada · cinta final: " + (finalTape || "□"), "ok");
    } else if (run.status === "timeout") {
      setBadge(dom.runBadge, "Límite de pasos alcanzado", "warn");
    } else if (run.status === "halted") {
      setBadge(dom.runBadge, "Detenida · cinta final: " + (finalTape || "□"), "warn");
    }
  }

  function buildLog(run) {
    var blank = run.blank;
    var rows = run.steps.map(function (snap) {
      var a = snap.applied;
      var tapeStr = TMTapeUtil.toString(snap.tape, blank);
      return (
        '<tr data-step="' + snap.index + '">' +
        "<td>" + snap.index + "</td>" +
        "<td>" + esc(snap.state) + "</td>" +
        "<td>" + (a ? esc(dispSym(a.read, blank)) : "—") + "</td>" +
        "<td>" + (a ? esc(dispSym(a.write, blank)) : "—") + "</td>" +
        "<td>" + (a ? a.dir : "—") + "</td>" +
        "<td>" + snap.head + "</td>" +
        '<td class="tape-cell-str">' + (tapeStr ? esc(tapeStr) : "□") + "</td>" +
        "</tr>"
      );
    });
    dom.logBody.innerHTML = rows.join("");
  }

  function showStep(i) {
    var run = state.run;
    if (!run) return;
    i = Math.max(0, Math.min(i, run.steps.length - 1));
    state.step = i;
    var snap = run.steps[i];
    var blank = run.blank;

    dom.currentState.textContent = snap.state + (state.machine.finals.indexOf(snap.state) !== -1 ? " (final)" : "");
    dom.currentHead.textContent = snap.head;
    dom.stepCounter.textContent = "Paso " + i + " / " + (run.steps.length - 1);

    renderTape(snap, blank);

    // Resalta la fila del log
    var rows = dom.logBody.children;
    for (var r = 0; r < rows.length; r++) {
      rows[r].classList.toggle("is-current", r === i);
    }
    var cur = rows[i];
    if (cur && cur.scrollIntoView) {
      cur.scrollIntoView({ block: "nearest" });
    }

    // Redibuja el diagrama resaltando estado y transición activos
    var active = snap.applied
      ? { from: snap.applied.from, to: snap.applied.to, read: snap.applied.read }
      : null;
    TMDiagram.render(dom.diagram, state.machine, {
      activeState: snap.state,
      activeTransition: active
    });

    dom.prevBtn.disabled = i === 0;
    dom.firstBtn.disabled = i === 0;
    dom.nextBtn.disabled = i === run.steps.length - 1;
    dom.lastBtn.disabled = i === run.steps.length - 1;
  }

  function renderTape(snap, blank) {
    var range = TMTapeUtil.range(snap.tape, snap.head);
    var cells = "";
    for (var i = range.min; i <= range.max; i++) {
      var sym = TMTapeUtil.symbolAt(snap.tape, i);
      var isHead = i === snap.head;
      var show = dispSym(sym, blank);
      cells +=
        '<div class="cell' + (isHead ? " is-head" : "") + '">' +
        '<div class="cell-sym">' + esc(show) + "</div>" +
        '<div class="cell-idx">' + i + "</div>" +
        "</div>";
    }
    dom.tape.innerHTML = '<div class="tape-row">' + cells + "</div>";
  }

  /* ---- reproducción automática ----------------------------------------- */
  function play() {
    if (!state.run) return;
    if (state.step >= state.run.steps.length - 1) showStep(0);
    stopPlay();
    dom.playBtn.textContent = "⏸";
    state.timer = setInterval(function () {
      if (state.step >= state.run.steps.length - 1) {
        stopPlay();
        return;
      }
      showStep(state.step + 1);
    }, Number(dom.speedRange.value));
  }

  function stopPlay() {
    if (state.timer) {
      clearInterval(state.timer);
      state.timer = null;
    }
    dom.playBtn.textContent = "▶";
  }

  /* ---- descarga del diagrama ------------------------------------------- */
  function downloadSvg() {
    var svg = dom.diagram.querySelector("svg");
    if (!svg) return;
    var data = new XMLSerializer().serializeToString(svg);
    var blob = new Blob([data], { type: "image/svg+xml;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = (state.machine ? state.machine.comment.replace(/[^\w\-]+/g, "_") : "maquina") + ".svg";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /* ---- eventos ---------------------------------------------------------- */
  function bindTabs() {
    dom.tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        var name = tab.getAttribute("data-tab");
        dom.tabs.forEach(function (t) { t.classList.toggle("is-active", t === tab); });
        dom.panels.forEach(function (p) {
          p.classList.toggle("is-active", p.getAttribute("data-panel") === name);
        });
      });
    });
  }

  function readFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (e) {
      dom.manualInput.value = e.target.result;
      // Cambia a la pestaña manual para que se vea el contenido cargado
      dom.tabs.forEach(function (t) { t.classList.toggle("is-active", t.getAttribute("data-tab") === "manual"); });
      dom.panels.forEach(function (p) { p.classList.toggle("is-active", p.getAttribute("data-panel") === "manual"); });
      loadText(e.target.result);
    };
    reader.onerror = function () {
      dom.messages.innerHTML = '<div class="msg msg-error">No se pudo leer el archivo.</div>';
    };
    reader.readAsText(file, "UTF-8");
  }

  function bindFile() {
    dom.fileInput.addEventListener("change", function (e) {
      readFile(e.target.files[0]);
    });
    ["dragenter", "dragover"].forEach(function (ev) {
      dom.dropZone.addEventListener(ev, function (e) {
        e.preventDefault();
        dom.dropZone.classList.add("is-drag");
      });
    });
    ["dragleave", "drop"].forEach(function (ev) {
      dom.dropZone.addEventListener(ev, function (e) {
        e.preventDefault();
        dom.dropZone.classList.remove("is-drag");
      });
    });
    dom.dropZone.addEventListener("drop", function (e) {
      if (e.dataTransfer && e.dataTransfer.files.length) readFile(e.dataTransfer.files[0]);
    });
  }

  function bindActions() {
    dom.validateBtn.addEventListener("click", function () {
      loadText(dom.manualInput.value);
    });

    dom.clearBtn.addEventListener("click", function () {
      dom.manualInput.value = "";
      dom.fileInput.value = "";
      dom.messages.innerHTML = "";
      state.machine = null;
      state.engine = null;
      state.historyId = null;
      setBadge(dom.statusBadge, "Sin máquina cargada", "idle");
      dom.summary.innerHTML = "";
      dom.diagram.innerHTML = '<p class="placeholder">Carga una máquina válida para ver el diagrama.</p>';
      dom.downloadSvgBtn.disabled = true;
      dom.resetLayoutBtn.disabled = true;
      TMDiagram.resetLayout();
      setInputsEnabled(false);
      resetRun();
    });

    document.querySelectorAll("[data-example]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var ex = EXAMPLES[btn.getAttribute("data-example")];
        if (!ex) return;
        dom.manualInput.value = ex.text;
        dom.tabs.forEach(function (t) { t.classList.toggle("is-active", t.getAttribute("data-tab") === "manual"); });
        dom.panels.forEach(function (p) { p.classList.toggle("is-active", p.getAttribute("data-panel") === "manual"); });
        loadText(ex.text);
      });
    });

    dom.runBtn.addEventListener("click", execute);
    dom.wordInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") execute();
    });

    dom.firstBtn.addEventListener("click", function () { stopPlay(); showStep(0); });
    dom.prevBtn.addEventListener("click", function () { stopPlay(); showStep(state.step - 1); });
    dom.nextBtn.addEventListener("click", function () { stopPlay(); showStep(state.step + 1); });
    dom.lastBtn.addEventListener("click", function () { stopPlay(); if (state.run) showStep(state.run.steps.length - 1); });
    dom.playBtn.addEventListener("click", function () {
      if (state.timer) stopPlay(); else play();
    });

    dom.downloadSvgBtn.addEventListener("click", downloadSvg);

    dom.resetLayoutBtn.addEventListener("click", function () {
      if (!state.machine) return;
      TMDiagram.resetLayout();
      if (state.run) showStep(state.step);
      else TMDiagram.render(dom.diagram, state.machine, {});
    });

    dom.clearHistoryBtn.addEventListener("click", function () {
      TMHistory.clear();
      state.historyId = null;
      renderHistory();
    });

    dom.historyList.addEventListener("click", function (e) {
      var delBtn = e.target.closest("[data-del]");
      if (delBtn) {
        TMHistory.remove(delBtn.getAttribute("data-del"));
        if (state.historyId === delBtn.getAttribute("data-del")) state.historyId = null;
        renderHistory();
        return;
      }
      var item = e.target.closest(".history-item");
      if (!item) return;
      var rec = TMHistory.get(item.getAttribute("data-id"));
      if (!rec) return;
      state.historyId = rec.id;
      dom.manualInput.value = rec.formalization;
      dom.tabs.forEach(function (t) { t.classList.toggle("is-active", t.getAttribute("data-tab") === "manual"); });
      dom.panels.forEach(function (p) { p.classList.toggle("is-active", p.getAttribute("data-panel") === "manual"); });
      var ok = loadText(rec.formalization, { skipHistory: true });
      if (ok && rec.word) {
        dom.wordInput.value = rec.word;
        execute();
        if (state.run) showStep(state.run.steps.length - 1);
      }
    });

    document.addEventListener("keydown", function (e) {
      if (!state.run) return;
      var tag = (e.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea") return;
      if (e.key === "ArrowRight") { stopPlay(); showStep(state.step + 1); }
      else if (e.key === "ArrowLeft") { stopPlay(); showStep(state.step - 1); }
      else if (e.key === " ") { e.preventDefault(); if (state.timer) stopPlay(); else play(); }
    });
  }

  /* ---- arranque --------------------------------------------------------- */
  function init() {
    bindTabs();
    bindFile();
    bindActions();
    renderHistory();
    // Carga el ejemplo de complemento a 2 al abrir
    dom.manualInput.value = EXAMPLES["complemento-a2"].text;
    loadText(EXAMPLES["complemento-a2"].text);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
