const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

interface RegisterInput {
  email: string;
  username: string;
  password: string;
}

interface LoginInput {
  email: string;
  password: string;
}

const handleResponse = async <T>(res: Response): Promise<T> => {
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(body.error ?? `Erreur HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
};

export const authApi = {
  register: (data: RegisterInput): Promise<{ userId: string }> =>
    fetch(`${API_BASE}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then((r) => handleResponse(r)),

  login: (data: LoginInput): Promise<AuthTokens> =>
    fetch(`${API_BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then((r) => handleResponse(r)),

  refresh: (refreshToken: string): Promise<AuthTokens> =>
    fetch(`${API_BASE}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    }).then((r) => handleResponse(r)),

  me: (accessToken: string): Promise<{ user: { userId: string; username: string } }> =>
    fetch(`${API_BASE}/api/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    }).then((r) => handleResponse(r)),
};
