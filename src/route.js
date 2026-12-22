// Pure functions: the pages and their addresses. An address is the part after "#", so it survives a reload and the
// back button on every server that can serve the page (npm start, a static server, tools/serve.py).

/** The pages in the order of the icon bar. `lines` is in the bar only when there is a Line to show. */
export const PAGES = [
  { id: "home", label: "Home" },
  { id: "factory", label: "Factory" },
  { id: "runs", label: "Runs" },
  { id: "needs", label: "Needs you" },
  { id: "results", label: "Results" },
  { id: "lines", label: "Lines" },
];

function decode(part) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** "#/runs/a-0315" -> { page: "runs", run: "a-0315", show: "" }; "#/runs?show=failed" names a tab of the list. Any other address is Home. */
export function parseRoute(hash) {
  const [path, query = ""] = String(hash ?? "").replace(/^#\/?/, "").split("?");
  const [page, run = ""] = path.split("/");
  if (!PAGES.some((p) => p.id === page)) return { page: "home", run: "", show: "" };
  if (page !== "runs") return { page, run: "", show: "" };
  return { page, run: decode(run), show: new URLSearchParams(query).get("show") ?? "" };
}

export function routeHref({ page, run = "", show = "" }) {
  if (page === "home") return "#/";
  return `#/${page}${run ? `/${encodeURIComponent(run)}` : ""}${show ? `?show=${encodeURIComponent(show)}` : ""}`;
}

export const runHref = (id) => routeHref({ page: "runs", run: id });
