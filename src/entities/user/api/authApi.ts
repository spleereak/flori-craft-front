import { api } from "@/src/shared/api";

const authBase = "custom_auth";

export interface SendSmsRequest {
  phone: string;
}

export interface SendSmsResponse {
  status: string;
}

export interface VerifyRegisterRequest {
  phone: string;
  code: string;
  name: string;
  gender: string;
}

export interface VerifyLoginRequest {
  phone: string;
  code: string;
}

export interface VerifyResponse {
  id: number;
  phone: string;
  name: string;
  gender: string;
}

export interface ProfileResponse {
  phone: string;
  name: string;
}

export const authApi = {
  sendSms: (data: SendSmsRequest) =>
    api.post<SendSmsResponse>(`/${authBase}/send_sms/`, data),
  verifyRegister: (data: VerifyRegisterRequest) =>
    api.post<VerifyResponse>(`/${authBase}/verify_register/`, data),
  verifyLogin: (data: VerifyLoginRequest) =>
    api.post<VerifyResponse>(`/${authBase}/verify_login/`, data),
  logout: async (signal: AbortSignal) => {
    const result = await api.post<{ status: string }>(
      `/${authBase}/logout/`,
      undefined,
      { expectedStatus: 200, signal }
    );
    if (result?.status !== "ok" || Object.keys(result).length !== 1)
      throw new Error("Logout not confirmed");
  },
  getProfile: (signal?: AbortSignal) =>
    api.get<ProfileResponse>(`/${authBase}/profile/`, {
      cache: "no-store",
      signal,
    }),
};
