"use client";

import { create } from "zustand";

import { authApi } from "@/src/entities/user/api";
import { ApiError } from "@/src/shared/api/api-client";

import { cartApi } from "../api/cartApi";
import { sessionCart } from "../lib/sessionCart";
import { CartItem } from "./cart.types";

type CartState = {
  items: CartItem[];
  authenticated: boolean;
  isHydrated: boolean;
  isLoading: boolean;

  hydrate: () => Promise<void>;
  /* eslint-disable no-unused-vars */
  addItem: (item: CartItem) => Promise<void>;
  removeItem: (item: CartItem) => Promise<void>;
  syncWithServer: () => Promise<void>;
  clearLocalCart: () => void;
  reset: () => void;
};

export const useCartStore = create<CartState>((set, get) => ({
  items: [],
  authenticated: false,
  isHydrated: false,
  isLoading: false,

  hydrate: async () => {
    if (get().isHydrated || get().isLoading) return;
    set({ isLoading: true });
    try {
      await authApi.getProfile();
      set({ authenticated: true });
      const cart = await cartApi.getCart();
      set({ items: cart.items, authenticated: true, isHydrated: true });
    } catch (error) {
      const guest =
        !get().authenticated &&
        error instanceof ApiError &&
        [401, 403].includes(error.status);
      set({
        items: guest ? sessionCart.get() : [],
        authenticated: false,
        isHydrated: guest,
      });
    } finally {
      set({ isLoading: false });
    }
  },

  addItem: async item => {
    const { authenticated } = get();
    const currentItems = get().items;

    const exists = currentItems.some(
      i => i.product_id === item.product_id && i.size === item.size
    );
    if (exists) return;

    const optimisticItems = [...currentItems, item];
    set({ items: optimisticItems, isLoading: true });

    if (authenticated) {
      try {
        await cartApi.addItem(item);
        set({ isLoading: false });
      } catch (error) {
        if (error instanceof ApiError && [401, 403].includes(error.status)) {
          set({ items: [], authenticated: false, isLoading: false });
          return;
        }
        set({ items: currentItems, isLoading: false });
      }
    } else {
      sessionCart.save(optimisticItems);
      set({ isLoading: false });
    }
  },

  removeItem: async (item: CartItem) => {
    const { authenticated } = get();
    const currentItems = get().items;

    const optimisticItems = currentItems.filter(
      i => !(i.product_id === item.product_id && i.size === item.size)
    );

    if (optimisticItems.length === currentItems.length) return;

    set({ items: optimisticItems, isLoading: true });

    if (authenticated) {
      try {
        await cartApi.removeItem(item);
        set({ isLoading: false });
      } catch (error) {
        if (error instanceof ApiError && [401, 403].includes(error.status)) {
          set({ items: [], authenticated: false, isLoading: false });
          return;
        }
        set({ items: currentItems, isLoading: false });
      }
    } else {
      sessionCart.save(optimisticItems);
      set({ isLoading: false });
    }
  },

  syncWithServer: async () => {
    await authApi.getProfile();
    set({ authenticated: true });
    const localItems = sessionCart.get();
    set({ isLoading: true });
    try {
      for (const item of localItems) {
        await cartApi.addItem(item);
        sessionCart.save(
          sessionCart.remove({
            items: sessionCart.get(),
            id: item.product_id,
            size: item.size,
          })
        );
      }
      const cart = await cartApi.getCart();
      set({ items: cart.items, isHydrated: true });
    } catch (error) {
      set({ items: [], authenticated: false });
      throw error;
    } finally {
      set({ isLoading: false });
    }
  },

  clearLocalCart: () => {
    sessionCart.clear();
    set({ items: [] });
  },

  reset: () => {
    sessionCart.clear();
    set({
      items: [],
      authenticated: false,
      isHydrated: false,
      isLoading: false,
    });
  },
}));
