/* =========================================================================
 * parser.js
 * Lee y valida la descripción formal de una Máquina de Turing:
 *   M = (Q, Σ, T, δ, q0, B, F)
 * Expone window.TMParser.parse(text) -> resultado estructurado.
 * ========================================================================= */
(function (global) {
  "use strict";

  /* ---- utilidades ------------------------------------------------------ */

  // Variantes de "blanco" que el usuario podría escribir en la cinta.
  var BLANK_GLYPHS = ["\u25A1", "\u25A2", "\u2423", "\u2422", "\u2B1C", "\u2610", "\u00A0", "\\_"];

  function isBlankGlyph(sym) {
    if (!sym) return true;
    if (BLANK_GLYPHS.indexOf(sym) !== -1) return true;
    return /^\s+$/.test(sym); // sólo espacios
  }

  // Normaliza el nombre de un estado / símbolo quitando espacios.
  function clean(tok) {
    return String(tok == null ? "" : tok).replace(/[\s]+/g, "");
  }

  // Divide un conjunto "{q0, q1 , q2}" -> ["q0","q1","q2"]
  function parseSet(body) {
    var inner = body.replace(/[{}]/g, "");
    if (inner.trim() === "") return [];
    return inner
      .split(",")
      .map(function (t) { return clean(t); })
      .filter(function (t) { return t.length > 0; });
  }

  // Clave semántica de la parte izquierda de una asignación.
  function classifyKey(left) {
    var l = clean(left).toLowerCase();
    l = l.replace(/[${}]/g, "");
    switch (l) {
      case "q": case "estados": case "estado":
        return "states";
      case "\u03c3": case "s": case "sigma": case "\u2211": case "alfabeto":
      case "alfabetoentrada": case "alfabetodeentrada":
        return "sigma";
      case "t": case "\u03c4": case "tau": case "gamma": case "\u03b3":
      case "alfabetocinta": case "cinta": case "simboloscinta":
        return "tape";
      case "q0": case "inicial": case "estadoinicial": case "inicio":
        return "q0";
      case "b": case "blanco": case "blank":
        return "blank";
      case "f": case "finales": case "estadosfinales": case "final":
        return "finals";
      default:
        return null;
    }
  }

  var DIR_MAP = {
    r: "R", d: "R", ">": "R", "\u2192": "R", derecha: "R",
    l: "L", i: "L", "<": "L", "\u2190": "L", izquierda: "L",
    s: "S", n: "S", ".": "S", "\u2022": "S", quieto: "S", stay: "S"
  };

  // Detecta una línea de transición δ(q,x)=(p,y,D)
  var TRANS_RE = /^\s*(?:\u03b4|\u0394|delta|d)\s*\(\s*([^,()]+?)\s*,\s*([^,()]*?)\s*\)\s*(?:=|:|->|\u2192|=>|\u21d2)\s*\(\s*([^,()]+?)\s*,\s*([^,()]*?)\s*,\s*([^,()\s]+?)\s*\)\s*$/i;

  // Variante cuando el símbolo leído/escrito es un paréntesis literal,
  // por ejemplo δ(q0,()=(q1,(,R) o δ(q0,))=(q1,x,L).
  var TRANS_PAREN_RE = /^\s*(?:\u03b4|\u0394|delta|d)\s*\(\s*([^,()]+?)\s*,\s*(\(|\))\s*\)\s*(?:=|:|->|\u2192|=>|\u21d2)\s*\(\s*([^,()]+?)\s*,\s*(\(|\)|[^,()\s]+?)\s*,\s*([^,()\s]+?)\s*\)\s*$/i;

  /* ---- parser principal ------------------------------------------------ */

  function parse(text) {
    var result = {
      ok: false,
      machine: null,
      errors: [],
      warnings: []
    };

    function err(line, msg) { result.errors.push({ line: line, msg: msg }); }
    function warn(line, msg) { result.warnings.push({ line: line, msg: msg }); }

    if (text == null || String(text).trim() === "") {
      err(null, "La entrada está vacía. Proporciona una formalización M=(Q,Σ,T,δ,q0,B,F).");
      return result;
    }

    // Quita el BOM si el archivo se guardó como "UTF-8 con BOM".
    var lines = String(text).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");

    var states = null, sigma = null, tape = null, finals = null;
    var q0 = null, blank = null, blankSet = false;
    var transitions = [];
    var transitionsByRead = {}; // para detectar no determinismo
    var comment = null;

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i];
      var line = raw.trim();
      var ln = i + 1;
      if (line === "") continue;

      // Comentarios / títulos: "### texto ###" o "# texto"
      if (/^#{1,}/.test(line)) {
        if (comment === null) {
          comment = line.replace(/#/g, "").trim();
        }
        continue;
      }
      // Separadores decorativos
      if (/^[-=_*~]{3,}$/.test(line)) continue;

      // ¿Es una transición?
      var tmatch = TRANS_RE.exec(line) || TRANS_PAREN_RE.exec(line);
      if (tmatch) {
        var from = clean(tmatch[1]);
        var readRaw = tmatch[2];
        var to = clean(tmatch[3]);
        var writeRaw = tmatch[4];
        var dirRaw = clean(tmatch[5]);

        if (!from || !to) {
          err(ln, "Transición incompleta: \"" + line + "\".");
          continue;
        }

        var dir = DIR_MAP[dirRaw.toLowerCase()] || DIR_MAP[dirRaw] || null;
        if (!dir) {
          err(ln, "Dirección inválida \"" + dirRaw + "\" en \"" + line + "\". Usa R (derecha), L (izquierda) o S (quieto).");
          continue;
        }

        transitions.push({
          from: from,
          read: readRaw,       // sin limpiar: puede ser el blanco (vacío/espacios)
          to: to,
          write: writeRaw,
          dir: dir,
          line: ln,
          raw: line
        });
        continue;
      }

      // ¿Empieza con δ pero no hizo match? -> error de formato
      if (/^\s*(?:\u03b4|\u0394|delta|d)\s*\(/i.test(line)) {
        err(ln, "No se pudo interpretar la transición: \"" + line + "\". Formato esperado: δ(q,x)=(p,y,D).");
        continue;
      }

      // ¿Es una asignación sección=valor?
      var eq = line.indexOf("=");
      if (eq !== -1) {
        var left = line.slice(0, eq);
        var right = line.slice(eq + 1).trim();
        var key = classifyKey(left);

        if (key === "states") {
          states = parseSet(right);
          if (states.length === 0) err(ln, "El conjunto de estados Q está vacío.");
        } else if (key === "sigma") {
          sigma = parseSet(right);
        } else if (key === "tape") {
          tape = parseSet(right);
        } else if (key === "finals") {
          finals = parseSet(right);
        } else if (key === "q0") {
          q0 = clean(right);
          if (!q0) err(ln, "El estado inicial no tiene valor.");
        } else if (key === "blank") {
          if (right === "") {
            blank = " ";
          } else if (isBlankGlyph(right)) {
            blank = " ";
          } else {
            blank = clean(right) || " ";
          }
          blankSet = true;
        } else if (/^\s*M\b/i.test(left) || /^m\s*=/i.test(line)) {
          // Línea "M=(Q,Σ,T,δ,q0,B,F)" -> se ignora
        } else {
          warn(ln, "Se ignoró la línea no reconocida: \"" + line + "\".");
        }
        continue;
      }

      warn(ln, "Se ignoró la línea no reconocida: \"" + line + "\".");
    }

    /* ---- validaciones estructurales ----------------------------------- */

    if (states === null) err(null, "Falta el conjunto de estados Q={...}.");
    if (sigma === null) err(null, "Falta el alfabeto de entrada Σ={...}.");
    if (tape === null) err(null, "Falta el alfabeto de cinta T={...}.");
    if (finals === null) err(null, "Falta el conjunto de estados finales F={...}.");
    if (q0 === null) err(null, "Falta el estado inicial (q0=...).");
    if (!blankSet) err(null, "Falta el símbolo blanco (B=...).");

    // Si hay errores estructurales, no seguimos.
    if (result.errors.length > 0) return result;

    // 1) Q no vacío y sin duplicados
    states = states.filter(function (s, idx) { return states.indexOf(s) === idx; });
    if (states.length === 0) {
      err(null, "El conjunto de estados Q está vacío.");
      return result;
    }

    // 2) q0 ∈ Q
    if (states.indexOf(q0) === -1) {
      err(null, "El estado inicial \"" + q0 + "\" no pertenece a Q={ " + states.join(", ") + " }.");
    }

    // 3) F ⊆ Q
    finals.forEach(function (f) {
      if (states.indexOf(f) === -1) {
        err(null, "El estado final \"" + f + "\" no pertenece a Q.");
      }
    });

    // 4) B ∈ T (si no, se agrega con aviso)
    var tapeSet = tape.slice();
    if (tapeSet.indexOf(blank) === -1) {
      warn(null, "El símbolo blanco B=\"" + displaySym(blank, blank) + "\" no aparece en T; se agregó automáticamente al alfabeto de cinta.");
      tapeSet.push(blank);
    }

    // 5) Σ ⊆ T
    sigma.forEach(function (s) {
      if (tapeSet.indexOf(s) === -1) {
        warn(null, "El símbolo de entrada \"" + s + "\" de Σ no está en T; se agregó a T automáticamente.");
        tapeSet.push(s);
      }
    });

    // 6) B ∉ Σ (aviso)
    if (sigma.indexOf(blank) !== -1) {
      warn(null, "El símbolo blanco B también forma parte de Σ; revisa la definición.");
    }

    // 7) Transiciones: normaliza símbolos y valida pertenencia a Q y T
    var cleaned = [];
    transitions.forEach(function (t) {
      var read = isBlankGlyph(t.read) ? blank : clean(t.read);
      var write = isBlankGlyph(t.write) ? blank : clean(t.write);

      if (read === "") read = blank;
      if (write === "") write = blank;

      // estados
      if (states.indexOf(t.from) === -1) {
        warn(t.line, "El estado \"" + t.from + "\" usado en δ no está en Q; se agregó a Q.");
        states.push(t.from);
      }
      if (states.indexOf(t.to) === -1) {
        warn(t.line, "El estado \"" + t.to + "\" usado en δ no está en Q; se agregó a Q.");
        states.push(t.to);
      }

      // símbolos
      if (tapeSet.indexOf(read) === -1) {
        warn(t.line, "El símbolo leído \"" + displaySym(read, blank) + "\" no está en T; se agregó a T.");
        tapeSet.push(read);
      }
      if (tapeSet.indexOf(write) === -1) {
        warn(t.line, "El símbolo escrito \"" + displaySym(write, blank) + "\" no está en T; se agregó a T.");
        tapeSet.push(write);
      }

      cleaned.push({
        from: t.from, to: t.to,
        read: read, write: write, dir: t.dir,
        line: t.line, raw: t.raw
      });
    });

    if (cleaned.length === 0) {
      err(null, "No se encontró ninguna transición δ(q,x)=(p,y,D).");
      return result;
    }

    // 8) Determinismo: una sola transición por (estado, símbolo leído)
    cleaned.forEach(function (t) {
      var k = t.from + "\u0000" + t.read;
      if (transitionsByRead[k]) {
        err(t.line, "No determinismo: existen dos transiciones para (" + t.from + ", " +
          displaySym(t.read, blank) + "). Una MT de una cinta debe ser determinista.");
      } else {
        transitionsByRead[k] = t;
      }
    });

    if (result.errors.length > 0) return result;

    // 9) Estados alcanzables (informativo)
    var machine = {
      comment: comment || "Máquina de Turing",
      states: states,
      sigma: sigma.filter(function (s, idx) { return sigma.indexOf(s) === idx; }),
      tape: tapeSet,
      q0: q0,
      blank: blank,
      finals: finals.filter(function (f, idx) { return finals.indexOf(f) === idx; }),
      transitions: cleaned
    };

    result.ok = true;
    result.machine = machine;
    return result;
  }

  /* ---- representación del blanco para mensajes ------------------------- */
  function displaySym(sym, blank) {
    if (sym === blank) {
      if (sym === " " || /^\s+$/.test(sym)) return "\u25A1";
    }
    return sym;
  }

  global.TMParser = {
    parse: parse,
    displaySym: displaySym,
    isBlankGlyph: isBlankGlyph
  };
})(window);
