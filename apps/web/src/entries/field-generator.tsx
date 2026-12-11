/**
 * The generator inside the entry form (issue 199): the wand makes a password with the options last
 * chosen on this device, and then shows them under the field (length, kinds of characters), as on
 * the generator's page. A change makes the password anew and is remembered like there; what was
 * made is not.
 */

import { m } from "@kennwort/ui";
import { PasswordOptionsForm } from "@kennwort/ui/generator/generator-panel.tsx";
import { makePassword } from "@kennwort/ui/generator/make.ts";
import {
  type GeneratorSettings,
  readSettings,
  writeSettings,
} from "@kennwort/ui/generator/settings.ts";
import { createSignal, Show } from "solid-js";

export const createFieldGenerator = (onMade: (value: string) => void) => {
  const storage = typeof localStorage === "undefined" ? undefined : localStorage;
  // Unset until the wand was used: only then are there options to show. Read back in the handlers
  // below: each runs in an event of its own, after the batch of the one before went through
  const [settings, setSettings] = createSignal<GeneratorSettings>();
  const makeWith = (next: GeneratorSettings) => {
    setSettings(next);
    onMade(makePassword(next.password));
  };
  return {
    settings,
    make: () => makeWith(settings() ?? readSettings(storage)),
    change: (update: (now: GeneratorSettings) => GeneratorSettings) => {
      const next = update(settings() ?? readSettings(storage));
      writeSettings(storage, next);
      makeWith(next);
    },
  };
};

export type FieldGenerator = ReturnType<typeof createFieldGenerator>;

/** The options the field's password was made with, once the wand was used */
export const GeneratorOptions = (props: { generator: FieldGenerator; field: string }) => (
  <Show when={props.generator.settings()}>
    {(settings) => (
      // biome-ignore lint/a11y/useSemanticElements: a fieldset inside the own field's fieldset would nest two legends
      <div
        role="group"
        aria-label={m.entry_editor_generated_options({ field: props.field })}
        class="rounded-lg bg-muted px-3 py-2"
      >
        <PasswordOptionsForm settings={settings} change={props.generator.change} />
      </div>
    )}
  </Show>
);
