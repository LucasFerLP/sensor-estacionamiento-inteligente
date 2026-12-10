// ============================================================
// Sensor de Estacionamiento Inteligente — Lógica del panel web
// Lee las lecturas de Supabase y dibuja lectura actual,
// estadísticas, gráfico, conteo por zona e historial.
// La URL y la clave se configuran en config.js.
// ============================================================

(() => {
  const CFG = window.CONFIG || {};
  const DEMO = !CFG.SUPABASE_URL || !CFG.SUPABASE_KEY;
  const URL_API = DEMO ? "" : CFG.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/lecturas";
  const CADA_MS = CFG.ACTUALIZAR_CADA_MS || 3000;

  // ── Zonas: mismos nombres y límites que el Arduino ─────────
  const ZONAS = {
    LIBRE:            { nombre: "Libre",            rango: "> 20 cm",  color: "var(--z-libre)",   led: 0 },
    PRECAUCION_LEVE:  { nombre: "Precaución leve",  rango: "15–20 cm", color: "var(--z-prec)",    led: 1 },
    PRECAUCION_MEDIA: { nombre: "Precaución media", rango: "8–15 cm",  color: "var(--z-prec)",    led: 1 },
    PELIGRO:          { nombre: "Peligro",          rango: "4–8 cm",   color: "var(--z-peligro)", led: 2 },
    PELIGRO_MAXIMO:   { nombre: "Peligro máximo",   rango: "< 4 cm",   color: "var(--z-max)",     led: 2 },
  };
  const LED_COLOR = ["var(--z-libre)", "var(--z-prec)", "var(--z-max)"];
  const LIMITES = [4, 8, 15, 20];
  const esPeligro = z => z === "PELIGRO" || z === "PELIGRO_MAXIMO";

  const $ = id => document.getElementById(id);
  const fmt = (n, d = 1) => n.toLocaleString("es-AR", { minimumFractionDigits: d, maximumFractionDigits: d });
  const fmtHora = d => d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  const fmtFecha = d => d.toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

  // Etiqueta de zona: marcador cuadrado del color del LED + nombre (nunca solo color)
  function badge(zona) {
    const z = ZONAS[zona] || { nombre: zona, color: "var(--rule)" };
    const el = document.createElement("span");
    el.className = "badge" + (zona === "PELIGRO_MAXIMO" ? " max" : "");
    const i = document.createElement("i"); i.style.setProperty("--c", z.color);
    el.append(i, document.createTextNode(z.nombre));
    return el;
  }

  // ── Estado ────────────────────────────────────────────────
  let periodoMin = 60, escala = "auto", datos = [], ultima = null, cargando = false;

  // ── Datos ─────────────────────────────────────────────────
  async function api(query) {
    // La clave "anon" clásica (JWT, empieza con "eyJ") va también en
    // Authorization; la nueva "sb_publishable_..." solo en apikey.
    const headers = { apikey: CFG.SUPABASE_KEY };
    if (CFG.SUPABASE_KEY.startsWith("eyJ")) headers.Authorization = "Bearer " + CFG.SUPABASE_KEY;
    const r = await fetch(URL_API + "?" + query, { headers });
    if (!r.ok) throw new Error("Supabase respondió " + r.status + ": " + (await r.text()).slice(0, 160));
    return r.json();
  }

  async function cargar() {
    if (cargando) return;
    cargando = true;
    $("app").classList.add("loading");
    try {
      if (DEMO) {
        ({ datos, ultima } = demo());
      } else {
        const desde = new Date(Date.now() - periodoMin * 60000).toISOString();
        const [filas, ult] = await Promise.all([
          api("select=creado_en,distancia_cm,zona&creado_en=gte." + encodeURIComponent(desde) + "&order=creado_en.asc&limit=10000"),
          api("select=creado_en,distancia_cm,zona&order=creado_en.desc&limit=1"),
        ]);
        datos = filas.map(f => ({ t: new Date(f.creado_en), d: +f.distancia_cm, z: f.zona }));
        ultima = ult[0] ? { t: new Date(ult[0].creado_en), d: +ult[0].distancia_cm, z: ult[0].zona } : null;
        $("banner").hidden = true;
      }
      render();
    } catch (e) {
      const b = $("banner");
      b.hidden = false; b.className = "banner mono err";
      b.textContent = "[ ERROR ] No se pudieron leer los datos. " + e.message;
    } finally {
      cargando = false;
      $("app").classList.remove("loading");
    }
  }

  // Datos de demostración (solo si config.js está vacío). Simulados.
  let demoBase = null;
  function demo() {
    if (!demoBase) {
      demoBase = [];
      const fin = Date.now(); let t = fin - 3600e3;
      while (t < fin) {
        // maniobras simuladas: el auto se acerca y se aleja
        const fase = (t / 1000) % 300, x = fase < 150 ? 120 - fase * 0.82 : 120 - (300 - fase) * 0.82;
        const d = Math.max(2.2, x + (Math.random() - .5) * 2);
        demoBase.push({ t: new Date(t), d, z: zonaDe(d) });
        t += 5000 + Math.random() * 4000;
      }
    }
    const desde = Date.now() - periodoMin * 60000;
    const datos = demoBase.filter(f => +f.t >= desde);
    return { datos, ultima: demoBase[demoBase.length - 1] };
  }
  function zonaDe(d) { return d > 20 ? "LIBRE" : d > 15 ? "PRECAUCION_LEVE" : d > 8 ? "PRECAUCION_MEDIA" : d > 4 ? "PELIGRO" : "PELIGRO_MAXIMO"; }

  // ── Render ────────────────────────────────────────────────
  function render() {
    renderActual(); renderStats(); renderChart(); renderBarras(); renderTabla();
  }

  function renderActual() {
    const live = $("live"), seg = ultima ? (Date.now() - ultima.t) / 1000 : Infinity;
    const enVivo = seg < 30;
    live.classList.toggle("on", enVivo);
    $("liveText").textContent = DEMO ? "DEMO · DATOS SIMULADOS"
      : !ultima ? "SIN LECTURAS"
      : enVivo ? "EN VIVO · c/" + CADA_MS / 1000 + " S"
      : "SIN DATOS NUEVOS · ¿PUENTE ACTIVO?";
    if (DEMO) {
      const b = $("banner"); b.hidden = false; b.className = "banner mono";
      b.textContent = "[ MODO DEMOSTRACIÓN ] Los datos son SIMULADOS. Completá web/config.js con la URL y la clave de Supabase para ver las lecturas reales.";
    }
    $("nowNum").textContent = ultima ? fmt(ultima.d) : "—";
    $("nowZona").replaceChildren(ultima ? badge(ultima.z) : "");
    $("nowWhen").textContent = ultima ? fmtFecha(ultima.t) : "";
    const led = ultima && ZONAS[ultima.z] ? ZONAS[ultima.z].led : -1;
    [...$("semaforo").children].forEach((s, i) => {
      s.classList.toggle("on", i === led); s.style.setProperty("--c", LED_COLOR[i]);
    });
  }

  function renderStats() {
    $("stTotal").textContent = datos.length.toLocaleString("es-AR");
    let alertas = 0;
    datos.forEach((f, i) => { if (esPeligro(f.z) && (i === 0 || !esPeligro(datos[i - 1].z))) alertas++; });
    $("stAlertas").textContent = alertas;
    if (datos.length) {
      const min = datos.reduce((a, b) => (b.d < a.d ? b : a));
      $("stMin").replaceChildren(fmt(min.d));
      const s = document.createElement("small"); s.textContent = "CM"; $("stMin").append(s);
      $("stMinFoot").textContent = "a las " + fmtHora(min.t);
    } else { $("stMin").textContent = "—"; $("stMinFoot").textContent = "en el período"; }
  }

  // Gráfico de línea en SVG con crosshair y tooltip
  function renderChart() {
    const box = $("chart");
    box.replaceChildren();
    if (datos.length < 2) {
      const e = document.createElement("div"); e.className = "empty mono";
      e.textContent = datos.length ? "[ Hace falta más de una lectura para dibujar el gráfico ]" : "[ Sin lecturas en este período ]";
      box.append(e); return;
    }
    const W = box.clientWidth || 700, H = 300, m = { t: 12, r: 46, b: 26, l: 40 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const t0 = +datos[0].t, t1 = +datos[datos.length - 1].t;
    const maxD = Math.max(...datos.map(f => f.d));
    const yMax = escala === "30" ? 30 : niceMax(Math.max(maxD, 25));
    const x = t => m.l + ((t - t0) / Math.max(1, t1 - t0)) * iw;
    const y = d => m.t + ih - (Math.min(d, yMax) / yMax) * ih;
    const NS = "http://www.w3.org/2000/svg";
    const el = (n, a, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); (p || svg).append(e); return e; };
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Distancia medida en el tiempo" }, box);

    // grilla + eje Y
    const paso = yMax <= 30 ? 5 : yMax / 5;
    for (let v = 0; v <= yMax + 1e-6; v += paso) {
      el("line", { x1: m.l, x2: m.l + iw, y1: y(v), y2: y(v), stroke: v === 0 ? "var(--ink)" : "var(--rule)", "stroke-width": v === 0 ? 1.5 : 1 });
      el("text", { x: m.l - 8, y: y(v) + 3, "text-anchor": "end" }).textContent = fmt(v, 0);
    }
    // límites de zona
    let ultimaEtiqueta = Infinity;   // evita que las etiquetas se pisen
    LIMITES.forEach(v => {
      if (v >= yMax) return;
      el("line", { x1: m.l, x2: m.l + iw, y1: y(v), y2: y(v), stroke: "var(--ink)", "stroke-width": 1, "stroke-dasharray": "2 4", opacity: .5 });
      if (ultimaEtiqueta - y(v) < 13) return;
      el("text", { x: m.l + iw + 6, y: y(v) + 3 }).textContent = v + " CM";
      ultimaEtiqueta = y(v);
    });
    // eje X
    const largo = t1 - t0 > 20 * 3600e3, corto = t1 - t0 < 10 * 60e3;
    for (let i = 0; i <= 4; i++) {
      const t = t0 + (t1 - t0) * i / 4;
      el("line", { x1: x(t), x2: x(t), y1: m.t + ih, y2: m.t + ih + 5, stroke: "var(--ink)", "stroke-width": 1 });
      el("text", { x: x(t), y: H - 4, "text-anchor": i === 0 ? "start" : i === 4 ? "end" : "middle" })
        .textContent = largo ? new Date(t).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
                             : new Date(t).toLocaleTimeString("es-AR", corto ? { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false } : { hour: "2-digit", minute: "2-digit", hour12: false });
    }
    // línea (se corta si hay un hueco de más de 60 s: el puente estuvo apagado)
    let dPath = "";
    datos.forEach((f, i) => {
      const corte = i === 0 || f.t - datos[i - 1].t > 60000;
      dPath += (corte ? "M" : "L") + x(+f.t).toFixed(1) + " " + y(f.d).toFixed(1);
    });
    el("path", { d: dPath, fill: "none", stroke: "var(--ink)", "stroke-width": 1.75, "stroke-linejoin": "miter" });

    if (escala === "30" && maxD > 30) $("chartNote").textContent = "Escala 0–30 cm: las lecturas mayores a 30 cm se ven en el borde superior.";
    else $("chartNote").textContent = "Líneas punteadas: límites de zona (4, 8, 15 y 20 cm).";

    // crosshair + tooltip
    const cross = el("line", { y1: m.t, y2: m.t + ih, stroke: "var(--accent)", "stroke-width": 1, visibility: "hidden" });
    const dot = el("rect", { width: 9, height: 9, fill: "var(--accent)", stroke: "var(--paper)", "stroke-width": 2, visibility: "hidden" });
    const hit = el("rect", { x: m.l, y: m.t, width: iw, height: ih, fill: "transparent", tabindex: 0 });
    const tip = document.createElement("div"); tip.className = "tip mono"; tip.hidden = true; box.append(tip);
    let idx = datos.length - 1;
    function mostrar(i) {
      idx = Math.max(0, Math.min(datos.length - 1, i));
      const f = datos[idx], px = x(+f.t), py = y(f.d);
      cross.setAttribute("x1", px); cross.setAttribute("x2", px); cross.setAttribute("visibility", "visible");
      dot.setAttribute("x", px - 4.5); dot.setAttribute("y", py - 4.5); dot.setAttribute("visibility", "visible");
      const k = box.clientWidth / W;
      tip.hidden = false; tip.style.left = Math.min(Math.max(px * k, 90), box.clientWidth - 90) + "px"; tip.style.top = (py * k - 14) + "px";
      const b = document.createElement("b"); b.textContent = fmt(f.d, 2) + " CM";
      const t = document.createElement("div"); t.className = "t"; t.textContent = fmtFecha(f.t);
      tip.replaceChildren(b, badge(f.z), t);
    }
    function ocultar() { tip.hidden = true; cross.setAttribute("visibility", "hidden"); dot.setAttribute("visibility", "hidden"); }
    hit.addEventListener("pointermove", ev => {
      const r = svg.getBoundingClientRect(), tx = t0 + ((ev.clientX - r.left) * (W / r.width) - m.l) / iw * (t1 - t0);
      let lo = 0, hi = datos.length - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; (+datos[mid].t < tx ? (lo = mid) : (hi = mid)); }
      mostrar(Math.abs(+datos[lo].t - tx) < Math.abs(+datos[hi].t - tx) ? lo : hi);
    });
    hit.addEventListener("pointerleave", ocultar);
    hit.addEventListener("focus", () => mostrar(idx));
    hit.addEventListener("blur", ocultar);
    hit.addEventListener("keydown", e => { if (e.key === "ArrowLeft") mostrar(idx - 1); if (e.key === "ArrowRight") mostrar(idx + 1); });
  }
  function niceMax(v) { const p = Math.pow(10, Math.floor(Math.log10(v))); for (const s of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (s * p >= v) return s * p; return 10 * p; }

  function renderBarras() {
    const cont = {}; Object.keys(ZONAS).forEach(z => (cont[z] = 0));
    datos.forEach(f => { if (f.z in cont) cont[f.z]++; });
    const max = Math.max(1, ...Object.values(cont)), total = datos.length || 1;
    $("bars").replaceChildren(...Object.keys(ZONAS).map(z => {
      const div = document.createElement("div"); div.className = "bar";
      const top = document.createElement("div"); top.className = "top";
      const a = document.createElement("span"); a.append(badge(z));
      const r = document.createElement("span"); r.className = "rng"; r.textContent = ZONAS[z].rango; a.append(r);
      const b = document.createElement("span"); b.className = "val"; b.textContent = cont[z] + " · " + Math.round(cont[z] / total * 100) + "%";
      top.append(a, b);
      const tr = document.createElement("div"); tr.className = "track";
      const fi = document.createElement("div"); fi.className = "fill"; fi.style.setProperty("--c", ZONAS[z].color);
      fi.style.width = (cont[z] / max * 100) + "%";
      tr.append(fi); div.append(top, tr); return div;
    }));
  }

  function renderTabla() {
    const filas = datos.slice(-100).reverse();
    if (!filas.length) {
      const tr = document.createElement("tr"), td = document.createElement("td");
      td.colSpan = 4; td.className = "empty"; td.style.padding = "24px"; td.textContent = "[ Sin lecturas en este período ]";
      tr.append(td); $("tbody").replaceChildren(tr); return;
    }
    $("tbody").replaceChildren(...filas.map((f, i) => {
      const tr = document.createElement("tr");
      const n = document.createElement("td"); n.className = "n"; n.textContent = String(datos.length - i).padStart(3, "0");
      const a = document.createElement("td"); a.textContent = fmtFecha(f.t);
      const b = document.createElement("td"); b.className = "r"; b.textContent = fmt(f.d, 2) + " cm";
      const c = document.createElement("td"); c.append(badge(f.z));
      tr.append(n, a, b, c); return tr;
    }));
  }

  // ── Filtros ───────────────────────────────────────────────
  function grupo(id, fn) {
    $(id).addEventListener("click", e => {
      const btn = e.target.closest("button"); if (!btn) return;
      [...$(id).children].forEach(b => b.setAttribute("aria-pressed", b === btn));
      fn(btn);
    });
  }
  grupo("periodo", b => { periodoMin = +b.dataset.min; cargar(); });
  grupo("escala", b => { escala = b.dataset.esc; renderChart(); });

  // Período y escala iniciales desde el link, ej: index.html?periodo=15&escala=30
  const qs = new URLSearchParams(location.search);
  [["periodo", "min"], ["escala", "esc"]].forEach(([id, attr]) => {
    const btn = [...$(id).children].find(b => b.dataset[attr] === qs.get(id));
    if (!btn) return;
    [...$(id).children].forEach(b => b.setAttribute("aria-pressed", b === btn));
    if (id === "periodo") periodoMin = +btn.dataset.min; else escala = btn.dataset.esc;
  });
  let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(renderChart, 120); });

  cargar();
  setInterval(cargar, CADA_MS);
})();
