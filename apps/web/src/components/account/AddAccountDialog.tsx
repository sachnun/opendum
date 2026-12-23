import type { Provider } from "@opendum/providers/auth/config";
import { useAccountConnect } from "~/lib/account-connect";
import { cn } from "~/lib/utils";
import { CustomProviderSetup } from "~/components/account/CustomProviderSetup";
import { UiButton } from "~/components/ui/UiButton";
import { UiDialog } from "~/components/ui/UiDialog";
import { UiIcon } from "~/components/ui/UiIcon";
import { UiTooltip } from "~/components/ui/UiTooltip";

export interface AddAccountDialogProps {
  initialProvider?: Provider | null;
  triggerClass?: string;
  readonly?: boolean;
  onConnected: (result: { provider: Provider; email: string; isUpdate: boolean }) => void;
  onCustomCreated: (slug: string) => void;
}

const INPUT_CLASS =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50";

export function AddAccountDialog(props: AddAccountDialogProps) {
  const connect = useAccountConnect(
    props.initialProvider ?? null,
    props.readonly ?? false,
    {
      onConnected: (result) => props.onConnected(result),
      customCreated: (slug) => props.onCustomCreated(slug),
    }
  );

  const title = ((() => {
    if (connect.customMode) return "Add Custom Provider";
    const config = connect.selectedConfig;
    return config ? `Add ${config.name} Account` : "Add Provider Account";
  })());

  const subtitle = ((() => {
    const config = connect.selectedConfig;
    return config
      ? `Connect a new ${config.name} account for load balancing`
      : "Connect a new AI provider account for load balancing";
  })());

  return (
    <>
      <UiButton variant="outline" className={cn("gap-2", props.triggerClass)} disabled={props.readonly} onClick={() => connect.setOpen(true)}>
        <UiIcon name="i-lucide-plus" className="size-4" />
        Add Account
      </UiButton>

      <UiDialog
        open={connect.open}
        onOpenChange={connect.setDialogOpen}
        preventOutsideClose={connect.preventOutsideClose}
        preventEscapeClose={connect.isPolling}
        ui={{ content: "max-h-[calc(100dvh-1rem)] p-4 sm:max-w-lg sm:p-6" }}
        content={
          (!connect.customMode ? (<>
            <div className="space-y-1.5 pr-6">
              <h2 className="text-lg font-semibold leading-none tracking-tight">{title}</h2>
              <p className="sr-only">{subtitle}</p>
            </div>

            <div className="flex items-center justify-center py-2">
              {(connect.displayedSteps).map((stepNumber, index) => (<div className="flex items-center">
                    <div
                      className={cn(
                        "flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium transition-colors",
                        connect.step >= stepNumber ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                      )}
                    >
                      {(connect.step > stepNumber ? (<>
                        <UiIcon name="i-lucide-check" className="size-4" />
                      </>) : (index + 1))}
                    </div>
                    {(index < connect.displayedSteps.length - 1 && (<>
                      <div className={cn("h-px w-10 transition-colors", connect.step > stepNumber ? "bg-primary" : "bg-border")} />
                    </>))}
                  </div>))}
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
              {(connect.step === 1 && (<>
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {(connect.providerOptions).map((providerKey) => (<button
                          type="button"
                          className={cn(
                            "flex cursor-pointer flex-col items-center gap-2 rounded-lg border p-3 text-center transition-colors hover:bg-muted/40",
                            connect.provider === providerKey ? "border-foreground/30 bg-muted/30" : "border-border"
                          )}
                          onClick={() => connect.selectProvider(providerKey)}
                        >
                          <span className="text-sm font-medium">{connect.providerConfigs[providerKey]?.name}</span>
                        </button>))}
                    {(connect.customList).map((row) => (<button
                          type="button"
                          className={cn(
                            "flex cursor-pointer flex-col items-center gap-2 rounded-lg border p-3 text-center transition-colors hover:bg-muted/40",
                            connect.provider === row.slug ? "border-foreground/30 bg-muted/30" : "border-border"
                          )}
                          onClick={() => connect.selectProvider(row.slug)}
                        >
                          <span className="text-sm font-medium">{row.name}</span>
                        </button>))}
                    {(!props.readonly && (<>
                      <button
                        type="button"
                        className={cn(
                          "flex cursor-pointer flex-col items-center gap-2 rounded-lg border p-3 text-center transition-colors hover:bg-muted/40",
                          connect.customMode ? "border-foreground/30 bg-muted/30" : "border-border"
                        )}
                        onClick={connect.selectCustom}
                      >
                        <span className="flex items-center gap-2 text-sm font-medium">
                          <UiIcon name="i-lucide-plus" className="size-4" />
                          Custom
                        </span>
                      </button>
                    </>))}
                  </div>
                </div>
              </>))}

              {(connect.step === 2 && connect.selectedConfig && (<>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Choose {connect.selectedConfig?.name} method</p>
                  </div>
                  <div className="grid gap-3">
                    {(connect.selectedConfig?.methods ?? []).map((method) => (<button
                          type="button"
                          disabled={method.disabled}
                          className={cn(
                            "flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-muted/40 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent",
                            connect.selectedMethod === method.key ? "border-foreground/30 bg-muted/30" : "border-border"
                          )}
                          onClick={() => connect.selectLogin(method.key)}
                        >
                          <span className="flex items-center gap-2 text-sm font-medium">
                            {method.name}
                            {(method.tag && (<>
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                {method.tag}
                              </span>
                            </>))}
                            {(method.disabled && (<>
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                Unavailable
                              </span>
                            </>))}
                          </span>
                        </button>))}
                  </div>
                </div>
              </>))}

              {(
                  (connect.step === connect.authStep ||
                    (connect.step === connect.finishStep && connect.activeFlowType === "device_code" && connect.isPolling)) &&
                  connect.selectedConfig &&
                  connect.activeFlowType
                 && (<>
                <div className="space-y-4">
                  {(connect.activeFlowType === "oauth_redirect" && (<>
                    <div className="space-y-2">
                      <p className="text-sm font-medium">Login to {connect.selectedConfig?.name}</p>
                      <p className="text-sm text-muted-foreground">
                        Click the button below to open the login page in a new window. After logging in, you'll be redirected
                        to a page that shows an error - this is expected.
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <UiButton variant="outline" className="flex-1" disabled={connect.isFetchingUrl || !connect.authUrl} onClick={connect.oauthUrl}>
                        <UiIcon
                          name={connect.isFetchingUrl ? "i-lucide-loader-2" : "i-lucide-external-link"}
                          className={cn("size-4", connect.isFetchingUrl && "animate-spin")}
                        />
                        Open {connect.selectedConfig?.name} Login
                      </UiButton>
                      <UiTooltip text={connect.copiedLink ? "Copied" : "Copy link"}>
                        <UiButton
                          variant="outline"
                          disabled={connect.isFetchingUrl || !connect.authUrl}
                          onClick={() => void connect.copyText(connect.authUrl, "link")}
                        >
                          <UiIcon name={connect.copiedLink ? "i-lucide-check" : "i-lucide-copy"} className="size-4" />
                        </UiButton>
                      </UiTooltip>
                    </div>
                    <div className="relative w-full rounded-lg border px-4 py-3 text-sm">
                      <UiIcon name="i-lucide-alert-circle" className="absolute left-4 top-4 size-4" />
                      <div className="pl-7 text-xs">
                        After login, copy the URL from address bar:
                        <code className="rounded bg-muted px-1">{connect.callbackPlaceholder(connect.provider)}</code>
                      </div>
                    </div>
                  </>))}

                  {(connect.activeFlowType === "device_code" && (<>
                    <div className="space-y-2">
                      <p className="text-sm font-medium">Login to {connect.selectedConfig?.name}</p>
                      <p className="text-sm text-muted-foreground">
                        Click the button below to open the provider login page. Enter the code shown below on the provider
                        login page. After you complete the login, authorization will be detected automatically.
                      </p>
                    </div>
                    {(connect.deviceCodeInfo?.userCode && (<>
                      <div className="rounded-md border border-border bg-muted/30 p-3">
                        <p className="text-xs text-muted-foreground">Enter this code on the provider page:</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <code className="rounded bg-background px-2 py-1 font-mono text-sm font-semibold tracking-[0.15em]">
                            {connect.deviceCodeInfo?.userCode}
                          </code>
                          <UiButton
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void connect.copyText(connect.deviceCodeInfo?.userCode ?? "", "code")}
                          >
                            <UiIcon name={connect.copiedDeviceCode ? "i-lucide-check" : "i-lucide-copy"} className="size-3.5" />
                            {connect.copiedDeviceCode ? "Copied" : "Copy code"}
                          </UiButton>
                        </div>
                      </div>
                    </>))}
                    <div className="flex gap-2">
                      <UiButton
                        variant="outline"
                        className="flex-1"
                        disabled={connect.isFetchingUrl || !connect.deviceCodeInfo}
                        onClick={connect.deviceUrl}
                      >
                        <UiIcon
                          name={connect.isFetchingUrl ? "i-lucide-loader-2" : "i-lucide-external-link"}
                          className={cn("size-4", connect.isFetchingUrl && "animate-spin")}
                        />
                        Open {connect.selectedConfig?.name} Login
                      </UiButton>
                      <UiTooltip text={connect.copiedLink ? "Copied" : "Copy link"}>
                        <UiButton
                          variant="outline"
                          disabled={connect.isFetchingUrl || !connect.deviceCodeInfo}
                          onClick={() => {
                            const info = connect.deviceCodeInfo;
                            if (info) void connect.copyText(info.verificationUrl, "link");
                          }}
                        >
                          <UiIcon name={connect.copiedLink ? "i-lucide-check" : "i-lucide-copy"} className="size-4" />
                        </UiButton>
                      </UiTooltip>
                    </div>
                    {(connect.isPolling && (<>
                      <div className="relative w-full rounded-lg border px-4 py-3 text-sm">
                        <UiIcon name="i-lucide-loader-2" className="absolute left-4 top-4 size-4 animate-spin" />
                        <div className="pl-7 text-xs">
                          Complete the login in your browser. This dialog will close automatically when authorization is
                          complete.
                        </div>
                      </div>
                    </>))}
                  </>))}

                  {(connect.activeFlowType === "chatgpt_session" && (<>
                    <div className="space-y-2">
                      <p className="text-sm font-medium">Copy ChatGPT session</p>
                      <p className="text-sm text-muted-foreground">
                        Open the session page while logged in to ChatGPT, copy the full response, then paste it here. This
                        method has no refresh token, so reconnect when the access token expires.
                      </p>
                    </div>
                    <div className="rounded-md border border-border bg-muted/30 p-3">
                      <p className="break-all text-xs text-muted-foreground">https://chatgpt.com/api/auth/session</p>
                    </div>
                    <div className="flex gap-2">
                      <UiButton
                        type="button"
                        variant="outline"
                        className="flex-1"
                        onClick={() => connect.openPopup("https://chatgpt.com/api/auth/session", "chatgpt_session", 1100, 760)}
                      >
                        <UiIcon name="i-lucide-external-link" className="size-4" />
                        Open Session Page
                      </UiButton>
                      <UiTooltip text={connect.copiedLink ? "Copied" : "Copy link"}>
                        <UiButton
                          type="button"
                          variant="outline"
                          onClick={() => void connect.copyText("https://chatgpt.com/api/auth/session", "link")}
                        >
                          <UiIcon name={connect.copiedLink ? "i-lucide-check" : "i-lucide-copy"} className="size-4" />
                        </UiButton>
                      </UiTooltip>
                    </div>
                  </>))}

                  {(
                      connect.activeFlowType !== "oauth_redirect" &&
                      connect.activeFlowType !== "device_code" &&
                      connect.activeFlowType !== "chatgpt_session"
                     && (<>
                    <div className="space-y-2">
                      <p className="text-sm font-medium">Get {connect.selectedConfig?.name} API Key</p>
                      <p className="text-sm text-muted-foreground">
                        Open the provider page below and create or copy your API key. You will continue to the next step
                        automatically.
                      </p>
                    </div>
                    <div className="rounded-md border border-border bg-muted/30 p-3">
                      <p className="break-all text-xs text-muted-foreground">{connect.selectedConfig?.apiKeyPortalUrl}</p>
                    </div>
                    <div className="flex gap-2">
                      <UiButton type="button" variant="outline" className="flex-1" onClick={connect.keyPortal}>
                        <UiIcon name="i-lucide-external-link" className="size-4" />
                        Open {connect.selectedConfig?.name} Portal
                      </UiButton>
                      <UiTooltip text={connect.copiedLink ? "Copied" : "Copy link"}>
                        <UiButton
                          type="button"
                          variant="outline"
                          onClick={() => {
                            if (connect.authUrl) void connect.copyText(connect.authUrl, "link");
                          }}
                        >
                          <UiIcon name={connect.copiedLink ? "i-lucide-check" : "i-lucide-copy"} className="size-4" />
                        </UiButton>
                      </UiTooltip>
                    </div>
                  </>))}

                  {(connect.errorMessage && (<>
                    <div className="relative w-full rounded-lg border border-destructive/50 px-4 py-3 text-sm text-destructive">
                      <UiIcon name="i-lucide-alert-circle" className="absolute left-4 top-4 size-4" />
                      <div className="pl-7 text-xs">{connect.errorMessage}</div>
                    </div>
                  </>))}
                </div>
              </>))}

              {(
                  connect.step === connect.finishStep &&
                  connect.selectedConfig &&
                  connect.activeFlowType === "oauth_redirect"
                 && (<>
                <form className="space-y-4" onSubmit={(event) => event.preventDefault()}>
                  <div className="space-y-2">
                    <label htmlFor="callback-url" className="text-sm font-medium">
                      Paste Callback URL <span aria-hidden="true" className="text-destructive">*</span>
                    </label>
                    <p className="text-sm text-muted-foreground">Paste the URL from your browser after the OAuth redirect.</p>
                    <div className="relative">
                      <input
                        id="callback-url"
                        value={connect.callbackUrl}
                        type="text"
                        placeholder={connect.callbackPlaceholder(connect.provider)}
                        disabled={connect.isLoading}
                        className={cn(INPUT_CLASS, "pr-9")}
                        onChange={connect.callbackInput}
                        onPaste={connect.callbackPaste}
                      />
                      <UiTooltip text={connect.copiedCallbackUrl ? "Pasted" : "Paste"}>
                        <button
                          type="button"
                          disabled={connect.isLoading}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                          aria-label="Paste callback URL"
                          onClick={() => void connect.pasteCallback()}
                        >
                          <UiIcon
                            name={
                              connect.isLoading
                                ? "i-lucide-loader-2"
                                : connect.copiedCallbackUrl
                                  ? "i-lucide-check"
                                  : "i-lucide-clipboard-paste"
                            }
                            className={cn("size-4", connect.isLoading && "animate-spin")}
                          />
                        </button>
                      </UiTooltip>
                    </div>
                    {(connect.errorMessage && (<>
                      <p className="text-sm text-destructive">{connect.errorMessage}</p>
                    </>))}
                  </div>
                </form>
              </>))}

              {(
                  connect.step === connect.finishStep &&
                  connect.selectedConfig &&
                  connect.activeFlowType === "chatgpt_session"
                 && (<>
                <form
                  className="space-y-4"
                  autoComplete="off"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void connect.connectCodex();
                  }}
                >
                  <div className="space-y-2">
                    <label htmlFor="chatgpt-session-json" className="text-sm font-medium">
                      Paste Session <span aria-hidden="true" className="text-destructive">*</span>
                    </label>
                    <p className="text-sm text-muted-foreground">
                      Paste the full response from <code className="rounded bg-muted px-1">chatgpt.com/api/auth/session</code>.
                    </p>
                    <textarea
                      id="chatgpt-session-json"
                      value={connect.chatgptSessionJson}
                      name="chatgpt-session-json"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      data-lpignore="true"
                      data-1p-ignore="true"
                      disabled={connect.isLoading}
                      placeholder={connect.chatgptSessionPlaceholder}
                      className="min-h-36 w-full resize-y rounded-md border border-input bg-background px-3 py-2 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
                      onChange={(event) => connect.setChatgptSessionJson(event.currentTarget.value)}
                    />
                  </div>

                  {(connect.errorMessage && (<>
                    <p className="text-sm text-destructive">{connect.errorMessage}</p>
                  </>))}

                  <UiButton type="submit" className="w-full" disabled={connect.isLoading}>
                    {(connect.isLoading && (<>
                      <UiIcon name="i-lucide-loader-2" className="size-4 animate-spin" />
                    </>))}
                    {connect.isLoading ? "Connecting..." : "Connect Codex Account"}
                  </UiButton>
                </form>
              </>))}

              {(
                  connect.step === connect.finishStep &&
                  connect.selectedConfig &&
                  (connect.activeFlowType === "api_key" || connect.activeFlowType === "api_key_with_account_id")
                 && (<>
                <form
                  className="space-y-4"
                  autoComplete="off"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void connect.connectKey();
                  }}
                >
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Connect {connect.selectedConfig?.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {connect.activeFlowType === "api_key_with_account_id"
                        ? "Paste your API token and Account ID. Credentials will be stored encrypted."
                        : "Paste your provider API key directly. The key will be stored encrypted."}
                    </p>
                  </div>

                  <div className="space-y-2">
                    <label htmlFor="provider-api-key" className="text-sm font-medium">
                      {connect.activeFlowType === "api_key_with_account_id" ? "API Token" : "API Key"}{" "}
                      <span aria-hidden="true" className="text-destructive">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="provider-api-key"
                        value={connect.apiKey}
                        type="text"
                        name="provider-token"
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        data-lpignore="true"
                        data-1p-ignore="true"
                        placeholder={connect.selectedConfig?.apiKeyPlaceholder}
                        disabled={connect.isLoading}
                        className={cn(INPUT_CLASS, "pr-9", !connect.apiKeyVisible && "[text-security:disc] [-webkit-text-security:disc]")}
                        onChange={(event) => connect.setApiKey(event.currentTarget.value)}
                      />
                      <UiTooltip text={connect.apiKeyVisible ? "Hide" : "Show"}>
                        <button
                          type="button"
                          disabled={connect.isLoading}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
                          aria-label={connect.apiKeyVisible ? "Hide API key" : "Show API key"}
                          onClick={() => connect.setApiKeyVisible(!connect.apiKeyVisible)}
                        >
                          <UiIcon name={connect.apiKeyVisible ? "i-lucide-eye-off" : "i-lucide-eye"} className="size-4" />
                        </button>
                      </UiTooltip>
                    </div>
                  </div>

                  {(connect.provider === "zenmux" && (<>
                    <div className="space-y-2">
                      <label htmlFor="provider-platform-key" className="text-sm font-medium">
                        Platform Key <span aria-hidden="true" className="text-destructive">*</span>
                      </label>
                      <input
                        id="provider-platform-key"
                        value={connect.platformKey}
                        type="text"
                        className={cn(INPUT_CLASS, "font-mono")}
                        placeholder="Platform Key"
                        disabled={connect.isLoading}
                        onChange={(event) => connect.setPlatformKey(event.currentTarget.value)}
                      />
                    </div>
                  </>))}

                  {(connect.activeFlowType === "api_key_with_account_id" && (<>
                    <div className="space-y-2">
                      <label htmlFor="provider-account-id" className="text-sm font-medium">
                        {connect.selectedConfig?.accountIdLabel} <span aria-hidden="true" className="text-destructive">*</span>
                      </label>
                      <input
                        id="provider-account-id"
                        value={connect.cfAccountId}
                        type="text"
                        className={cn(INPUT_CLASS, "font-mono")}
                        placeholder={connect.selectedConfig?.accountIdPlaceholder}
                        disabled={connect.isLoading}
                        onChange={(event) => connect.setCfAccountId(event.currentTarget.value)}
                      />
                    </div>
                  </>))}

                  {(connect.errorMessage && (<>
                    <p className="text-sm text-destructive">{connect.errorMessage}</p>
                  </>))}

                  <UiButton type="submit" className="w-full" disabled={connect.isLoading}>
                    {(connect.isLoading && (<>
                      <UiIcon name="i-lucide-loader-2" className="size-4 animate-spin" />
                    </>))}
                    {connect.isLoading ? "Connecting..." : `Connect ${connect.selectedConfig?.name}`}
                  </UiButton>
                </form>
              </>))}
            </div>

            <div className="flex items-center justify-between gap-2">
              <UiButton variant="ghost" disabled={connect.isLoading || connect.isPolling} onClick={connect.goBack}>
                <UiIcon name="i-lucide-arrow-left" className="size-4" />
                Back
              </UiButton>
              {(connect.isPolling && (<>
                <UiButton variant="ghost" onClick={connect.backPolling}>
                  Cancel
                </UiButton>
              </>))}
            </div>
          </>) : (
              <CustomProviderSetup
                onCreated={(slug) => connect.customCreated(slug)}
                onCancel={() => connect.setOpen(false)}
              />
            ))
        }
      />
    </>
  );
}
