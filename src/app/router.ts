import { useSyncExternalStore } from "react";
import { isGameId, type GameId } from "../games/meta";

/**
 * Navigation. The current screen is kept in the part of the address after
 * the "#", for example "#/play/snake". That needs no server, works inside
 * the Mac app, and means a screen can be linked to with an ordinary <a>.
 */

export type Route =
  | { page: "home" }
  | { page: "scores" }
  | { page: "settings" }
  | { page: "play"; game: GameId };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (parts[0] === "scores") return { page: "scores" };
  if (parts[0] === "settings") return { page: "settings" };
  if (parts[0] === "play" && parts[1] !== undefined && isGameId(parts[1])) {
    return { page: "play", game: parts[1] };
  }
  return { page: "home" };
}

export function hrefFor(route: Route): string {
  switch (route.page) {
    case "home":
      return "#/";
    case "scores":
      return "#/scores";
    case "settings":
      return "#/settings";
    case "play":
      return `#/play/${route.game}`;
  }
}

export function navigate(route: Route): void {
  const target = hrefFor(route);
  if (window.location.hash !== target) window.location.hash = target;
}

function subscribe(listener: () => void): () => void {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

function getHash(): string {
  return window.location.hash;
}

export function useRoute(): Route {
  // The hash string is the snapshot, so React only re-renders when it changes.
  return parseRoute(useSyncExternalStore(subscribe, getHash));
}
