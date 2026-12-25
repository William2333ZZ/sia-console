// Pure functions: the pages and their addresses. An address is the part after "#", so it survives a reload and the
// back button on every server that can serve the page (npm start, a static server, tools/serve.py).

/** The pages in the order of the menu, which numbers them. */
export const PAGES = [
  { id: "home", label: "Home" },
  { id: "factory", label: "Factory" },
  { id: "runs", label: "Runs" },
  { id: "needs", label: "Needs you" },
  { id: "results", label: "Results" },
  { id: "lines", label: "Lines" },
  { id: "projects", label: "Projects" },
];

function decode(part) {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** "#/runs/a-0315" names a Run, "#/projects/my-app" a project, and "#/runs?show=failed" a tab of the list. Any other address is Home. */
export function parseRoute(hash) {
  const [path, query = ""] = String(hash ?? "").replace(/^#\/?/, "").split("?");
  const [page, name = ""] = path.split("/");
  const route = { page, run: "", project: "", show: "" };
  if (!PAGES.some((p) => p.id === page)) return { ...route, page: "home" };
  if (page === "projects") return { ...route, project: decode(name) };
  if (page !== "runs") return route;
  return { ...route, run: decode(name), show: new URLSearchParams(query).get("show") ?? "" };
}

export function routeHref({ page, run = "", project = "", show = "" }) {
  if (page === "home") return "#/";
  const name = run || project;
  return `#/${page}${name ? `/${encodeURIComponent(name)}` : ""}${show ? `?show=${encodeURIComponent(show)}` : ""}`;
}

export const runHref = (id) => routeHref({ page: "runs", run: id });
export const projectHref = (name) => routeHref({ page: "projects", project: name });
