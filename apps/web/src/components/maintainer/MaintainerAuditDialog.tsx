import { useEffect, useRef, useState, type UIEvent } from "react";
import type { AuditSearchUser, MaintainerAuditUser } from "~/lib/api-types";
import { api } from "~/api";
import { errorText, settle } from "~/lib/settle";
import { avatarUrl } from "~/lib/utils";
import { UiDialog } from "~/components/ui/UiDialog";
import { UiIcon } from "~/components/ui/UiIcon";

const PAGE_SIZE = 12;
const SCROLL_LOAD_THRESHOLD = 48;

export interface MaintainerAuditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelected: (user: MaintainerAuditUser) => void;
}

function userInitial(user: AuditSearchUser): string {
  return (user.name?.[0] || user.email?.[0] || "U").toUpperCase();
}

export function MaintainerAuditDialog(props: MaintainerAuditDialogProps) {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<AuditSearchUser[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextOffset, setNextOffset] = useState(0);
  const [selectingUserId, setSelectingUserId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  const searchRequestIdRef = useRef(0);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function canLoad(value: string): boolean {
    return value.length === 0 || value.length >= 2;
  }

  function clearTimer() {
    if (!searchTimerRef.current) return;
    clearTimeout(searchTimerRef.current);
    searchTimerRef.current = null;
  }

  function resetUsers() {
    setUsers([]);
    setHasMore(false);
    setNextOffset(0);
  }

  async function loadUsers(requestId: number, append = false) {
    const normalizedQuery = query.trim();
    if (!canLoad(normalizedQuery)) {
      resetUsers();
      setIsSearching(false);
      setIsLoadingMore(false);
      return;
    }

    if (append) {
      if (isLoadingMore || isSearching || !hasMore) return;
      setIsLoadingMore(true);
    } else {
      resetUsers();
      setIsSearching(true);
    }

    setErrorMessage("");

    const searched = await settle(() =>
      api.maintainer.users.search({
        q: normalizedQuery || undefined,
        offset: append ? nextOffset : 0,
        limit: PAGE_SIZE,
      })
    );
    if (requestId !== searchRequestIdRef.current) return;
    if (searched.ok) {
      const result = searched.value;
      setUsers((current) => (append ? [...current, ...result.users] : result.users));
      setHasMore(result.hasMore);
      setNextOffset(result.nextOffset);
    } else {
      setErrorMessage(errorText(searched.error, "Failed to load users"));
      if (!append) resetUsers();
    }
    setIsSearching(false);
    setIsLoadingMore(false);
  }

  function usersScroll(event: UIEvent<HTMLDivElement>) {
    const target = event.currentTarget;
    const distanceFromBottom = target.scrollHeight - target.scrollTop - target.clientHeight;
    if (distanceFromBottom > SCROLL_LOAD_THRESHOLD) return;
    void loadUsers(searchRequestIdRef.current, true);
  }

  useEffect(() => {
    clearTimer();

    if (props.open) {
      const requestId = ++searchRequestIdRef.current;
      setQuery("");
      void loadUsers(requestId);
      return;
    }

    searchRequestIdRef.current++;
    setQuery("");
    resetUsers();
    setErrorMessage("");
    setSelectingUserId(null);
    setIsSearching(false);
    setIsLoadingMore(false);
  }, [props.open]);

  useEffect(() => {
    if (!props.open) return;

    const normalizedQuery = query.trim();
    const requestId = ++searchRequestIdRef.current;
    clearTimer();

    setErrorMessage("");
    if (!canLoad(normalizedQuery)) {
      resetUsers();
      setIsSearching(false);
      setIsLoadingMore(false);
      return;
    }

    resetUsers();
    setIsSearching(true);
    setIsLoadingMore(false);
    searchTimerRef.current = setTimeout(() => {
      if (requestId !== searchRequestIdRef.current) return;
      void loadUsers(requestId);
    }, 250);
  }, [query]);

  useEffect(() => {
    return () => clearTimer();
  }, []);

  async function selectUser(user: AuditSearchUser) {
    setSelectingUserId(user.id);
    setErrorMessage("");

    const started = await settle(() => api.maintainer.audit.start({ userId: user.id }));
    setSelectingUserId(null);
    if (!started.ok) {
      setErrorMessage(errorText(started.error, "Failed to start audit mode"));
      return;
    }
    if (!started.value.success) {
      setErrorMessage(started.value.error);
      return;
    }
    props.onOpenChange(false);
    props.onSelected(started.value.data.user);
  }

  return (
    <UiDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      ui={{ content: "sm:max-w-lg" }}
      content={
        <>
          <div className="space-y-1.5 pr-6">
            <h2 className="text-lg font-semibold leading-none tracking-tight">Auditing</h2>
            <p className="text-sm text-muted-foreground sm:hidden">Search account for audit mode.</p>
            <p className="hidden text-sm text-muted-foreground sm:block">Search an account to view it in read-only audit mode.</p>
          </div>

          <label className="grid gap-1.5 text-sm font-medium">
            User
            <div className="relative">
              <UiIcon name="i-lucide-search" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(event) => setQuery(event.currentTarget.value)}
                className="h-10 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                placeholder="Search name or email"
                autoComplete="off"
              />
            </div>
          </label>

          {errorMessage && <p className="text-sm text-destructive">{errorMessage}</p>}

          <div className="h-72 overflow-y-auto rounded-md border border-border bg-muted/10 p-1" onScroll={usersScroll}>
            {query.trim().length > 0 && query.trim().length < 2 && (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">Type at least 2 characters.</p>
            )}
            {!(query.trim().length > 0 && query.trim().length < 2) && isSearching && users.length === 0 && (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">Loading users...</p>
            )}
            {!(query.trim().length > 0 && query.trim().length < 2) && !(isSearching && users.length === 0) && users.length === 0 && (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">No users found.</p>
            )}
            {users.length > 0 && (
              <>
              {users.map((user) => (
                  <button
                    key={user.id}
                    type="button"
                    className="flex w-full cursor-pointer items-center gap-3 rounded-sm px-2 py-2 text-left transition-colors hover:bg-accent hover:text-accent-foreground disabled:cursor-default disabled:pointer-events-none disabled:opacity-50"
                    disabled={Boolean(selectingUserId)}
                    onClick={() => void selectUser(user)}
                  >
                    <span className="relative flex size-9 shrink-0 select-none">
                      <span className="flex size-9 overflow-hidden rounded-full">
                        {user.image ? (
                          <img src={avatarUrl(user.image as string)} alt="" className="aspect-square size-full" />
                        ) : (
                          <span className="flex size-full items-center justify-center rounded-full bg-muted text-sm text-muted-foreground">
                            {userInitial(user)}
                          </span>
                        )}
                      </span>
                      {user.hasProviderIssue && (
                        <span className="absolute bottom-0 left-0 z-10 flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
                          <span className="absolute inset-0 inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75" />
                          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{user.name || user.email || "Unnamed user"}</span>
                      <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
                    </span>
                    {selectingUserId === user.id && (
                      <UiIcon name="i-lucide-loader-circle" className="size-4 shrink-0 animate-spin text-muted-foreground" />
                    )}
                  </button>
              ))}
              {isLoadingMore && (
                <p className="px-3 py-3 text-center text-sm text-muted-foreground">Loading more...</p>
              )}
              </>
            )}
          </div>
        </>
      }
    />
  );
}
