// Ecosystem radar chart (Chart.js) for the "Ekosistem IDEAVEN" section.
// It is a decorative overview of the six capabilities, loaded lazily when the
// card approaches the viewport. Numeric ticks are hidden on purpose: the shape
// is an illustration, not a metric.

import type { Chart } from "chart.js";

export interface EcosystemChartOptions {
  labels: string[];
  ariaLabel: string;
}

export function initEcosystemChart(root: HTMLElement, options: EcosystemChartOptions): () => void {
  const card = root.querySelector<HTMLElement>(".landing-chart-card");
  const canvas = card?.querySelector<HTMLCanvasElement>(".landing-chart-canvas");
  if (!card || !canvas) return () => {};

  const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let disposed = false;
  let chart: Chart | null = null;
  let loading = false;
  let observer: IntersectionObserver | undefined;

  async function render() {
    if (loading || chart || disposed) return;
    loading = true;
    try {
      const {
        Chart: ChartCtor,
        RadarController,
        RadialLinearScale,
        PointElement,
        LineElement,
        Filler,
        Tooltip,
      } = await import("chart.js");
      if (disposed || !card || !canvas) return;
      ChartCtor.register(RadarController, RadialLinearScale, PointElement, LineElement, Filler, Tooltip);

      const reduced = reduceQuery.matches;
      chart = new ChartCtor(canvas, {
        type: "radar",
        data: {
          labels: options.labels,
          datasets: [
            {
              label: options.ariaLabel,
              data: [0.88, 0.84, 0.9, 0.86, 0.82, 0.8],
              borderColor: "#1F47C6",
              borderWidth: 2,
              backgroundColor: "rgba(31, 71, 198, 0.14)",
              pointBackgroundColor: "#1F47C6",
              pointBorderColor: "#FFFFFF",
              pointBorderWidth: 2,
              pointRadius: 4,
              pointHoverRadius: 4,
              fill: true,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: reduced ? false : { duration: 900, easing: "easeOutQuart" },
          interaction: { mode: "nearest", intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: { enabled: false },
          },
          scales: {
            r: {
              min: 0,
              max: 1,
              beginAtZero: true,
              ticks: { display: false },
              angleLines: { color: "rgba(31, 71, 198, 0.12)" },
              grid: { color: "rgba(31, 71, 198, 0.12)" },
              pointLabels: {
                color: "#374151",
                font: { family: "Jost, sans-serif", size: 13, weight: 600 },
              },
            },
          },
        },
      });
      canvas.setAttribute("aria-label", options.ariaLabel);
      card?.classList.add("is-chart-ready");
    } catch {
      card?.classList.add("landing-chart-failed");
    } finally {
      loading = false;
    }
  }

  if (typeof IntersectionObserver !== "undefined") {
    observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer?.disconnect();
          void render();
        }
      },
      { rootMargin: "200px 0px", threshold: 0 },
    );
    observer.observe(card);
  } else {
    void render();
  }

  return () => {
    disposed = true;
    observer?.disconnect();
    if (chart) {
      chart.destroy();
      chart = null;
    }
    card?.classList.remove("is-chart-ready");
  };
}
