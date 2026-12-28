"use client";

import { addYears, startOfDay } from "date-fns";
import { Loader2 } from "lucide-react";

import { ReactNode, useEffect, useMemo, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { useCartStore } from "@/src/entities/cart/model/cart.store";
import { CartItem } from "@/src/entities/cart/model/cart.types";
import { categoryApi } from "@/src/entities/category/api";
import { productsApi } from "@/src/entities/products/api";
import { authApi } from "@/src/entities/user/api";
import {
  DateRestrictions,
  getMothersDayProductIds,
  isOrderDateDisabled,
} from "@/src/pages/order/lib/deliveryDateRules";
import { formatPrice, formatProduct } from "@/src/shared/lib/utils/helpers";

import { AddressBlock } from "../components/AddressBlock";
import type { AddressBlockField } from "../components/AddressBlock/ui";
import { CartBlock } from "../components/CartBlock";
import { DeliveryTypeTabs } from "../components/DeliveryTypeTabs";
import { PostCardBlock } from "../components/PostCardBlock/ui";
import { RecipientBlock } from "../components/RecipientBlock";
import { SenderBlock } from "../components/SenderBlock/ui";
import type { DeliveryType } from "../model/order.store";
import { useOrderStore } from "../model/order.store";

interface OrderErrors {
  cart?: string;
  address?: string;
  date?: string;
  time?: string;
  senderName?: string;
  senderPhone?: string;
  recipientName?: string;
  recipientPhone?: string;
  checkbox?: string;
}

interface OrderBlock {
  key: string;
  name: string;
  visible: boolean;
  render: () => ReactNode;
}

interface UserData {
  name: string;
  phone: string;
}

const useOrderBlocks = (
  items: CartItem[],
  isAuth: boolean,
  errors: OrderErrors,
  // eslint-disable-next-line no-unused-vars -- type-only param for clearError signature
  clearError: (key: keyof OrderErrors) => void,
  userData: UserData | undefined,
  deliveryType: DeliveryType,
  dateRestrictions: DateRestrictions
): OrderBlock[] => {
  return useMemo(
    () => [
      {
        key: "cart",
        name: "Заказ",
        visible: true,
        render: () => <CartBlock items={items} error={errors.cart} />,
      },
      {
        key: "address",
        name: deliveryType === "pickup" ? "Самовывоз" : "Доставка",
        visible: true,
        render: () => (
          <AddressBlock
            mode={deliveryType}
            dateRestrictions={dateRestrictions}
            errors={{
              address: errors.address,
              date: errors.date,
              time: errors.time,
              name: errors.recipientName,
              phone: errors.recipientPhone,
            }}
            onFieldChange={(field: AddressBlockField) => {
              if (field === "name") clearError("recipientName");
              else if (field === "phone") clearError("recipientPhone");
              else clearError(field);
            }}
          />
        ),
      },
      {
        key: "sender",
        name: "Отправитель",
        visible: !isAuth && deliveryType === "delivery",
        render: () => (
          <SenderBlock
            errors={{
              name: errors.senderName,
              phone: errors.senderPhone,
            }}
            onFieldChange={field =>
              clearError(field === "name" ? "senderName" : "senderPhone")
            }
          />
        ),
      },
      {
        key: "recipient",
        name: "Получатель",
        visible: deliveryType === "delivery",
        render: () => (
          <RecipientBlock
            isAuth={isAuth}
            userData={userData}
            errors={{
              name: errors.recipientName,
              phone: errors.recipientPhone,
            }}
            onFieldChange={field =>
              clearError(field === "name" ? "recipientName" : "recipientPhone")
            }
          />
        ),
      },
      {
        key: "postcard",
        name: "Открытка",
        visible: true,
        render: () => <PostCardBlock />,
      },
    ],
    [
      items,
      isAuth,
      errors,
      clearError,
      userData,
      deliveryType,
      dateRestrictions,
    ]
  );
};

export default function OrderPage() {
  const { items, isHydrated } = useCartStore();
  const {
    delivery,

    deliveryType,
    setDeliveryType,
    setDelivery,

    getDeliveryPrice,
  } = useOrderStore();
  const router = useRouter();

  const isAuth = useCartStore(state => state.authenticated);
  const [errors, setErrors] = useState<OrderErrors>({});
  const [userData, setUserData] = useState<UserData>();
  const [categoryCheck, setCategoryCheck] = useState<{
    status: DateRestrictions["status"];
    mothersDayProductIds: ReadonlySet<string>;
  }>({ status: "loading", mothersDayProductIds: new Set() });

  // У CartItem нет категории: проверяем по актуальному каталогу, включая товары
  // из старых корзин и товары, которые входят сразу в несколько категорий.
  useEffect(() => {
    let active = true;
    Promise.all([
      productsApi.getCategories(),
      categoryApi.getEditableCategories(),
    ])
      .then(([response, displayedCategories]) => {
        if (!Array.isArray(response.categories)) {
          throw new Error("Категории товаров не получены");
        }
        if (active) {
          setCategoryCheck({
            status: "ready",
            mothersDayProductIds: getMothersDayProductIds(
              response.categories,
              displayedCategories
            ),
          });
        }
      })
      .catch(error => {
        console.error("Не удалось проверить категории товаров:", error);
        if (active) {
          // Если каталог недоступен, нельзя пропускать проверку ограничений.
          setCategoryCheck({
            status: "error",
            mothersDayProductIds: new Set(),
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const hasMothersDayProducts = items.some(item =>
    categoryCheck.mothersDayProductIds.has(item.product_id)
  );
  const dateRestrictions: DateRestrictions = {
    status: categoryCheck.status,
    hasMothersDayProducts,
  };

  // Выбранная ранее дата могла стать недоступной после изменения корзины.
  useEffect(() => {
    if (dateRestrictions.status !== "ready" || !delivery.date) return;
    const today = startOfDay(new Date());
    if (
      isOrderDateDisabled(
        delivery.date,
        today,
        addYears(today, 1),
        dateRestrictions.hasMothersDayProducts
      )
    ) {
      setDelivery({ date: undefined, time: "" });
    }
  }, [
    dateRestrictions.status,
    dateRestrictions.hasMothersDayProducts,
    delivery.date,
    setDelivery,
  ]);

  useEffect(() => {
    if (isHydrated && !items.length) router.replace("/cart");
  }, [router, isHydrated, items.length]);

  useEffect(() => {
    if (isAuth)
      authApi
        .getProfile()
        .then(profile => {
          setUserData({ name: profile.name, phone: profile.phone });
        })
        .catch(() => router.replace("/auth"));
  }, [isAuth, router]);

  const clearError = (key: keyof OrderErrors) => {
    setErrors(prev => {
      if (!prev[key]) return prev;
      const { ...rest } = prev;
      return rest;
    });
  };

  const blocks = useOrderBlocks(
    items,
    isAuth,
    errors,
    clearError,
    userData,
    deliveryType,
    dateRestrictions
  );

  const productsPrice = items.reduce(
    (acc, product) => Number(product.price) + acc,
    0
  );
  const deliveryPrice = getDeliveryPrice();

  if (!isHydrated || !items.length) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-white">
        <Loader2 className="text-brown h-48 w-48 animate-spin" />
      </div>
    );
  }

  return (
    <div className="desktop:gap-60 gap-25 desktop:px-90 desktop:pb-160 pb-86 flex flex-col px-16 pt-40">
      <div className="desktop:gap-20 desktop:mb-47 mb-25 flex flex-row items-center gap-10">
        <Link href="/" className="caption text-grey-for-text">
          Главная
        </Link>
        <p className="caption text-grey-for-text">{">"}</p>
        <Link href="/cart" className="caption text-grey-for-text">
          Корзина
        </Link>
        <p className="caption text-grey-for-text">{">"}</p>
        <p className="caption">Оформление заказа</p>
      </div>
      <div className="desktop:gap-51 flex flex-col gap-20">
        <h1 className="h1">Оформление заказа</h1>
        <div className="desktop:gap-87 desktop:flex-row flex flex-col gap-40">
          <div className="desktop:max-w-1222 desktop:gap-30 flex w-full flex-col gap-40">
            {blocks
              .filter(block => block.visible)
              .map((block, index) => (
                <div
                  key={block.key}
                  className="desktop:gap-30 flex flex-col gap-20"
                >
                  {block.key === "address" && (
                    <DeliveryTypeTabs
                      activeType={deliveryType}
                      onDeliveryClick={() => setDeliveryType("delivery")}
                      onPickupClick={() => setDeliveryType("pickup")}
                    />
                  )}
                  <div className="bg-light-grey py-10.5 max-desktop:-mx-16 desktop:p-16 desktop:rounded-2xl flex flex-row gap-14 px-16">
                    <p className="text_p border-r border-black pr-14">
                      {index + 1}
                    </p>
                    <p className="text_p">{block.name}</p>
                  </div>
                  {block.render()}
                </div>
              ))}
          </div>
          <div className="desktop:max-h-520 max-h-259 desktop:top-200 desktop:py-24 desktop:px-20 p-15 desktop:sticky desktop:max-w-431 bg-light-grey flex flex-col rounded-2xl shadow-[1px_1px_4px_0_rgba(0,0,0,0.1),-1px_-1px_4px_0_rgba(0,0,0,0.1)]">
            <div className="desktop:gap-34 desktop:mb-51 mb-23 flex flex-col gap-14">
              <div className="flex flex-row justify-between">
                <p className="caption text-grey-for-text">
                  {formatProduct(items.length)} на сумму:
                </p>
                <p className="text_p">{formatPrice(productsPrice)} ₽</p>
              </div>
              <div className="flex flex-row justify-between">
                <p className="caption text-grey-for-text">Доставка:</p>
                <p className="text_p">
                  {deliveryPrice !== null
                    ? `${formatPrice(deliveryPrice)} ₽`
                    : "Индивидуально"}
                </p>
              </div>
            </div>
            <div className="desktop:gap-22 desktop:mb-22 mb-15 flex flex-col gap-10">
              <h3 className="h3">Итого:</h3>
              <h3 className="h3">
                {formatPrice(productsPrice + (deliveryPrice ?? 0))} ₽
              </h3>
            </div>
            <div className="desktop:gap-26 flex flex-col gap-16">
              <p role="status">
                Оформление заказов временно недоступно. Товары сохранены в
                корзине.
              </p>
              <button
                type="button"
                disabled
                className="bg-brown h-48 rounded-md text-white opacity-60"
              >
                Оформить заказ
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
