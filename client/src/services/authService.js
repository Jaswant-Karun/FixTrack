import api from "./api";

export async function fetchCurrentUser() {
  const { data } = await api.get("/auth/me");
  return data.data.user;
}

export async function loginUser(credentials) {
  const { data } = await api.post("/auth/login", credentials);
  return data.data.user;
}

export async function registerUser(details) {
  const { data } = await api.post("/auth/register", details);
  return data.data.user;
}

export async function logoutUser() {
  await api.post("/auth/logout");
}

export async function updateUserProfile(updates) {
  const { data } = await api.patch("/auth/profile", updates);
  return data.data.user;
}
