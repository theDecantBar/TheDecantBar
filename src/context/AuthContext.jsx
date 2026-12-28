import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { loginUser, registerUser, getProfile, googleAuthApi } from "../services/authApi";
import {
  USER_KEY,
  AUTH_EXPIRED_EVENT,
  clearStoredAuth,
  getValidStoredToken,
} from "../utils/authSession";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getValidStoredToken());

  const [user, setUser] = useState(() => {
    try {
      if (!getValidStoredToken()) return null;
      const savedUser = localStorage.getItem(USER_KEY);
      if (!savedUser) return null;
      const parsed = JSON.parse(savedUser);
      if (parsed) {
        parsed.isAdmin = Boolean(parsed.isAdmin || parsed.is_admin);
      }
      return parsed;
    } catch {
      return null;
    }
  });

  const [isLoading, setIsLoading] = useState(() => Boolean(token));

  const logout = useCallback(() => {
    setUser(null);
    setToken(null);
    clearStoredAuth();
  }, []);

  // Listen for global 401 token-expiration events from any API service
  useEffect(() => {
    const handleAuthExpired = () => {
      setUser(null);
      setToken(null);
      clearStoredAuth();
    };

    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    };
  }, []);

  // Validate or synchronize user profile on startup if a non-expired token exists
  useEffect(() => {
    async function verifySession() {
      const savedToken = getValidStoredToken();
      if (savedToken) {
        try {
          const res = await getProfile(savedToken);
          if (res?.user) {
            const userObj = {
              ...res.user,
              isAdmin: Boolean(res.user.isAdmin || res.user.is_admin),
            };
            setUser(userObj);
            setToken(savedToken);
            localStorage.setItem(USER_KEY, JSON.stringify(userObj));
          }
        } catch (err) {
          if (err?.status === 401) {
            console.warn("Session expired or invalid, logging out:", err.message);
            logout();
          } else {
            console.warn("Unable to verify session right now:", err.message);
          }
        }
      } else {
        setUser(null);
        setToken(null);
      }
      setIsLoading(false);
    }

    verifySession();
  }, [logout]);

  const loginWithToken = (userData, userToken) => {
    const userObj = {
      ...userData,
      isAdmin: Boolean(userData.isAdmin || userData.is_admin),
    };
    setUser(userObj);
    setToken(userToken);
    localStorage.setItem("tdb_token", userToken);
    localStorage.setItem("tdb_user", JSON.stringify(userObj));
    return userObj;
  };

  const loginWithGoogle = async (payload) => {
    const authResult = await googleAuthApi(payload);
    loginWithToken(authResult.user, authResult.token);
    return authResult;
  };

  const login = async (credentials) => {
    const data = await loginUser(credentials);
    const userObj = {
      ...data.user,
      isAdmin: Boolean(data.user.isAdmin || data.user.is_admin),
    };
    setUser(userObj);
    setToken(data.token);
    localStorage.setItem("tdb_token", data.token);
    localStorage.setItem("tdb_user", JSON.stringify(userObj));
    return data;
  };


  const register = async (userData) => {
    const data = await registerUser(userData);
    setUser(data.user);
    setToken(data.token);
    localStorage.setItem("tdb_token", data.token);
    localStorage.setItem("tdb_user", JSON.stringify(data.user));
    return data;
  };

  const updateUser = (updatedUser) => {
    setUser(updatedUser);
    localStorage.setItem("tdb_user", JSON.stringify(updatedUser));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!user && !!token,
        isLoading,
        login,
        loginWithToken,
        loginWithGoogle,
        register,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
