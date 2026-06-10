const COLORS = {
  Transit: "#69d2e7",
  "Radial Velocity": "#ff8a68",
  Microlensing: "#d6f36a",
  Imaging: "#bd8cff",
  Other: "#9da9b9",
};

const GROUP_LABELS = {
  Transit: "Tránsito",
  "Radial Velocity": "Velocidad radial",
  Microlensing: "Microlente",
  Imaging: "Imagen directa",
  Other: "Otros métodos",
};

const TOP_METHODS = ["Transit", "Radial Velocity", "Microlensing", "Imaging"];
const groupMethod = (method) => (TOP_METHODS.includes(method) ? method : "Other");
const formatInt = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });
const formatDecimal = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });

const state = {
  groups: new Set(Object.keys(COLORS)),
  yearMin: 1992,
  yearMax: 2026,
  radiusMin: 0.8,
  radiusMax: 1.5,
  fluxMin: 0.25,
  fluxMax: 2,
};

let planets = [];
let meta = {};
let scatterPoints = [];
let earthPoints = [];

const $ = (selector) => document.querySelector(selector);
const svgNS = "http://www.w3.org/2000/svg";

function createSvg(tag, attributes = {}) {
  const element = document.createElementNS(svgNS, tag);
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, value));
  return element;
}

function filteredByGlobal(planet) {
  return (
    planet.y &&
    planet.y >= state.yearMin &&
    planet.y <= state.yearMax &&
    state.groups.has(groupMethod(planet.m))
  );
}

function logScale(value, min, max, start, end) {
  const ratio = (Math.log10(value) - Math.log10(min)) / (Math.log10(max) - Math.log10(min));
  return start + ratio * (end - start);
}

function setupCanvas(canvas) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.round(rect.width * ratio);
  canvas.height = Math.round(rect.height * ratio);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { ctx, width: rect.width, height: rect.height };
}

function drawCanvasAxes(ctx, width, height, config) {
  const { pad, xTicks, yTicks, xDomain, yDomain, xLabel, yLabel, dark = true } = config;
  const grid = dark ? "rgba(255,255,255,.11)" : "rgba(16,24,41,.12)";
  const text = dark ? "#929dac" : "#657083";
  ctx.font = "11px system-ui";
  ctx.fillStyle = text;
  ctx.strokeStyle = grid;
  ctx.lineWidth = 1;

  xTicks.forEach((tick) => {
    const x = logScale(tick.value, xDomain[0], xDomain[1], pad.left, width - pad.right);
    ctx.beginPath();
    ctx.moveTo(x, pad.top);
    ctx.lineTo(x, height - pad.bottom);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillText(tick.label, x, height - pad.bottom + 24);
  });

  yTicks.forEach((tick) => {
    const y = logScale(tick.value, yDomain[0], yDomain[1], height - pad.bottom, pad.top);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.fillText(tick.label, pad.left - 12, y + 4);
  });

  ctx.textAlign = "center";
  ctx.fillText(xLabel, pad.left + (width - pad.left - pad.right) / 2, height - 12);
  ctx.save();
  ctx.translate(15, pad.top + (height - pad.top - pad.bottom) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(yLabel, 0, 0);
  ctx.restore();
}

function renderTimeline() {
  const svg = $("#timeline-chart");
  svg.replaceChildren();
  const width = 1100;
  const height = 500;
  const margin = { top: 20, right: 18, bottom: 45, left: 56 };
  const groups = Object.keys(COLORS);
  const years = Array.from({ length: meta.yearMax - meta.yearMin + 1 }, (_, index) => meta.yearMin + index);
  const totals = new Map();

  years.forEach((year) => totals.set(year, Object.fromEntries(groups.map((group) => [group, 0]))));
  planets.forEach((planet) => {
    if (planet.y && totals.has(planet.y)) totals.get(planet.y)[groupMethod(planet.m)] += 1;
  });

  const maxTotal = Math.max(...years.map((year) => Object.values(totals.get(year)).reduce((a, b) => a + b, 0)));
  const innerWidth = width - margin.left - margin.right;
  const innerHeight = height - margin.top - margin.bottom;
  const band = innerWidth / years.length;
  const y = (value) => margin.top + innerHeight - (value / maxTotal) * innerHeight;

  [0, 500, 1000, 1500].forEach((tick) => {
    const yy = y(tick);
    svg.append(createSvg("line", { x1: margin.left, x2: width - margin.right, y1: yy, y2: yy, class: "axis-line" }));
    const label = createSvg("text", { x: margin.left - 12, y: yy + 4, "text-anchor": "end" });
    label.textContent = formatInt.format(tick);
    svg.append(label);
  });

  years.forEach((year, index) => {
    const values = totals.get(year);
    let cumulative = 0;
    groups.forEach((group) => {
      const count = values[group];
      if (!count) return;
      const next = cumulative + count;
      const rect = createSvg("rect", {
        x: margin.left + index * band + 1,
        y: y(next),
        width: Math.max(2, band - 2),
        height: Math.max(1, y(cumulative) - y(next)),
        fill: COLORS[group],
        class: "bar-segment",
        tabindex: "0",
        "aria-label": `${year}: ${count} mediante ${GROUP_LABELS[group]}`,
      });
      rect.addEventListener("mouseenter", () => showTimelineTooltip(svg, year, values, margin.left + index * band, y(next)));
      rect.addEventListener("mouseleave", () => svg.querySelector(".timeline-tooltip")?.remove());
      rect.addEventListener("click", () => setYearRange(year, year));
      svg.append(rect);
      cumulative = next;
    });

    if (year % 5 === 0 || year === meta.yearMin || year === meta.yearMax) {
      const label = createSvg("text", {
        x: margin.left + index * band + band / 2,
        y: height - 16,
        "text-anchor": "middle",
      });
      label.textContent = year;
      svg.append(label);
    }
  });
}

function showTimelineTooltip(svg, year, values, x, y) {
  svg.querySelector(".timeline-tooltip")?.remove();
  const total = Object.values(values).reduce((a, b) => a + b, 0);
  const group = createSvg("g", { class: "timeline-tooltip", "pointer-events": "none" });
  const boxX = Math.min(920, Math.max(60, x - 70));
  const boxY = Math.max(12, y - 68);
  group.append(createSvg("rect", { x: boxX, y: boxY, width: 160, height: 54, fill: "#101829", rx: 2 }));
  const main = createSvg("text", { x: boxX + 12, y: boxY + 21, fill: "white" });
  main.setAttribute("style", "fill:white;font-size:12px;font-weight:700");
  main.textContent = `${year} · ${formatInt.format(total)} planetas`;
  group.append(main);
  const detail = createSvg("text", { x: boxX + 12, y: boxY + 40 });
  detail.setAttribute("style", "fill:#a9b1bf;font-size:10px");
  const dominant = Object.entries(values).sort((a, b) => b[1] - a[1])[0];
  detail.textContent = `Domina: ${GROUP_LABELS[dominant[0]]}`;
  group.append(detail);
  svg.append(group);
}

function renderScatter() {
  const canvas = $("#scatter-chart");
  const { ctx, width, height } = setupCanvas(canvas);
  const pad = { top: 28, right: 30, bottom: 56, left: 68 };
  const xDomain = [0.08, 500_000_000];
  const yDomain = [0.25, 100];
  const visible = planets.filter((p) => filteredByGlobal(p) && p.p > 0 && p.r > 0);
  scatterPoints = [];

  ctx.clearRect(0, 0, width, height);
  drawCanvasAxes(ctx, width, height, {
    pad,
    xDomain,
    yDomain,
    xTicks: [
      { value: 0.1, label: "0,1" },
      { value: 1, label: "1" },
      { value: 10, label: "10" },
      { value: 100, label: "100" },
      { value: 1000, label: "1.000" },
      { value: 100000, label: "100 mil" },
      { value: 10000000, label: "10 M" },
    ],
    yTicks: [
      { value: 0.3, label: "0,3" },
      { value: 1, label: "1" },
      { value: 3, label: "3" },
      { value: 10, label: "10" },
      { value: 30, label: "30" },
      { value: 100, label: "100" },
    ],
    xLabel: "Periodo orbital · días · escala logarítmica",
    yLabel: "Radio · Tierras · escala logarítmica",
  });

  const references = [
    { name: "Tierra", p: 365.25, r: 1 },
    { name: "Neptuno", p: 60190, r: 3.88 },
    { name: "Júpiter", p: 4333, r: 11.21 },
  ];

  references.forEach((ref) => {
    const x = logScale(ref.p, ...xDomain, pad.left, width - pad.right);
    const y = logScale(ref.r, ...yDomain, height - pad.bottom, pad.top);
    ctx.strokeStyle = "rgba(255,255,255,.55)";
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#c9d0da";
    ctx.font = "10px system-ui";
    ctx.textAlign = "left";
    ctx.fillText(ref.name, x + 8, y - 6);
  });

  visible.forEach((planet) => {
    const x = logScale(planet.p, ...xDomain, pad.left, width - pad.right);
    const y = logScale(planet.r, ...yDomain, height - pad.bottom, pad.top);
    const group = groupMethod(planet.m);
    ctx.fillStyle = `${COLORS[group]}78`;
    ctx.beginPath();
    ctx.arc(x, y, group === "Other" ? 2 : 2.4, 0, Math.PI * 2);
    ctx.fill();
    scatterPoints.push({ x, y, planet });
  });

  $("#scatter-title").textContent = `${formatInt.format(visible.length)} mundos visibles con los filtros actuales`;
}

function renderEarth() {
  const canvas = $("#earth-chart");
  const { ctx, width, height } = setupCanvas(canvas);
  const pad = { top: 28, right: 30, bottom: 56, left: 68 };
  const xDomain = [0.0001, 100000];
  const yDomain = [0.25, 100];
  const visible = planets.filter((p) => filteredByGlobal(p) && p.i > 0 && p.r > 0);
  const candidates = visible.filter(
    (p) => p.r >= state.radiusMin && p.r <= state.radiusMax && p.i >= state.fluxMin && p.i <= state.fluxMax,
  );
  const candidateIds = new Set(candidates.map((planet) => planet.id));
  earthPoints = [];

  ctx.clearRect(0, 0, width, height);
  drawCanvasAxes(ctx, width, height, {
    pad,
    xDomain,
    yDomain,
    xTicks: [
      { value: 0.0001, label: "0,0001" },
      { value: 0.01, label: "0,01" },
      { value: 1, label: "1" },
      { value: 100, label: "100" },
      { value: 10000, label: "10.000" },
    ],
    yTicks: [
      { value: 0.3, label: "0,3" },
      { value: 1, label: "1" },
      { value: 3, label: "3" },
      { value: 10, label: "10" },
      { value: 30, label: "30" },
      { value: 100, label: "100" },
    ],
    xLabel: "Radiación recibida · Tierras · escala logarítmica",
    yLabel: "Radio · Tierras · escala logarítmica",
  });

  const boxX1 = logScale(state.fluxMin, ...xDomain, pad.left, width - pad.right);
  const boxX2 = logScale(state.fluxMax, ...xDomain, pad.left, width - pad.right);
  const boxY1 = logScale(state.radiusMax, ...yDomain, height - pad.bottom, pad.top);
  const boxY2 = logScale(state.radiusMin, ...yDomain, height - pad.bottom, pad.top);
  ctx.fillStyle = "rgba(214,243,106,.08)";
  ctx.strokeStyle = "#d6f36a";
  ctx.lineWidth = 1.5;
  ctx.fillRect(boxX1, boxY1, boxX2 - boxX1, boxY2 - boxY1);
  ctx.strokeRect(boxX1, boxY1, boxX2 - boxX1, boxY2 - boxY1);

  visible.forEach((planet) => {
    const x = logScale(planet.i, ...xDomain, pad.left, width - pad.right);
    const y = logScale(planet.r, ...yDomain, height - pad.bottom, pad.top);
    const selected = candidateIds.has(planet.id);
    ctx.fillStyle = selected ? "#d6f36acc" : `${COLORS[groupMethod(planet.m)]}42`;
    ctx.beginPath();
    ctx.arc(x, y, selected ? 3.5 : 2.1, 0, Math.PI * 2);
    ctx.fill();
    earthPoints.push({ x, y, planet });
  });

  const earthX = logScale(1, ...xDomain, pad.left, width - pad.right);
  const earthY = logScale(1, ...yDomain, height - pad.bottom, pad.top);
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(earthX, earthY, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = "bold 11px system-ui";
  ctx.fillText("TIERRA", earthX + 11, earthY - 8);

  $("#earth-count").textContent = formatInt.format(candidates.length);
  renderCandidates(candidates);
}

function renderCandidates(candidates) {
  const list = $("#candidate-list");
  const ranked = [...candidates]
    .sort((a, b) => Math.abs(Math.log(a.r)) + Math.abs(Math.log(a.i)) - (Math.abs(Math.log(b.r)) + Math.abs(Math.log(b.i))))
    .slice(0, 8);

  list.replaceChildren();
  if (!ranked.length) {
    const empty = document.createElement("article");
    empty.className = "candidate";
    empty.innerHTML = "<strong>Ningún planeta</strong><span>Amplía los límites para encontrar coincidencias.</span>";
    list.append(empty);
    return;
  }

  ranked.forEach((planet) => {
    const card = document.createElement("article");
    card.className = "candidate";
    card.innerHTML = `
      <strong>${planet.n}</strong>
      <span>${formatDecimal.format(planet.r)} R⊕ · ${formatDecimal.format(planet.i)} S⊕</span>
      <span>${GROUP_LABELS[groupMethod(planet.m)]} · ${planet.y}</span>
    `;
    list.append(card);
  });
}

function renderControls() {
  const legend = $("#timeline-legend");
  const filters = $("#method-filters");
  legend.replaceChildren();
  filters.replaceChildren();

  Object.keys(COLORS).forEach((group) => {
    const total = planets.filter((planet) => groupMethod(planet.m) === group).length;
    const legendItem = document.createElement("span");
    legendItem.className = "legend-item";
    legendItem.innerHTML = `<span class="legend-dot" style="background:${COLORS[group]}"></span>${GROUP_LABELS[group]} · ${formatInt.format(total)}`;
    legend.append(legendItem);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "method-filter";
    button.dataset.group = group;
    button.style.setProperty("--filter-color", COLORS[group]);
    button.setAttribute("aria-pressed", "true");
    button.innerHTML = `<span class="legend-dot" style="background:${COLORS[group]}"></span>${GROUP_LABELS[group]}`;
    button.addEventListener("click", () => {
      if (state.groups.has(group) && state.groups.size > 1) state.groups.delete(group);
      else state.groups.add(group);
      button.setAttribute("aria-pressed", String(state.groups.has(group)));
      renderInteractiveCharts();
    });
    filters.append(button);
  });
}

function setYearRange(min, max) {
  state.yearMin = min;
  state.yearMax = max;
  $("#year-min").value = min;
  $("#year-max").value = max;
  $("#year-min-label").textContent = min;
  $("#year-max-label").textContent = max;
  renderInteractiveCharts();
  document.querySelector("#como").scrollIntoView({ behavior: "smooth", block: "start" });
}

function bindRangeControls() {
  $("#year-min").addEventListener("input", (event) => {
    state.yearMin = Math.min(Number(event.target.value), state.yearMax);
    event.target.value = state.yearMin;
    $("#year-min-label").textContent = state.yearMin;
    renderInteractiveCharts();
  });

  $("#year-max").addEventListener("input", (event) => {
    state.yearMax = Math.max(Number(event.target.value), state.yearMin);
    event.target.value = state.yearMax;
    $("#year-max-label").textContent = state.yearMax;
    renderInteractiveCharts();
  });

  const earthRanges = [
    ["radius-min", "radiusMin", "radius-min-value", " R⊕"],
    ["radius-max", "radiusMax", "radius-max-value", " R⊕"],
    ["flux-min", "fluxMin", "flux-min-value", " S⊕"],
    ["flux-max", "fluxMax", "flux-max-value", " S⊕"],
  ];

  earthRanges.forEach(([id, key, output, suffix]) => {
    $(`#${id}`).addEventListener("input", (event) => {
      state[key] = Number(event.target.value);
      $(`#${output}`).textContent = `${formatDecimal.format(state[key])}${suffix}`;
      renderEarth();
    });
  });

  $("#reset-filters").addEventListener("click", () => {
    state.groups = new Set(Object.keys(COLORS));
    document.querySelectorAll(".method-filter").forEach((button) => button.setAttribute("aria-pressed", "true"));
    setYearRange(meta.yearMin, meta.yearMax);
  });
}

function bindCanvasTooltip(canvasSelector, tooltipSelector, pointsGetter) {
  const canvas = $(canvasSelector);
  const tooltip = $(tooltipSelector);

  canvas.addEventListener("mousemove", (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    let nearest = null;
    let distance = 70;

    pointsGetter().forEach((point) => {
      const current = (point.x - x) ** 2 + (point.y - y) ** 2;
      if (current < distance) {
        distance = current;
        nearest = point;
      }
    });

    if (!nearest) {
      tooltip.hidden = true;
      return;
    }

    const p = nearest.planet;
    tooltip.innerHTML = `
      <strong>${p.n}</strong>
      <span>${GROUP_LABELS[groupMethod(p.m)]} · ${p.y ?? "año desconocido"}</span><br>
      ${p.r ? `${formatDecimal.format(p.r)} radios terrestres` : "Radio desconocido"}<br>
      ${p.p ? `${formatDecimal.format(p.p)} días de órbita` : ""}
      ${p.i ? `<br>${formatDecimal.format(p.i)} veces la radiación terrestre` : ""}
    `;
    tooltip.style.left = `${Math.min(x, rect.width - 250)}px`;
    tooltip.style.top = `${Math.max(45, Math.min(y, rect.height - 45))}px`;
    tooltip.hidden = false;
  });

  canvas.addEventListener("mouseleave", () => {
    tooltip.hidden = true;
  });
}

function renderInteractiveCharts() {
  renderScatter();
  renderEarth();
}

function setupPageEffects() {
  const observer = new IntersectionObserver(
    (entries) => entries.forEach((entry) => entry.isIntersecting && entry.target.classList.add("visible")),
    { threshold: 0.12 },
  );
  document.querySelectorAll(".reveal").forEach((element) => observer.observe(element));

  const updateProgress = () => {
    const available = document.documentElement.scrollHeight - window.innerHeight;
    $("#reading-progress").style.width = `${available > 0 ? (window.scrollY / available) * 100 : 0}%`;
  };
  window.addEventListener("scroll", updateProgress, { passive: true });
  updateProgress();
}

function debounce(callback, wait = 120) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => callback(...args), wait);
  };
}

async function init() {
  const response = await fetch("data/exoplanets.json");
  const payload = await response.json();
  planets = payload.planets;
  meta = payload.meta;
  state.yearMin = meta.yearMin;
  state.yearMax = meta.yearMax;

  $("#metric-planets").textContent = formatInt.format(meta.count);
  $("#metric-hosts").textContent = formatInt.format(meta.hosts);
  $("#metric-methods").textContent = formatInt.format(meta.methods.length);
  $("#year-min").min = meta.yearMin;
  $("#year-min").max = meta.yearMax;
  $("#year-min").value = meta.yearMin;
  $("#year-max").min = meta.yearMin;
  $("#year-max").max = meta.yearMax;
  $("#year-max").value = meta.yearMax;
  $("#year-min-label").textContent = meta.yearMin;
  $("#year-max-label").textContent = meta.yearMax;

  renderControls();
  renderTimeline();
  renderInteractiveCharts();
  bindRangeControls();
  bindCanvasTooltip("#scatter-chart", "#scatter-tooltip", () => scatterPoints);
  bindCanvasTooltip("#earth-chart", "#earth-tooltip", () => earthPoints);
  setupPageEffects();

  window.addEventListener("resize", debounce(renderInteractiveCharts));

  if (window.location.hash) {
    const target = document.querySelector(window.location.hash);
    if (target) {
      target.querySelectorAll(".reveal").forEach((element) => element.classList.add("visible"));
      target.classList.add("visible");
      requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
    }
  }
}

init().catch((error) => {
  console.error(error);
  document.querySelectorAll(".reveal").forEach((element) => element.classList.add("visible"));
  document.body.insertAdjacentHTML(
    "afterbegin",
    '<p style="position:fixed;z-index:100;background:#ff8a68;color:#101829;padding:12px">No se han podido cargar los datos.</p>',
  );
});
