/**
 * What a new device shows until the other one answered (P-04, P-13): the QR code with the pairing
 * link, the link itself to paste, and the entry code the person types on the unlocked device before
 * that wraps anything (issue 175).
 */
import { m } from "@kennwort/ui";
import { QrCode } from "./qr-code.tsx";

export const LinkStep = (props: { text: string; link: string; entryCode: string }) => (
  <>
    <p class="text-[13px] text-muted-foreground">{props.text}</p>
    <div class="grid place-items-center">
      <QrCode text={props.link} label={m.pair_qr_label()} />
    </div>
    <p class="font-mono text-xs break-all text-muted-foreground" data-testid="pairing-link">
      {props.link}
    </p>
    <div class="grid gap-1 text-center">
      <p class="text-xs font-medium">{m.pair_entry_label()}</p>
      <p class="font-mono text-3xl tracking-widest" data-testid="entry-code">
        {`${props.entryCode.slice(0, 3)} ${props.entryCode.slice(3)}`}
      </p>
      <p class="text-xs text-muted-foreground">{m.pair_entry_text()}</p>
    </div>
  </>
);
