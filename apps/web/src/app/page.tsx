"use client";

import { trackRegistration } from "@/lib/marketing";
import type { FormEvent } from "react";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AccountStatusShell, AuthShell } from "@/components/app/auth-shells";
import { LoadingState } from "@/components/loading-state";
import { useSession } from "@/components/app/session-provider";
import { useTrafficView } from "@/components/website-analytics";
import { apiRequest, authHeaders, getUserErrorMessage } from "@/lib/api";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/auth-constraints";
import { getPendingEventCheckout } from "@/lib/pending-event-checkout";
import type { AuthResponse, StreetzUser } from "@/lib/types";

function getDefaultRoute(user: StreetzUser) {
  return user.role === "ADMIN" ? "/admin" : "/events";
}

function getSafeNextPath(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return null;
  }

  return value;
}

function getAuthValidationMessage(options: {
  authMode: "login" | "register";
  displayName: string;
  email: string;
  password: string;
  ageConfirmed: boolean;
}) {
  const email = options.email.trim();

  if (options.authMode === "register") {
    const displayName = options.displayName.trim();

    if (displayName.length < 2) {
      return "Display name must be at least 2 characters.";
    }

    if (displayName.length > 80) {
      return "Display name must be 80 characters or fewer.";
    }

    if (!options.ageConfirmed) {
      return "Confirm that you are 18 or older to create an account.";
    }
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return "Enter a valid email address.";
  }

  if (options.password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }

  if (options.password.length > PASSWORD_MAX_LENGTH) {
    return `Password must be ${PASSWORD_MAX_LENGTH} characters or fewer.`;
  }

  return null;
}

function LoadingShell() {
  return (
    <main className="grid min-h-screen place-items-center bg-surface px-4 text-ink">
      <LoadingState label="Loading" />
    </main>
  );
}

function HomeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = getSafeNextPath(searchParams.get("next"));
  const isAuthEntry = Boolean(nextPath || searchParams.get("mode") || searchParams.get("passwordReset") === "1");
  const { status, token, user, setSession, updateSessionUser, logout: clearSession } = useSession();
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);
  const [isSubmittingAccount, setIsSubmittingAccount] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const showsAccountScreen = Boolean(user && user.accountStatus !== "ACTIVE");
  useTrafficView(showsAccountScreen ? "account" : null, "OTHER");

  useEffect(() => {
    if (status === "unauthenticated" && !isAuthEntry) {
      router.replace("/events");
    }
  }, [isAuthEntry, router, status]);

  useEffect(() => {
    if (searchParams.get("mode") !== "create") {
      return undefined;
    }

    const timer = window.setTimeout(() => setAuthMode("register"), 0);

    return () => window.clearTimeout(timer);
  }, [searchParams]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const url = new URL(window.location.href);

    if (url.searchParams.get("passwordReset") === "1") {
      url.searchParams.delete("passwordReset");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
      const timer = window.setTimeout(() => {
        setMessage("Password updated. Log in with your new password.");
      }, 0);

      return () => window.clearTimeout(timer);
    }

    return undefined;
  }, []);

  useEffect(() => {
    if (status !== "authenticated" || user?.accountStatus !== "ACTIVE") return;

    const checkout = getPendingEventCheckout();
    const eventPath = checkout ? `/events/${encodeURIComponent(checkout.eventId)}` : null;
    if (user.role === "USER" && eventPath && (!nextPath || nextPath === "/events" || nextPath === eventPath)) {
      router.replace(eventPath);
    } else {
      router.replace(nextPath ?? getDefaultRoute(user));
    }
  }, [nextPath, router, status, user]);

  async function handleAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);

    const validationMessage = getAuthValidationMessage({ authMode, displayName, email, password, ageConfirmed });

    if (validationMessage) {
      setMessage(validationMessage);
      return;
    }

    setIsSubmittingAuth(true);

    try {
      const payload = authMode === "register"
        ? { displayName: displayName.trim(), email: email.trim(), password, ageConfirmed }
        : { email: email.trim(), password };
      const auth = await apiRequest<AuthResponse>(`/auth/${authMode}`, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      setSession(auth.accessToken, auth.user);
      if (authMode === "register") trackRegistration();
      setPassword("");
    } catch (error) {
      setMessage(getUserErrorMessage(error));
    } finally {
      setIsSubmittingAuth(false);
    }
  }

  async function reactivateAccount() {
    if (!token) {
      setMessage("Please log in again.");
      return;
    }

    setIsSubmittingAccount(true);
    setMessage(null);

    try {
      const nextUser = await apiRequest<StreetzUser>("/auth/account/reactivate", {
        method: "POST",
        headers: authHeaders(token),
      });

      updateSessionUser(() => nextUser);
    } catch (error) {
      setMessage(getUserErrorMessage(error));
    } finally {
      setIsSubmittingAccount(false);
    }
  }

  function logout() {
    clearSession();
    setAuthMode("login");
  }

  if (status === "checking") {
    return <LoadingShell />;
  }

  if (!user) {
    if (!isAuthEntry) {
      return <LoadingShell />;
    }

    return (
      <AuthShell
        authMode={authMode}
        displayName={displayName}
        email={email}
        password={password}
        ageConfirmed={ageConfirmed}
        message={message}
        isSubmitting={isSubmittingAuth}
        onModeChange={setAuthMode}
        onDisplayNameChange={setDisplayName}
        onEmailChange={setEmail}
        onPasswordChange={setPassword}
        onAgeConfirmedChange={setAgeConfirmed}
        onSubmit={handleAuthSubmit}
      />
    );
  }

  if (user.accountStatus !== "ACTIVE") {
    return (
      <AccountStatusShell
        user={user}
        message={message}
        isSubmitting={isSubmittingAccount}
        onReactivate={() => void reactivateAccount()}
        onLogout={logout}
      />
    );
  }

  return <LoadingShell />;
}

export default function Home() {
  return (
    <Suspense fallback={<LoadingShell />}>
      <HomeContent />
    </Suspense>
  );
}
