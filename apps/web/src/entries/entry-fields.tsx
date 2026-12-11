/**
 * One field in the entry dialog (K-306 part 2), by its kind: a secret as a password field (with
 * the generator for passwords and passphrases), a TOTP key with a QR scan, long text in a text
 * area; the owner's own fields
 * also with their name and kind, and a way to remove them
 */

import {
  CUSTOM_KINDS,
  type FieldKindChoice,
  kindLabel,
} from "@kennwort/client/entries/entry-types.ts";
import { EXPIRES_FIELD, parseTotp } from "@kennwort/core";
import { Icon, IconButton, Input, m, TextArea } from "@kennwort/ui";
import { ScanQrCode, Trash2, WandSparkles } from "@kennwort/ui/icons";
import { createSignal, Show } from "solid-js";
import { QrScanDialog } from "../qr/qr-scan-dialog.tsx";
import { Choice } from "./choice.tsx";
import type { InputField } from "./entry-input.ts";

const GENERATED = new Set(["password", "passphrase"]);

/** What to paste into a TOTP field, or that what was pasted makes no codes */
const totpHint = (value: string) =>
  value.trim() === "" || parseTotp(value).ok ? m.totp_hint() : m.totp_invalid();
// A TOTP key is as secret as a password; the detail shows its codes, never the key
const inputType = { secret: "password", totp: "password", url: "url", email: "email" } as const;
/** „Läuft ab am“ (#193) is picked as a date, which the browser hands over as YYYY-MM-DD */
const typeOf = (field: InputField) =>
  field.id === EXPIRES_FIELD ? "date" : (inputType[field.kind as keyof typeof inputType] ?? "text");

/** Fills a TOTP field from the service's setup QR code (K-306 part 4b) */
const ScanButton = (props: { onValue: (value: string) => void }) => {
  const [open, setOpen] = createSignal(false);
  return (
    <>
      <IconButton type="button" label={m.qr_scan()} onClick={() => setOpen(true)}>
        <Icon icon={ScanQrCode} />
      </IconButton>
      <Show when={open()}>
        <QrScanDialog
          onFound={(link) => {
            props.onValue(link);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      </Show>
    </>
  );
};

export const FieldValue = (props: {
  field: InputField;
  label: string;
  onValue: (value: string) => void;
  generate: () => string;
}) => (
  <Show
    when={props.field.kind !== "note"}
    fallback={
      <TextArea
        label={props.label}
        value={props.field.value}
        onInput={(event) => props.onValue(event.currentTarget.value)}
      />
    }
  >
    <div class="flex items-end gap-2">
      <div class="grid flex-1">
        <Input
          label={props.label}
          type={typeOf(props.field)}
          // A longer year would be no day (isDay) and stored without a reminder
          max={props.field.id === EXPIRES_FIELD ? "9999-12-31" : undefined}
          autocomplete={
            props.field.kind === "secret" || props.field.kind === "totp" ? "new-password" : "off"
          }
          spellcheck={
            props.field.kind === "url" ||
            props.field.kind === "email" ||
            props.field.kind === "secret" ||
            props.field.kind === "totp"
              ? false
              : undefined
          }
          autocapitalize={
            props.field.kind === "url" ||
            props.field.kind === "email" ||
            props.field.kind === "secret" ||
            props.field.kind === "totp"
              ? "off"
              : undefined
          }
          value={props.field.value}
          onInput={(event) => props.onValue(event.currentTarget.value)}
          hint={props.field.kind === "totp" ? totpHint(props.field.value) : undefined}
        />
      </div>
      <Show when={props.field.kind === "totp"}>
        <ScanButton onValue={props.onValue} />
      </Show>
      <Show when={props.field.kind === "secret" && GENERATED.has(props.field.id)}>
        <IconButton
          type="button"
          label={m.entry_editor_generate_for({ field: props.label })}
          onClick={() => props.onValue(props.generate())}
        >
          <Icon icon={WandSparkles} />
        </IconButton>
      </Show>
    </div>
  </Show>
);

/** An own field: its name and kind, then its value; a kind this app does not offer stays as it is */
export const OwnField = (props: {
  field: InputField;
  onChange: (field: InputField) => void;
  onRemove: () => void;
  generate: () => string;
}) => (
  <fieldset class="grid gap-2">
    <div class="flex items-end gap-2">
      <div class="grid flex-1">
        <Input
          label={m.entry_editor_field_name()}
          value={props.field.name}
          onInput={(event) => props.onChange({ ...props.field, name: event.currentTarget.value })}
        />
      </div>
      <Show when={CUSTOM_KINDS.includes(props.field.kind as FieldKindChoice)}>
        <Choice
          label={m.entry_editor_field_kind()}
          value={props.field.kind}
          options={CUSTOM_KINDS.map((k) => ({ value: k, label: kindLabel(k) }))}
          onChange={(kind) => props.onChange({ ...props.field, kind: kind as FieldKindChoice })}
        />
      </Show>
      <IconButton
        type="button"
        label={
          props.field.name.trim()
            ? m.entry_editor_remove_field({ name: props.field.name })
            : m.entry_editor_remove_unnamed()
        }
        onClick={() => props.onRemove()}
      >
        <Icon icon={Trash2} />
      </IconButton>
    </div>
    <FieldValue
      field={props.field}
      label={props.field.name || kindLabel(props.field.kind)}
      onValue={(value) => props.onChange({ ...props.field, value })}
      generate={props.generate}
    />
  </fieldset>
);
