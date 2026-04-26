const todayKey = () => new Date().toISOString().slice(0, 10);
const KG_PER_LB = 0.45359237;
const BMI_MIN = 15;
const BMI_MAX = 40;

const defaultState = {
  weightUnit: "lb",
  goals: {
    calories: 2100,
    protein: 140,
    water: 2.5,
    steps: 8000,
    targetWeight: 170,
  },
  meals: {},
  activity: {},
  weights: [
    { date: offsetDate(-13), weight: 181.8, notes: "Baseline" },
    { date: offsetDate(-10), weight: 180.9, notes: "Good hydration" },
    { date: offsetDate(-7), weight: 179.7, notes: "After rest day" },
    { date: offsetDate(-4), weight: 179.1, notes: "Morning" },
    { date: offsetDate(-1), weight: 178.4, notes: "Steady trend" },
  ],
  health: {
    connected: false,
    lastSync: null,
    mode: "not-connected",
  },
};

let state = loadState();
let expandedWeightIndex = null;

function offsetDate(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function loadState() {
  const stored = localStorage.getItem("pulseplate-state");
  if (!stored) return structuredClone(defaultState);

  try {
    const parsed = JSON.parse(stored);
    return {
      ...structuredClone(defaultState),
      ...parsed,
      goals: { ...defaultState.goals, ...(parsed.goals || {}) },
      health: { ...defaultState.health, ...(parsed.health || {}) },
    };
  } catch {
    return structuredClone(defaultState);
  }
}

function saveState() {
  localStorage.setItem("pulseplate-state", JSON.stringify(state));
}

function formatNumber(value, digits = 0) {
  return Number(value || 0).toLocaleString(undefined, {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });
}

function weightUnit() {
  return state.weightUnit === "kg" ? "kg" : "lb";
}

function poundsToDisplay(value) {
  return weightUnit() === "kg" ? Number(value || 0) * KG_PER_LB : Number(value || 0);
}

function displayToPounds(value) {
  return weightUnit() === "kg" ? Number(value || 0) / KG_PER_LB : Number(value || 0);
}

function formatWeight(valueInPounds) {
  return `${formatNumber(poundsToDisplay(valueInPounds), 1)} ${weightUnit()}`;
}

function calculateBmi(weightInPounds, heightCm) {
  const heightMeters = Number(heightCm || 0) / 100;
  if (!weightInPounds || !heightMeters) return null;
  return (Number(weightInPounds) * KG_PER_LB) / (heightMeters * heightMeters);
}

function bmiCategory(bmi) {
  if (!bmi) return "No BMI";
  if (bmi < 18.5) return "Underweight";
  if (bmi < 25) return "Healthy weight";
  if (bmi < 30) return "Overweight";
  return "Obese";
}

function bmiMarkerPosition(bmi) {
  const clamped = Math.min(BMI_MAX, Math.max(BMI_MIN, Number(bmi || BMI_MIN)));
  return ((clamped - BMI_MIN) / (BMI_MAX - BMI_MIN)) * 100;
}

function weightForBmi(bmi, heightCm) {
  const heightMeters = Number(heightCm || 0) / 100;
  if (!heightMeters) return null;
  return (Number(bmi) * heightMeters * heightMeters) / KG_PER_LB;
}

function formatWeightRange(minBmi, maxBmi, heightCm) {
  const minWeight = weightForBmi(minBmi, heightCm);
  const maxWeight = weightForBmi(maxBmi, heightCm);
  if (!minWeight || !maxWeight) return "Target weight: --";
  return `Target weight: ${formatWeight(minWeight)} - ${formatWeight(maxWeight)}`;
}

function nativeHealthBridge() {
  return window.HealthKitBridge || window.webkit?.messageHandlers?.healthKit || null;
}

function hasNativeHealthBridge() {
  return Boolean(nativeHealthBridge());
}

function todayMeals() {
  return state.meals[todayKey()] || [];
}

function todayActivity() {
  return state.activity[todayKey()] || { steps: 0, minutes: 0, sleep: 0, energy: 0 };
}

function nutritionTotals() {
  return todayMeals().reduce(
    (totals, meal) => {
      totals.calories += Number(meal.calories);
      totals.protein += Number(meal.protein);
      totals.carbs += Number(meal.carbs);
      totals.fat += Number(meal.fat);
      totals.water += Number(meal.water || 0);
      return totals;
    },
    { calories: 0, protein: 0, carbs: 0, fat: 0, water: 0 },
  );
}

function setProgress(id, value, max) {
  const el = document.getElementById(id);
  el.max = Math.max(1, max);
  el.value = Math.min(Number(value || 0), Math.max(1, max));
}

function renderDashboard() {
  const totals = nutritionTotals();
  const activity = todayActivity();
  const goals = state.goals;

  document.getElementById("today-label").textContent = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });

  document.getElementById("calories-total").textContent = formatNumber(totals.calories);
  document.getElementById("calories-subtitle").textContent = `${formatNumber(totals.calories)} of ${formatNumber(goals.calories)} kcal`;
  setProgress("calories-progress", totals.calories, goals.calories);

  document.getElementById("protein-total").textContent = `${formatNumber(totals.protein)}g`;
  document.getElementById("protein-subtitle").textContent = `${formatNumber(totals.protein)} of ${formatNumber(goals.protein)}g`;
  setProgress("protein-progress", totals.protein, goals.protein);

  document.getElementById("water-total").textContent = `${formatNumber(totals.water, 1)}L`;
  document.getElementById("water-subtitle").textContent = `${formatNumber(totals.water, 1)} of ${formatNumber(goals.water, 1)}L`;
  setProgress("water-progress", totals.water, goals.water);

  document.getElementById("steps-total").textContent = formatNumber(activity.steps);
  document.getElementById("steps-subtitle").textContent = `${formatNumber(activity.steps)} of ${formatNumber(goals.steps)}`;
  setProgress("steps-progress", activity.steps, goals.steps);

  const macroTotal = Math.max(1, totals.protein + totals.carbs + totals.fat);
  document.getElementById("macro-protein").style.width = `${(totals.protein / macroTotal) * 100}%`;
  document.getElementById("macro-carbs").style.width = `${(totals.carbs / macroTotal) * 100}%`;
  document.getElementById("macro-fat").style.width = `${(totals.fat / macroTotal) * 100}%`;

  renderWeightChart();
  renderHealthStatus();
}

function renderMeals() {
  const list = document.getElementById("meal-list");
  const meals = todayMeals();
  document.getElementById("meal-count").textContent = meals.length ? `${meals.length} meal${meals.length === 1 ? "" : "s"} logged` : "No meals yet";

  list.innerHTML = meals
    .map(
      (meal, index) => `
        <div class="item">
          <div>
            <strong>${escapeHtml(meal.name)}</strong>
            <span>${formatNumber(meal.calories)} kcal · ${formatNumber(meal.protein)}g protein · ${formatNumber(meal.carbs)}g carbs · ${formatNumber(meal.fat)}g fat</span>
          </div>
          <button class="delete-button" data-delete-meal="${index}" type="button" aria-label="Delete ${escapeHtml(meal.name)}">×</button>
        </div>
      `,
    )
    .join("");
}

function renderWeights() {
  const list = document.getElementById("weight-list");
  const sorted = [...state.weights].sort((a, b) => b.date.localeCompare(a.date));
  const latest = sorted[0];

  document.getElementById("weight-summary").textContent = latest
    ? `Latest: ${formatWeight(latest.weight)} · Target: ${formatWeight(state.goals.targetWeight)}${latest.bmi ? ` · BMI ${formatNumber(latest.bmi, 1)}` : ""}`
    : "No entries yet";

  list.innerHTML = sorted
    .map(
      (entry, index) => {
        const bmi = entry.bmi || calculateBmi(entry.weight, entry.heightCm);
        const isExpanded = expandedWeightIndex === index;
        return `
        <div class="weight-history-item ${isExpanded ? "expanded" : ""}">
          <div class="weight-row" data-toggle-weight="${index}" role="button" tabindex="0" aria-expanded="${isExpanded}">
            <div>
              <strong>${entry.date}</strong>
              <span>${formatWeight(entry.weight)}</span>
            </div>
            <div class="weight-chip">${bmi ? `BMI ${formatNumber(bmi, 1)}` : "No BMI"}</div>
          </div>
          <div class="weight-details">
            <span>${entry.heightCm ? `${formatNumber(entry.heightCm, 1)} cm · ${bmiCategory(bmi)}` : "Height not logged"}</span>
            <span>${escapeHtml(entry.notes || "No notes")}</span>
            <button class="delete-button" data-delete-weight="${index}" type="button" aria-label="Delete weigh-in">×</button>
          </div>
        </div>
      `;
      },
    )
    .join("");

  renderBmiChart(latest);
}

function renderBmiChart(latest) {
  const bmiValue = document.getElementById("bmi-value");
  const bmiSummary = document.getElementById("bmi-summary");
  const marker = document.getElementById("bmi-marker");
  const note = document.getElementById("bmi-note");
  const bmi = latest?.bmi || calculateBmi(latest?.weight, latest?.heightCm);
  const heightCm = latest?.heightCm || Number(document.getElementById("weight-form").elements.heightCm.value);

  document.getElementById("bmi-target-under").textContent = formatWeightRange(15, 18.4, heightCm);
  document.getElementById("bmi-target-healthy").textContent = formatWeightRange(18.5, 24.9, heightCm);
  document.getElementById("bmi-target-over").textContent = formatWeightRange(25, 29.9, heightCm);
  document.getElementById("bmi-target-obese").textContent = formatWeightRange(30, 40, heightCm);
  note.textContent = heightCm
    ? `Target weight is displayed based on the user's entered height of ${formatNumber(heightCm, 1)} cm. The target weight in each section shows the weight of the person in each BMI scenario.`
    : "Target weight is displayed based on the user's entered height. The target weight in each section shows the weight of the person in each BMI scenario.";

  if (!bmi) {
    bmiValue.textContent = "--";
    bmiSummary.textContent = "Add height and weight to calculate BMI.";
    marker.classList.remove("active");
    return;
  }

  bmiValue.textContent = formatNumber(bmi, 1);
  bmiSummary.textContent = `${bmiCategory(bmi)} based on the latest weigh-in.`;
  marker.style.setProperty("--bmi-marker", `${bmiMarkerPosition(bmi)}%`);
  marker.classList.add("active");
}

function renderActivity() {
  const activity = todayActivity();
  document.getElementById("workout-minutes").textContent = `${formatNumber(activity.minutes)} min`;
  document.getElementById("sleep-hours").textContent = `${formatNumber(activity.sleep, 1)}h`;
  document.getElementById("energy-score").textContent = `${formatNumber(activity.energy)}/10`;
}

function renderGoalsForm() {
  const form = document.getElementById("goals-form");
  Object.entries(state.goals).forEach(([key, value]) => {
    form.elements[key].value = key === "targetWeight" ? formatNumber(poundsToDisplay(value), 1) : value;
  });
}

function renderWeightUnitControls() {
  const unit = weightUnit();
  document.querySelectorAll("[data-weight-unit]").forEach((button) => {
    button.classList.toggle("active", button.dataset.weightUnit === unit);
  });
  document.querySelectorAll("[data-weight-unit-label]").forEach((label) => {
    label.textContent = unit;
  });

  const weightInput = document.getElementById("weight-form").elements.weight;
  weightInput.placeholder = unit === "kg" ? "80.0" : "176.4";

  const sortedWithHeight = [...state.weights].filter((entry) => entry.heightCm).sort((a, b) => b.date.localeCompare(a.date));
  const heightInput = document.getElementById("weight-form").elements.heightCm;
  heightInput.value = heightInput.value || sortedWithHeight[0]?.heightCm || "";
}

function renderHealthStatus() {
  const status = document.getElementById("sync-status");
  const detail = document.getElementById("health-detail");
  const helper = document.getElementById("health-helper");
  const connectButton = document.getElementById("connect-health");
  const note = document.getElementById("health-note");
  const bridgeAvailable = hasNativeHealthBridge();

  if (bridgeAvailable && state.health.connected) {
    status.textContent = "Connected";
    detail.textContent = state.health.lastSync ? `Last synced ${new Date(state.health.lastSync).toLocaleString()}` : "Permission granted";
    helper.textContent = "Connected through the native iOS HealthKit bridge.";
    connectButton.textContent = "Refresh Health Access";
    if (note) note.textContent = "HealthKit bridge detected. Permission requests are routed through the native iOS app wrapper.";
    return;
  }

  if (bridgeAvailable && state.health.mode === "pending") {
    status.textContent = "Request sent";
    detail.textContent = "Waiting for the native iOS permission response";
    helper.textContent = "HealthKit permission request sent to the native bridge.";
    connectButton.textContent = "Request Again";
    if (note) note.textContent = "The native app should respond with authorization status after the iOS Health permission sheet closes.";
    return;
  }

  if (!bridgeAvailable) {
    status.textContent = state.health.mode === "demo" ? "Demo data only" : "Native app required";
    detail.textContent = "HealthKit is unavailable in this browser. Use an iOS wrapper with HealthKit entitlement, or import data manually.";
    helper.textContent = "Browser mode cannot open the Apple Health permission sheet.";
    connectButton.textContent = "Check Health App";
    if (note) {
      note.textContent = "Apple Health blocks direct browser access. To make this fully work, package PulsePlate in an iOS app and expose a HealthKit bridge to this web view.";
    }
    return;
  }

  status.textContent = "Not connected";
  detail.textContent = "Waiting for permission";
  helper.textContent = "Native HealthKit bridge detected. Ready to request permission.";
  connectButton.textContent = "Link Health App";
  if (note) note.textContent = "HealthKit bridge detected. Tap Link Health App to request read/write permissions.";
}

function renderWeightChart() {
  const canvas = document.getElementById("weight-chart");
  const ctx = canvas.getContext("2d");
  const entries = [...state.weights].sort((a, b) => a.date.localeCompare(b.date)).slice(-14);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (entries.length < 2) {
    ctx.fillStyle = "#9eb5b4";
    ctx.font = "18px system-ui";
    ctx.fillText("Add at least two weigh-ins to see a trend.", 30, 160);
    document.getElementById("weight-delta").textContent = "No trend yet";
    return;
  }

  const weights = entries.map((entry) => poundsToDisplay(entry.weight));
  const targetWeight = poundsToDisplay(state.goals.targetWeight);
  const min = Math.min(...weights, targetWeight) - 1;
  const max = Math.max(...weights, targetWeight) + 1;
  const pad = 36;
  const chartW = canvas.width - pad * 2;
  const chartH = canvas.height - pad * 2;
  const yFor = (weight) => pad + ((max - weight) / (max - min)) * chartH;
  const xFor = (index) => pad + (index / Math.max(1, entries.length - 1)) * chartW;

  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i += 1) {
    const y = pad + (i / 3) * chartH;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(canvas.width - pad, y);
    ctx.stroke();
  }

  ctx.strokeStyle = "#ffd45a";
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.moveTo(pad, yFor(targetWeight));
  ctx.lineTo(canvas.width - pad, yFor(targetWeight));
  ctx.stroke();
  ctx.setLineDash([]);

  const gradient = ctx.createLinearGradient(pad, 0, canvas.width - pad, 0);
  gradient.addColorStop(0, "#24f2b5");
  gradient.addColorStop(0.55, "#46a7ff");
  gradient.addColorStop(1, "#9b7cff");
  ctx.strokeStyle = gradient;
  ctx.lineWidth = 4;
  ctx.beginPath();
  entries.forEach((entry, index) => {
    const x = xFor(index);
    const y = yFor(poundsToDisplay(entry.weight));
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  entries.forEach((entry, index) => {
    ctx.fillStyle = "#081314";
    ctx.strokeStyle = "#24f2b5";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(xFor(index), yFor(poundsToDisplay(entry.weight)), 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });

  const delta = weights.at(-1) - weights[0];
  document.getElementById("weight-delta").textContent = `${delta > 0 ? "+" : ""}${formatNumber(delta, 1)} ${weightUnit()} overall`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
}

function toast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.classList.add("show");
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => el.classList.remove("show"), 2600);
}

function renderAll() {
  renderWeightUnitControls();
  renderDashboard();
  renderMeals();
  renderWeights();
  renderActivity();
  renderGoalsForm();
  renderHealthStatus();
}

document.querySelectorAll(".nav-item").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item === button));
    document.querySelectorAll(".view").forEach((view) => view.classList.toggle("active", view.id === button.dataset.view));
  });
});

document.querySelectorAll("[data-weight-unit]").forEach((button) => {
  button.addEventListener("click", () => {
    state.weightUnit = button.dataset.weightUnit;
    saveState();
    renderAll();
    toast(`Weight unit set to ${weightUnit()}.`);
  });
});

document.getElementById("meal-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  state.meals[todayKey()] = [...todayMeals(), data];
  saveState();
  event.currentTarget.reset();
  renderAll();
  toast("Meal added to today.");
});

document.getElementById("clear-meals").addEventListener("click", () => {
  state.meals[todayKey()] = [];
  saveState();
  renderAll();
  toast("Today's meals cleared.");
});

document.getElementById("meal-list").addEventListener("click", (event) => {
  const index = event.target.dataset.deleteMeal;
  if (index === undefined) return;
  state.meals[todayKey()] = todayMeals().filter((_, mealIndex) => mealIndex !== Number(index));
  saveState();
  renderAll();
});

document.getElementById("weight-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  const weight = displayToPounds(data.weight);
  const heightCm = Number(data.heightCm);
  state.weights.push({ date: data.date, weight, heightCm, bmi: calculateBmi(weight, heightCm), notes: data.notes });
  state.weights.sort((a, b) => a.date.localeCompare(b.date));
  saveState();
  event.currentTarget.reset();
  event.currentTarget.elements.date.value = todayKey();
  renderAll();
  toast("Weigh-in saved.");
});

document.getElementById("weight-form").elements.heightCm.addEventListener("input", () => {
  const sorted = [...state.weights].sort((a, b) => b.date.localeCompare(a.date));
  renderBmiChart(sorted[0]);
});

document.getElementById("weight-list").addEventListener("click", (event) => {
  const deleteIndex = event.target.dataset.deleteWeight;
  if (deleteIndex !== undefined) {
    const sorted = [...state.weights].sort((a, b) => b.date.localeCompare(a.date));
    const entry = sorted[Number(deleteIndex)];
    state.weights = state.weights.filter((candidate) => candidate !== entry);
    expandedWeightIndex = null;
    saveState();
    renderAll();
    return;
  }

  const item = event.target.closest("[data-toggle-weight]");
  if (!item) return;
  const index = Number(item.dataset.toggleWeight);
  expandedWeightIndex = expandedWeightIndex === index ? null : index;
  renderWeights();
});

document.getElementById("weight-list").addEventListener("keydown", (event) => {
  if (event.key !== "Enter" && event.key !== " ") return;
  const item = event.target.closest("[data-toggle-weight]");
  if (!item) return;
  event.preventDefault();
  const index = Number(item.dataset.toggleWeight);
  expandedWeightIndex = expandedWeightIndex === index ? null : index;
  renderWeights();
});

function deleteWeightAtSortedIndex(index) {
  const sorted = [...state.weights].sort((a, b) => b.date.localeCompare(a.date));
  const entry = sorted[Number(index)];
  state.weights = state.weights.filter((candidate) => candidate !== entry);
  saveState();
  renderAll();
}

document.getElementById("activity-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  state.activity[todayKey()] = {
    steps: Number(data.steps),
    minutes: Number(data.minutes),
    sleep: Number(data.sleep),
    energy: Number(data.energy),
  };
  saveState();
  renderAll();
  toast("Activity updated.");
});

document.getElementById("goals-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  state.goals = {
    calories: Number(data.calories),
    protein: Number(data.protein),
    water: Number(data.water),
    steps: Number(data.steps),
    targetWeight: displayToPounds(data.targetWeight),
  };
  saveState();
  renderAll();
  toast("Goals saved.");
});

document.getElementById("connect-health").addEventListener("click", () => {
  const bridge = nativeHealthBridge();
  if (!bridge) {
    state.health.connected = false;
    state.health.mode = "unavailable";
    saveState();
    renderAll();
    toast("Apple Health requires a native iOS HealthKit bridge.");
    return;
  }

  const permissionRequest = {
    type: "requestAuthorization",
    read: ["bodyMass", "stepCount", "activeEnergyBurned", "dietaryWater", "sleepAnalysis"],
    write: ["bodyMass", "dietaryEnergyConsumed", "dietaryProtein", "dietaryCarbohydrates", "dietaryFatTotal", "dietaryWater"],
  };

  if (typeof bridge.postMessage === "function") {
    bridge.postMessage(permissionRequest);
  } else if (typeof bridge.requestAuthorization === "function") {
    bridge.requestAuthorization(permissionRequest);
  }

  state.health.connected = false;
  state.health.mode = "pending";
  saveState();
  renderAll();
  toast("HealthKit permission request sent.");
});

document.getElementById("simulate-sync").addEventListener("click", () => {
  state.health.connected = false;
  state.health.mode = "demo";
  state.health.lastSync = new Date().toISOString();
  state.activity[todayKey()] = {
    ...todayActivity(),
    steps: Math.max(todayActivity().steps, 8420),
    minutes: Math.max(todayActivity().minutes, 36),
    sleep: Math.max(todayActivity().sleep, 7.4),
    energy: Math.max(todayActivity().energy, 8),
  };
  saveState();
  renderAll();
  toast("Demo Health data added.");
});

window.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type !== "healthKitAuthorization" && data.type !== "healthKitSync") return;

  if (data.type === "healthKitAuthorization") {
    state.health.connected = data.status === "authorized";
    state.health.mode = state.health.connected ? "connected" : "denied";
    state.health.lastSync = state.health.connected ? new Date().toISOString() : state.health.lastSync;
  }

  if (data.type === "healthKitSync") {
    state.health.connected = true;
    state.health.mode = "connected";
    state.health.lastSync = new Date().toISOString();
    if (data.activity) {
      state.activity[todayKey()] = { ...todayActivity(), ...data.activity };
    }
    if (data.weight) {
      state.weights.push({ date: todayKey(), weight: Number(data.weight), notes: "Imported from Apple Health" });
    }
  }

  saveState();
  renderAll();
});

document.getElementById("export-data").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `pulseplate-${todayKey()}.json`;
  link.click();
  URL.revokeObjectURL(url);
});

document.getElementById("import-data").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    state = { ...structuredClone(defaultState), ...JSON.parse(await file.text()) };
    saveState();
    renderAll();
    toast("Data imported.");
  } catch {
    toast("Import failed. Choose a PulsePlate JSON file.");
  }
  event.target.value = "";
});

document.getElementById("weight-form").elements.date.value = todayKey();
renderAll();
