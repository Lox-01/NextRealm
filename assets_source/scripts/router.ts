import { scriptPage } from "./src/script";
import { signscriptPage } from "./src/signscript";

type Route = {
  path: string;
  view: () => void;
};

const routes: Route[] = [
  { path: "/", view: signscriptPage },
  { path: "/game", view: scriptPage },
];

let clickListenerAttached = false;

export const navigateTo = (url: string) => {
  history.pushState(null, "", url);
  router();
};

const renderCurrentRoute = () => {
  const currentPath = location.pathname;
  const route = routes.find((r) => r.path === currentPath);
  if (route) {
    route.view();
  } else {
    console.error("Route not found");
  }

  if (!clickListenerAttached) {
    clickListenerAttached = true;
    document.addEventListener("click", (event) => {
      const target = (event.target as Element | null)?.closest("a");
      if (target instanceof HTMLAnchorElement && target.href.startsWith(location.origin)) {
        event.preventDefault();
        navigateTo(target.href);
      }
    });
  }
};

export const router = () => {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", renderCurrentRoute, { once: true });
  } else {
    renderCurrentRoute();
  }
};
