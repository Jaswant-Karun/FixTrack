import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || "";
    const isAuthCheck = url.includes("/auth/login") || url.includes("/auth/register") || url.includes("/auth/me");
    if (status === 401 && !isAuthCheck && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("fixtrack:unauthorized"));
    }
    return Promise.reject(error);
  },
);

export function cleanParams(params = {}) {
  return Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== "" && value !== undefined && value !== null),
  );
}

export function getErrorMessage(error) {
  return error.response?.data?.error?.message || error.message || "Something went wrong";
}

export default api;
