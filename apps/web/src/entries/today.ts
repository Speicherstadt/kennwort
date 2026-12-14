/**
 * The device's calendar day (#193) as a signal, so what counts days to an expiry follows the
 * calendar while the app stays open over midnight. Read from the device's clock once a minute;
 * the signal changes only when the day does.
 */
import { dayOf } from "@kennwort/core";
import { createSignal, onSettled } from "solid-js";

const CHECK_EVERY_MS = 60_000;

export const createToday = () => {
  const [today, setToday] = createSignal(dayOf(new Date()));
  onSettled(() => {
    const timer = setInterval(() => setToday(dayOf(new Date())), CHECK_EVERY_MS);
    return () => clearInterval(timer);
  });
  return today;
};
