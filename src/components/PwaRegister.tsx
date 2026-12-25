"use client";

import { useEffect } from "react";

const UPDATE_THROTTLE_MS = 30 * 60 * 1000;

function isLocalDevelopmentHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname.endsWith(".local")
  );
}

export function PwaRegister() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    if (window.location.protocol !== "https:" || isLocalDevelopmentHost(window.location.hostname)) {
      return;
    }

    let cancelled = false;
    let registration: ServiceWorkerRegistration | null = null;
    let lastUpdateCheckAt = Date.now();

    const registerSw = async () => {
      try {
        const reg = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        });
        if (!cancelled) {
          registration = reg;
        }
      } catch {
        // Ignore private browsing / restricted WebView SW errors
      }
    };

    const onLoad = () => {
      void registerSw();
    };

    if (document.readyState === "complete") {
      void registerSw();
    } else {
      window.addEventListener("load", onLoad, { once: true });
    }

    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible" || !registration) return;
      const now = Date.now();
      if (now - lastUpdateCheckAt < UPDATE_THROTTLE_MS) return;
      lastUpdateCheckAt = now;
      registration.update().catch(() => {
        // ignore transient offline update checks
      });
    };

    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      cancelled = true;
      window.removeEventListener("load", onLoad);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return null;
}
