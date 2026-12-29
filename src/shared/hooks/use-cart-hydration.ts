"use client";

import { useEffect } from "react";

import {
  SESSION_CHANGE,
  useCartStore,
} from "@/src/entities/cart/model/cart.store";
import { useOrderStore } from "@/src/pages/order/model/order.store";

export const useCartHydration = () => {
  useEffect(() => {
    const { hydrate, invalidate } = useCartStore.getState();
    const unsubscribe = useCartStore.subscribe((state, previous) => {
      if (state.revision !== previous.revision) {
        useOrderStore.setState(useOrderStore.getInitialState(), true);
        try {
          sessionStorage.removeItem("from_yookassa_ok");
        } catch {
          // Storage may be disabled.
        }
      }
    });
    const refresh = () => {
      void hydrate();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === SESSION_CHANGE || event.key === null) {
        invalidate();
        refresh();
      } else if (
        event.key === "cart" &&
        useCartStore.getState().profile === null
      ) {
        refresh();
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) refresh();
    };
    const onHide = () => {
      useCartStore.setState({ isHydrated: false });
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", onShow);
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisible);
    refresh();
    return () => {
      unsubscribe();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
};
