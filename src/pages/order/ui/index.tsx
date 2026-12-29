"use client";

import { addYears, startOfDay } from "date-fns";
import { Loader2 } from "lucide-react";

import { ReactNode, useEffect, useMemo, useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { useCartStore } from "@/src/entities/cart/model/cart.store";
import { CartItem } from "@/src/entities/cart/model/cart.types";
import { categoryApi } from "@/src/entities/category/api";
import { OrderBody, orderApi } from "@/src/entities/order/api/orderApi";
import { productsApi } from "@/src/entities/products/api";
import {
  DateRestrictions,
  getMothersDayProductIds,
  isOrderDateDisabled,
} from "@/src/pages/order/lib/deliveryDateRules";
import { ApiError } from "@/src/shared/api/api-client";
import { formatPrice, formatProduct } from "@/src/shared/lib/utils/helpers";

import { AddressBlock } from "../components/AddressBlock";
import type { AddressBlockField } from "../components/AddressBlock/ui";
import { CartBlock } from "../components/CartBlock";
import { DeliveryTypeTabs } from "../components/DeliveryTypeTabs";
import { PostCardBlock } from "../components/PostCardBlock/ui";
import { RecipientBlock } from "../components/RecipientBlock";
import { SenderBlock } from "../components/SenderBlock/ui";
import { type DeliveryType, TIME_SLOT_TO_API } from "../model/order.store";
import { useOrderStore } from "../model/order.store";

const CHECKOUT_ATTEMPT_KEY = "fc:checkout-attempt:v1";
const CHECKOUT_ENABLED = process.env.NEXT_PUBLIC_CHECKOUT_ENABLED === "true";

interface CheckoutAttempt {
  idempotencyKey: string;
  body: OrderBody;
}

function readCheckoutAttempt(): CheckoutAttempt | null {
  try {
    const raw = sessionStorage.getItem(CHECKOUT_ATTEMPT_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<CheckoutAttempt>;
    if (
      typeof value.idempotencyKey !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        value.idempotencyKey
      ) ||
      !value.body ||
      !Array.isArray(value.body.cartItems)
    ) {
      sessionStorage.removeItem(CHECKOUT_ATTEMPT_KEY);
      return null;
    }
    return value as CheckoutAttempt;
  } catch {
    return null;
  }
}

function validatedPaymentUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    const trustedPaymentHost =
      url.hostname === "yookassa.ru" ||
      url.hostname.endsWith(".yookassa.ru") ||
      url.hostname === "yoomoney.ru" ||
      url.hostname.endsWith(".yoomoney.ru");
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      !trustedPaymentHost
    )
      return null;
    return url.toString();
  } catch {
    return null;
  }
}

function formatApiDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function normalizePhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 11 && digits.startsWith("7") ? `+${digits}` : phone;
}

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
  const { items, isHydrated, profile } = useCartStore();
  const {
    sender,
    recipient,
    delivery,
    deliveryType,
    deliveryZone,
    postcard,
    setDeliveryType,
    setDelivery,

    getDeliveryPrice,
  } = useOrderStore();
  const router = useRouter();

  const userData = profile ?? undefined;
  const isAuth = !!userData;
  const [errors, setErrors] = useState<OrderErrors>({});
  const [checkoutAttempt, setCheckoutAttempt] =
    useState<CheckoutAttempt | null>(null);
  const [checkoutMessage, setCheckoutMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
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
      .catch(() => {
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
    const attempt = readCheckoutAttempt();
    if (attempt) queueMicrotask(() => setCheckoutAttempt(attempt));
  }, []);

  useEffect(() => {
    if (isHydrated && !items.length) router.replace("/cart");
  }, [router, isHydrated, items.length]);

  const submitCheckout = async () => {
    if (!CHECKOUT_ENABLED || submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    setCheckoutMessage("");
    try {
      let attempt = checkoutAttempt ?? readCheckoutAttempt();
      if (!attempt) {
        const nextErrors: OrderErrors = {};
        if (!items.length) nextErrors.cart = "Добавьте товары в заказ";
        if (!delivery.date) nextErrors.date = "Выберите дату";
        if (!delivery.time) nextErrors.time = "Выберите время";
        const senderName = isAuth ? (userData?.name ?? "") : sender.name;
        const senderPhone = isAuth ? (userData?.phone ?? "") : sender.phone;
        if (deliveryType === "delivery" && !isAuth) {
          if (!senderName.trim())
            nextErrors.senderName = "Укажите имя отправителя";
          if (!/^\+?[1-9][0-9]{9,14}$/.test(normalizePhone(senderPhone)))
            nextErrors.senderPhone = "Укажите номер телефона отправителя";
        }
        if (deliveryType === "delivery" && !delivery.fullAddress.trim())
          nextErrors.address = "Укажите адрес доставки";
        if (!recipient.name.trim())
          nextErrors.recipientName = "Укажите имя получателя";
        if (!/^\+?[1-9][0-9]{9,14}$/.test(normalizePhone(recipient.phone)))
          nextErrors.recipientPhone = "Укажите номер телефона получателя";
        if (Object.keys(nextErrors).length) {
          setErrors(nextErrors);
          setCheckoutMessage("Проверьте данные заказа перед оплатой.");
          return;
        }

        const cartItems = items.map(item => ({
          productId: item.product_id,
          title: item.title,
          size: item.size ?? "",
          price: String(item.price),
          image: item.image,
          quantity: 1,
        }));
        const senderData = {
          name: deliveryType === "pickup" ? recipient.name : senderName,
          phoneNumber: normalizePhone(
            deliveryType === "pickup" ? recipient.phone : senderPhone
          ),
        };
        const deliveryPriceValue =
          deliveryType === "pickup" ? 0 : getDeliveryPrice();
        const common = {
          cartItems,
          sender: senderData,
          postcard: postcard || "",
          deliveryPrice: String(deliveryPriceValue ?? 0),
          cartPrice: String(items.reduce((sum, item) => sum + item.price, 0)),
          fullPrice: String(
            items.reduce((sum, item) => sum + item.price, 0) +
              (deliveryPriceValue ?? 0)
          ),
        };
        const date = formatApiDate(delivery.date!);
        const time = TIME_SLOT_TO_API[delivery.time];
        if (!time) {
          setCheckoutMessage("Выберите доступное время доставки.");
          return;
        }
        const body: OrderBody =
          deliveryType === "pickup"
            ? {
                ...common,
                deliveryType: "pickup",
                pickup: {
                  recipientName: recipient.name.trim(),
                  recipientPhone: normalizePhone(recipient.phone),
                  date,
                  time,
                },
              }
            : {
                ...common,
                deliveryType: "delivery",
                delivery: {
                  fullAddress: delivery.fullAddress.trim(),
                  apartment: delivery.apartment,
                  entrance: delivery.entrance,
                  floor: delivery.floor,
                  intercom: delivery.intercom,
                  date,
                  time,
                  district: deliveryZone,
                },
                recipient: {
                  name: recipient.name.trim(),
                  phoneNumber: normalizePhone(recipient.phone),
                },
              };
        attempt = { idempotencyKey: crypto.randomUUID(), body };
        sessionStorage.setItem(CHECKOUT_ATTEMPT_KEY, JSON.stringify(attempt));
        setCheckoutAttempt(attempt);
      }

      const response = await orderApi.createOrder(
        attempt.body,
        attempt.idempotencyKey
      );
      const paymentUrl = validatedPaymentUrl(response.payment_url);
      if (!paymentUrl) {
        setCheckoutMessage(
          "Платёж создан, но ссылка не прошла проверку. Повторите попытку позже."
        );
        return;
      }
      window.location.assign(paymentUrl);
    } catch (error) {
      const apiError = error instanceof ApiError ? error : null;
      const code =
        apiError?.responseBody &&
        typeof apiError.responseBody === "object" &&
        "error" in apiError.responseBody
          ? String(apiError.responseBody.error)
          : "";
      if (apiError?.status === 409 && code === "manual_quotation_required") {
        sessionStorage.removeItem(CHECKOUT_ATTEMPT_KEY);
        setCheckoutAttempt(null);
        setCheckoutMessage(
          "Для этого адреса нужна индивидуальная стоимость доставки. Менеджер свяжется с вами."
        );
      } else if (apiError?.status === 409) {
        setCheckoutMessage(
          "Этот заказ уже связан с другой попыткой. Обратитесь в поддержку перед повторной оплатой."
        );
      } else if (apiError?.status === 503 && code === "checkout_disabled") {
        setCheckoutMessage(
          "Оформление заказов временно недоступно. Ваш заказ сохранён для повтора."
        );
      } else if (
        apiError?.status === 503 &&
        code === "payment_creation_unconfirmed"
      ) {
        setCheckoutMessage(
          "Платёж пока не подтверждён. Повторите эту же попытку позже; новый заказ не создан."
        );
      } else if (apiError?.status === 401 || apiError?.status === 403) {
        setCheckoutMessage(
          "Сессия истекла. Войдите снова, затем повторите эту попытку."
        );
      } else if (apiError?.status === 503) {
        setCheckoutMessage(
          "Не удалось подтвердить стоимость заказа. Повторите эту же попытку позже."
        );
      } else {
        if (apiError?.status === 400) {
          sessionStorage.removeItem(CHECKOUT_ATTEMPT_KEY);
          setCheckoutAttempt(null);
        }
        setCheckoutMessage(
          "Не удалось оформить заказ. Повторите эту же попытку."
        );
      }
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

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
              {!CHECKOUT_ENABLED ? (
                <p role="status">
                  Оформление заказов временно недоступно. Товары сохранены в
                  корзине.
                </p>
              ) : (
                <p role="status" aria-live="polite">
                  {checkoutMessage ||
                    (checkoutAttempt
                      ? "Сохранена предыдущая попытка. Продолжите её, чтобы не создавать новый платёж."
                      : "После оформления вы перейдёте на защищённую страницу оплаты.")}
                </p>
              )}
              <button
                type="button"
                disabled={!CHECKOUT_ENABLED || isSubmitting}
                onClick={submitCheckout}
                className="bg-brown h-48 rounded-md text-white disabled:opacity-60"
              >
                {isSubmitting
                  ? "Оформляем…"
                  : checkoutAttempt
                    ? "Продолжить оплату"
                    : "Оформить заказ"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
