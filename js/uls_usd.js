
import { supabase } from "../../js/supabase-config.js";

// Настройки
const TIME_ZONE = "Europe/Moscow";
const REFRESH_INTERVAL = 5 * 60 * 1000;

let chart = null;
let allReadings = [];
let selectedPeriod = "3h";

const PERIODS = {
  "3h": 3 * 60 * 60 * 1000,
  "6h": 6 * 60 * 60 * 1000,
  "12h": 12 * 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  "3d": 3 * 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "14d": 14 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000
};

const elements = {
  currentRate: document.getElementById("current-rate"),
  rateChange: document.getElementById("rate-change"),
  updatedAt: document.getElementById("updated-at"),
  rateMin: document.getElementById("rate-min"),
  rateMax: document.getElementById("rate-max"),
  rateAverage: document.getElementById("rate-average"),
  placeholder: document.getElementById("chart-placeholder")
};

const numberFormat = new Intl.NumberFormat("ru-RU", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

function formatRate(value) {
  return numberFormat.format(Number(value));
}

function formatTime(value) {
  return new Date(value).toLocaleTimeString("ru-RU", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatDateTime(value) {
  return new Date(value).toLocaleString("ru-RU", {
    timeZone: TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function getTrendText(reading) {
  const trend = reading.trend_direction || "";

  if (["↑", "up", "UP", "rising"].includes(trend)) {
    return "↑ Рост";
  }

  if (["↓", "down", "DOWN", "falling"].includes(trend)) {
    return "↓ Снижение";
  }

  if (["→", "stable", "STABLE", "flat"].includes(trend)) {
    return "→ Без изменений";
  }

  return "Тренд: " + (reading.sensor_trend || "—");
}

// Получение котировок за последние 24 часа
async function loadReadings() {
  const since = new Date(
    Date.now() - PERIODS["30d"]
  ).toISOString();

  const pageSize = 1000;
  let from = 0;
  let readings = [];

  while (true) {
    const { data, error } = await supabase
      .schema("yulsanna_glucose")
      .from("currency_rates")
      .select("yur_usd, previous_rate, rate_change, trend_direction, quoted_at, sensor_trend")
      .gte("quoted_at", since)
      .order("quoted_at", { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      console.error("Ошибка загрузки котировок:", error);
      throw error;
    }

    readings = readings.concat(data || []);

    if (!data || data.length < pageSize) {
      break;
    }

    from += pageSize;
  }

  allReadings = readings;

  if (allReadings.length === 0) {
    throw new Error("За последние 30 дней котировки не найдены.");
  }

  updateCurrentRate();
  updateStatistics();
  updateChart();
}

// Отображение текущего курса
function updateCurrentRate() {
  const latest = allReadings[allReadings.length - 1];
  const ageMinutes = (Date.now() - new Date(latest.quoted_at).getTime()) / 60000;

  elements.currentRate.textContent = formatRate(latest.yur_usd);
  elements.updatedAt.textContent = formatDateTime(latest.quoted_at);

  if (ageMinutes > 15) {
    elements.rateChange.textContent = "Нет свежих котировок";
    elements.rateChange.style.background = "rgba(80,0,0,0.35)";
    return;
  }

  const change = Number(latest.rate_change || 0);
  const sign = change > 0 ? "+" : "";

  elements.rateChange.textContent =
    `${getTrendText(latest)} (${sign}${formatRate(change)})`;

  elements.rateChange.style.background =
    change > 0
      ? "rgba(255,255,255,0.25)"
      : "rgba(255,255,255,0.18)";
}

// Статистика за сутки
function updateStatistics() {
  const values = allReadings
    .map(item => Number(item.yur_usd))
    .filter(Number.isFinite);

  if (!values.length) return;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;

  elements.rateMin.textContent = formatRate(min);
  elements.rateMax.textContent = formatRate(max);
  elements.rateAverage.textContent = formatRate(average);
}

// Построение графика
function updateChart() {
  const cutoff = Date.now() - PERIODS[selectedPeriod];

  const readings = allReadings.filter(
    item => new Date(item.quoted_at).getTime() >= cutoff
  );

  const canvas = document.getElementById("currency-chart");

  if (!readings.length) {
    elements.placeholder.textContent = "Нет котировок за выбранный период";
    elements.placeholder.classList.remove("hidden");

    if (chart) {
      chart.destroy();
      chart = null;
    }
    return;
  }

  elements.placeholder.classList.add("hidden");

  const labels = readings.map(item => formatTime(item.quoted_at));
  const values = readings.map(item => Number(item.yur_usd));

  if (chart) {
    chart.destroy();
  }

  chart = new Chart(canvas, {
    type: "line",
    data: {
      labels,
      datasets: [{
        label: "YUR/USD",
        data: values,
        borderColor: "#cc0000",
        backgroundColor: "rgba(204,0,0,0.10)",
        borderWidth: 2.5,
        fill: true,
        tension: 0.35,
        pointRadius: readings.length > 50 ? 0 : 3,
        pointHoverRadius: 6,
        pointBackgroundColor: "#cc0000"
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        intersect: false,
        mode: "index"
      },
      plugins: {
        legend: {
          display: false
        },
        tooltip: {
          callbacks: {
            label: context => `${formatRate(context.parsed.y)} USD`
          }
        }
      },
      scales: {
        x: {
          grid: {
            display: false
          },
          ticks: {
            maxTicksLimit: 7,
            color: "#888"
          }
        },
        y: {
          grid: {
            color: "#f3e5e5"
          },
          ticks: {
            color: "#888",
            callback: value => formatRate(value)
          }
        }
      }
    }
  });
}

// Переключение периода
document.querySelectorAll(".period-btn").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".period-btn").forEach(item => {
      item.classList.remove("active");
    });

    button.classList.add("active");
    selectedPeriod = button.dataset.period;

    updateChart();
  });
});

// Ошибки загрузки
function showError(error) {
  console.error(error);

  elements.placeholder.textContent =
    "Не удалось загрузить котировки. Проверьте подключение.";

  elements.placeholder.classList.remove("hidden");
}

// Первичная загрузка
async function initialize() {
  try {
    await loadReadings();
  } catch (error) {
    showError(error);
  }
}

// Автоматическое обновление каждые 5 минут
initialize();

setInterval(async () => {
  try {
    await loadReadings();
  } catch (error) {
    showError(error);
  }
}, REFRESH_INTERVAL);
