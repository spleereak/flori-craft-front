import { useState } from "react";

import { authApi } from "@/src/entities/user/api";

type AuthStep = "form" | "sms";

export const useAuth = () => {
  const [activeAuth, setActiveAuth] = useState<"register" | "login">(
    "register"
  );
  const [authStep, setAuthStep] = useState<AuthStep>("form");
  const [smsError, setSmsError] = useState("");
  const [userData, setUserData] = useState<{
    name: string;
    phone: string;
    gender: string;
  } | null>(null);

  const handleFormSuccess = async (data: {
    name: string;
    phone: string;
    gender: string;
  }) => {
    setSmsError("");
    try {
      await authApi.sendSms({ phone: data.phone });
      setUserData(data);
      setAuthStep("sms");
    } catch {
      setSmsError("Не удалось отправить код. Попробуйте позже.");
    }
  };

  const handleChangeAuthType = (type: "register" | "login") => {
    setActiveAuth(type);
    setAuthStep("form");
    setUserData(null);
  };

  return {
    smsError,
    activeAuth,
    authStep,
    userData,
    handleFormSuccess,
    handleChangeAuthType,
  };
};
