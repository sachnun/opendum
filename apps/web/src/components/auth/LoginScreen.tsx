import { Show, createMemo, createSignal, onCleanup, onMount, type JSX } from "solid-js";
import { useSearchParams } from "@solidjs/router";
import { startSignIn } from "~/lib/auth";
import { startTetrisBackground } from "~/lib/tetris-background";
import { UiIcon } from "~/components/ui/UiIcon";

type SocialProvider = "google";

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  OAuthAccountNotLinked:
    "We could not link this sign-in method to your existing account. Try your original provider once, then try again.",
  AccessDenied: "Access denied. Please try signing in again.",
  CredentialsSignin: "Local development sign in failed. Please try again.",
};

const PROVIDER_BUTTON_CLASS =
  "relative inline-flex size-10 shrink-0 cursor-pointer items-center justify-center gap-2 overflow-visible whitespace-nowrap rounded-full border border-border/70 bg-background/80 text-sm font-medium text-foreground shadow-none outline-none transition-all hover:bg-muted/60 hover:text-accent-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0";

export function LoginScreen(): JSX.Element {
  const [searchParams] = useSearchParams<{ redirect?: string; error?: string }>();
  const [loadingProvider, setLoadingProvider] = createSignal<SocialProvider | null>(null);
  let tetrisCanvas: HTMLCanvasElement | undefined;

  const redirectTarget = createMemo(() => {
    const redirect = searchParams.redirect;
    return typeof redirect === "string" && redirect.startsWith("/") && !redirect.startsWith("//") ? redirect : "/";
  });

  const authError = createMemo(() => {
    const error = searchParams.error;
    if (!error) return null;

    const decodedError = decodeURIComponent(error);
    return AUTH_ERROR_MESSAGES[decodedError] ?? "Sign in failed. Please try again.";
  });

  function continueWith(provider: SocialProvider) {
    setLoadingProvider(provider);
    startSignIn(provider, redirectTarget());
  }

  onMount(() => {
    if (!tetrisCanvas) return;
    const stop = startTetrisBackground(tetrisCanvas);
    onCleanup(stop);
  });

  return (
    <div class="relative flex h-dvh overflow-hidden bg-background">
      <canvas ref={tetrisCanvas} aria-hidden="true" class="pointer-events-none fixed inset-0 z-0 opacity-100" />
      <div
        class="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            "radial-gradient(circle at center, transparent 0%, oklch(0.145 0 0 / 0.18) 48%, var(--background) 100%)",
        }}
      />

      <div class="relative z-10 mx-auto flex h-full w-full max-w-md flex-col items-center justify-center px-4 text-center">
        <h1 class="text-3xl font-bold tracking-tighter sm:text-4xl">Opendum</h1>
        <p class="mt-4 font-mono text-sm text-muted-foreground">Your dummy, one proxy.</p>

        <Show when={authError()}>
          <div
            role="alert"
            class="relative mt-6 grid w-full grid-cols-[calc(var(--spacing)*4)_1fr] items-start gap-x-3 gap-y-0.5 rounded-lg border bg-card px-4 py-3 text-left text-sm text-destructive"
          >
            <UiIcon name="i-lucide-circle-alert" class="size-4 translate-y-0.5 text-current" />
            <div class="col-start-2 grid justify-items-start gap-1 text-sm text-destructive/90">{authError()}</div>
          </div>
        </Show>

        <div class="mt-8 flex flex-col items-center gap-3">
          <div class="flex items-center justify-center gap-3">
            <button
              type="button"
              aria-label="Continue with Google"
              disabled={loadingProvider() !== null}
              class={PROVIDER_BUTTON_CLASS}
              onClick={() => continueWith("google")}
            >
              <Show when={loadingProvider() === "google"}>
                <span class="absolute inset-0 rounded-full border border-primary/70 animate-ping" aria-hidden="true" />
              </Show>
              <svg
                class={`h-5 w-5 transition-transform ${loadingProvider() === "google" ? "animate-pulse scale-110" : ""}`}
                viewBox="0 0 48 48"
                aria-hidden="true"
              >
                <path
                  fill="#FFC107"
                  d="M43.611 20.083H42V20H24v8h11.303C33.652 32.657 29.193 36 24 36c-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.27 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
                />
                <path
                  fill="#FF3D00"
                  d="M6.306 14.691l6.571 4.819C14.655 16.108 19.001 13 24 13c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.27 4 24 4c-7.682 0-14.318 4.337-17.694 10.691z"
                />
                <path
                  fill="#4CAF50"
                  d="M24 44c5.067 0 9.77-1.939 13.332-5.101l-6.157-5.209C29.116 35.091 26.659 36 24 36c-5.173 0-9.625-3.316-11.302-7.946l-6.522 5.025C9.523 39.556 16.227 44 24 44z"
                />
                <path
                  fill="#1976D2"
                  d="M43.611 20.083H42V20H24v8h11.303c-.787 2.239-2.231 4.166-4.128 5.538l.003-.002 6.157 5.209C36.9 39.09 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
                />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
