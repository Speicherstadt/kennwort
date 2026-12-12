/**
 * Login fields on a page (K-403): a password field, and the user name field before it in the same
 * form, or a user name field with a password field after it. The content script reads only the
 * page's own document: fields inside another frame belong to that frame's content script, which
 * decides for itself whether it may show a menu (same-origin.ts). Only fields the page shows count
 * (field-shown.ts): a hidden password field after a user name field is no part of its login.
 *
 * A field the page marks for a one-time code (`autocomplete="one-time-code"`, #183) stands alone:
 * the second step of a sign-in. Only the page's own mark counts, no guessing from names or
 * placeholders, so a code goes nowhere the page did not ask for one.
 */
import { saysAutocomplete } from "./autocomplete.ts";
import { fieldShown } from "./field-shown.ts";

/** The fields one fill writes into; at least one of them is there, and a code field is alone */
export type Login = {
  username?: HTMLInputElement;
  password?: HTMLInputElement;
  code?: HTMLInputElement;
};

const USER_TYPES = new Set(["text", "email", "tel"]);
/**
 * The input types a code field may have. The HTML Standard puts `one-time-code` into the control
 * group "Password", which it allows on text, search and password inputs (form control
 * infrastructure, "Autofill detail tokens" and their control groups). Pages also put the token on
 * `tel` and `number` inputs to get a number pad; those are taken too, since only the page's own
 * token makes a field a code field and the worker's checks do not depend on the type.
 */
const CODE_TYPES = new Set(["text", "search", "password", "tel", "number"]);

const isInput = (node: unknown): node is HTMLInputElement =>
  typeof node === "object" && node !== null && (node as Element).tagName === "INPUT";

type Shown = (input: HTMLInputElement) => boolean;

const usable = (input: HTMLInputElement) => !input.disabled && !input.readOnly;
const saysUsername = (input: HTMLInputElement) =>
  saysAutocomplete(input, "username", "email") || input.type === "email";

/** The inputs of the field's form, or of its document when it has none, in document order */
const inputsAround = (field: HTMLInputElement): HTMLInputElement[] => {
  const scope = field.form ?? field.ownerDocument;
  return Array.from(scope.querySelectorAll("input")).filter(
    (input) => input.form === field.form,
  ) as HTMLInputElement[];
};

/** The kinds of login field, each only where the page shows it */
const kinds = (shown: Shown) => ({
  isPassword: (input: HTMLInputElement) =>
    input.type === "password" &&
    !saysAutocomplete(input, "one-time-code") &&
    usable(input) &&
    shown(input),
  isUserLike: (input: HTMLInputElement) =>
    USER_TYPES.has(input.type) &&
    !saysAutocomplete(input, "one-time-code") &&
    usable(input) &&
    shown(input),
  isCode: (input: HTMLInputElement) =>
    saysAutocomplete(input, "one-time-code") &&
    CODE_TYPES.has(input.type) &&
    usable(input) &&
    shown(input),
});

/** The login a focused element belongs to, or undefined for anything else */
export const loginOf = (field: unknown, shown: Shown = fieldShown): Login | undefined => {
  if (!isInput(field)) return undefined;
  const { isPassword, isUserLike, isCode } = kinds(shown);
  if (isCode(field)) return { code: field };
  if (saysAutocomplete(field, "one-time-code")) return undefined;
  const inputs = inputsAround(field);
  const at = inputs.indexOf(field);
  if (isPassword(field)) {
    // The user name field: one marked as such, else the last one before the password field
    const before = inputs.slice(0, at).filter(isUserLike);
    const username = before.find(saysUsername) ?? before.at(-1);
    return username ? { username, password: field } : { password: field };
  }
  if (!isUserLike(field)) return undefined;
  const password = inputs.slice(at + 1).find(isPassword);
  if (password) return { username: field, password };
  // A first step that asks only for the user name, as many sign-ins do now
  return saysAutocomplete(field, "username") ? { username: field } : undefined;
};
