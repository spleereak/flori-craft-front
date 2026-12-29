import type { Dispatch } from "react";

import { DeliveryZoneType } from "@/src/pages/order/model/order.store";

export interface DeliveryZoneSelectProps {
  value: DeliveryZoneType;
  onChange: Dispatch<DeliveryZoneType>;
  className?: string;
}
