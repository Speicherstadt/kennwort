/**
 * Signing a member's name (#190): the owner or admin types the name of the person whose account it
 * is, starting from the signed one or from what the server says, and signs it with the company
 * key (naming.ts). The dialog says which of the two it starts from: the server's word is no name.
 */
import { MEMBER_NAME_LENGTH, type MemberView } from "@kennwort/core";
import { Button, Dialog, DialogFooter, Input, m } from "@kennwort/ui";
import { createSignal, Show, untrack } from "solid-js";
import type { Session } from "../session/session.ts";
import type { MemberExits } from "./member-exit.tsx";
import type { MembersDeps } from "./members.ts";
import { type NameError, signName } from "./naming.ts";
import { hasSignedName } from "./person-name.ts";

const alertClass = "rounded-lg border border-danger px-3 py-2 text-[13px] text-danger";

const errorText = (error: NameError) =>
  error === "bad-name"
    ? m.members_name_invalid()
    : error === "taken"
      ? m.members_name_taken()
      : m.members_name_failed();

export const NameDialog = (props: {
  view: MemberView;
  busy: boolean;
  error: NameError | undefined;
  onSave: (name: string) => void;
  onClose: () => void;
}) => {
  const signed = () => hasSignedName(props.view);
  // The start is read once: the dialog is made anew for each member it opens for
  const [name, setName] = createSignal(
    untrack(() => props.view.name ?? props.view.unconfirmedName ?? ""),
  );
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    props.onSave(name());
  };
  return (
    <Dialog
      open
      onClose={props.onClose}
      title={signed() ? m.members_name_change() : m.members_name_confirm()}
      description={signed() ? m.members_name_text_change() : m.members_name_text_confirm()}
    >
      <form class="grid gap-4" onSubmit={submit}>
        <Input
          label={m.members_invite_name()}
          value={name()}
          maxlength={MEMBER_NAME_LENGTH}
          required
          autocomplete="off"
          onInput={(event) => setName(event.currentTarget.value)}
        />
        <Show when={props.error}>
          {(error) => (
            <p role="alert" class={alertClass}>
              {errorText(error())}
            </p>
          )}
        </Show>
        <DialogFooter>
          <Button onClick={() => props.onClose()}>{m.ui_cancel()}</Button>
          <Button type="submit" variant="primary" disabled={props.busy || name().trim() === ""}>
            {props.busy
              ? m.working()
              : signed()
                ? m.members_name_change()
                : m.members_name_confirm()}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
};

/**
 * Whose name the owner or admin signs now, and the signing: the list loads anew after it, and the
 * vaults too, so every page shows the signed name
 */
export const createNaming = (
  deps: { api: MembersDeps; session: Session; exits?: MemberExits | undefined },
  refresh: () => Promise<unknown>,
) => {
  const [naming, setNaming] = createSignal<MemberView>();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<NameError>();
  const ask = (view: MemberView | undefined) => {
    setError(undefined);
    setNaming(view);
  };
  const save = async (views: readonly MemberView[], view: MemberView, name: string) => {
    setBusy(true);
    const done = await signName(deps.api, deps.session, views, view, name);
    setBusy(false);
    if (!done.ok) return setError(done.error);
    ask(undefined);
    await refresh();
    await deps.exits?.onLeft();
  };
  return { naming, ask, busy, error, save };
};

export const Naming = (props: {
  naming: ReturnType<typeof createNaming>;
  views: readonly MemberView[];
}) => (
  <Show when={props.naming.naming()} keyed>
    {(view) => (
      <NameDialog
        view={view}
        busy={props.naming.busy()}
        error={props.naming.error()}
        onSave={(name) => void props.naming.save(props.views, view, name)}
        onClose={() => props.naming.ask(undefined)}
      />
    )}
  </Show>
);
