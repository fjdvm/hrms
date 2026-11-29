import { navigationStarted } from "@/lib/loading-bar/store";

/** Every App Router navigation (links, router.push/replace, back and forward) starts the top loading bar. */
export function onRouterTransitionStart(url: string, navigationType: "push" | "replace" | "traverse") {
  navigationStarted(url, navigationType);
}
