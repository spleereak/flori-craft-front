"use client";

import { create } from "zustand";
import { combine } from "zustand/middleware";

import { authApi } from "@/src/entities/user/api";
import type {
  ProfileResponse,
  VerifyResponse,
} from "@/src/entities/user/api/authApi";
import { ApiError } from "@/src/shared/api/api-client";

import { cartApi } from "../api/cartApi";
import { sessionCart } from "../lib/sessionCart";
import type { CartItem } from "./cart.types";

export const SESSION_CHANGE = "fc:account-change";

// Cookie rotation and cart writes share the same origin-wide queue. We still
// check the principal after CSRF bootstrap in case a tab missed a notification.
function exclusive<T>(work: () => Promise<T>) {
  return navigator.locks
    ? navigator.locks.request("fc:customer", work)
    : work();
}

async function readProfile(signal: AbortSignal) {
  try {
    const profile = await authApi.getProfile(signal);
    if (!profile?.phone) throw new Error("Missing profile");
    return profile;
  } catch (error) {
    if (error instanceof ApiError && [401, 403].includes(error.status))
      return null;
    throw error;
  }
}

const empty = {
  items: [] as CartItem[],
  profile: undefined as ProfileResponse | null | undefined,
  isHydrated: false,
  isLoading: false,
  unavailable: false,
};

export const useCartStore = create(
  combine({ ...empty, revision: 0 }, (set, get) => {
    let session = new AbortController();
    let reading: AbortController | undefined;
    let changing = false;
    let refreshPending = false;

    function finishChange() {
      changing = false;
      // A storage event or BFCache restore may have invalidated this tab mid-rotation.
      if (refreshPending) {
        refreshPending = false;
        if (!get().isHydrated) void hydrate();
      }
    }

    function invalidate() {
      session.abort();
      session = new AbortController();
      reading?.abort();
      set({ ...empty, revision: get().revision + 1 });
    }

    function notify() {
      try {
        // An opaque notification only. Never persist a customer or session identifier.
        localStorage.setItem(SESSION_CHANGE, crypto.randomUUID());
      } catch {
        // Restricted storage: focus and write checks still consult the server.
      }
    }

    async function hydrate(retry = true) {
      if (changing) {
        refreshPending = true;
        return;
      }
      if (get().isLoading) {
        set({ isHydrated: false });
        return;
      }
      reading?.abort();
      reading = new AbortController();
      const { signal } = reading;
      const previous = get().profile;
      set({ isHydrated: false, unavailable: false });
      try {
        const profile = await readProfile(signal);
        if (signal.aborted) return;
        const items = profile
          ? (await cartApi.getCart(signal)).items
          : sessionCart.get();
        // A cookie can be replaced while the basket GET is in flight.
        if (profile && (await readProfile(signal))?.phone !== profile.phone) {
          if (!signal.aborted) {
            if (!retry) throw new Error("Identity unstable");
            invalidate();
            await hydrate(false);
          }
          return;
        }
        if (signal.aborted) return;
        if (previous !== undefined && previous?.phone !== profile?.phone)
          invalidate();
        set({ profile, items, isHydrated: true });
      } catch {
        if (!signal.aborted) set({ unavailable: true });
      }
    }

    function guard(owner: ProfileResponse | null) {
      const { signal } = session;
      return {
        signal,
        beforeSend: async () => {
          const current = await readProfile(signal);
          if (signal.aborted || current?.phone !== owner?.phone)
            throw new Error("Account changed");
        },
      };
    }

    async function changeItem(item: CartItem, add: boolean) {
      const { isHydrated, isLoading, profile, items } = get();
      if (!isHydrated || isLoading || changing || profile === undefined) return;
      const exists = items.some(
        i => i.product_id === item.product_id && i.size === item.size
      );
      if (exists === add) return;
      const options = guard(profile);
      set({ isLoading: true });
      try {
        await exclusive(async () => {
          if (options.signal.aborted) return;
          if (profile) {
            if (add) await cartApi.addItem(item, options);
            else await cartApi.removeItem(item, options);
          } else {
            await options.beforeSend();
            if (options.signal.aborted) return;
            const guest = sessionCart.get();
            const updated = add
              ? sessionCart.add(guest, item)
              : sessionCart.remove({
                  items: guest,
                  id: item.product_id,
                  size: item.size,
                });
            sessionCart.save(updated);
            set({ items: updated });
          }
        });
      } catch {
        // Unknown write results must be reconciled with the current owner, never replayed.
        if (!options.signal.aborted) set({ isHydrated: false });
      } finally {
        if (!options.signal.aborted) {
          set({ isLoading: false });
          if (profile || !get().isHydrated) await hydrate();
        }
      }
    }

    return {
      hydrate,
      invalidate,
      addItem: (item: CartItem) => changeItem(item, true),
      removeItem: (item: CartItem) => changeItem(item, false),
      logout: async () => {
        if (changing) throw new Error("Session update pending");
        changing = true;
        const signal = session.signal;
        try {
          await exclusive(async () => {
            signal.throwIfAborted();
            await authApi.logout(signal);
            if (!signal.aborted) {
              invalidate();
              notify();
              set({
                profile: null,
                items: sessionCart.get(),
                isHydrated: true,
              });
            }
          });
        } finally {
          finishChange();
        }
      },
      signIn: async (verify: () => Promise<VerifyResponse>) => {
        if (changing) throw new Error("Session update pending");
        changing = true;
        try {
          await exclusive(async () => {
            const user = await verify();
            invalidate();
            const options = guard(user);
            try {
              for (const item of sessionCart.get()) {
                await cartApi.addItem(item, options);
                if (options.signal.aborted) return;
                sessionCart.save(
                  sessionCart.remove({
                    items: sessionCart.get(),
                    id: item.product_id,
                    size: item.size,
                  })
                );
              }
            } catch {
              // The account is already verified. Leave unacknowledged items in guest storage.
              set({ unavailable: true });
            } finally {
              if (!options.signal.aborted) notify();
            }
          });
        } finally {
          finishChange();
        }
      },
    };
  })
);
