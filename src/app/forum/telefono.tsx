"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { attivaNotifiche, spegniNotifiche } from "./azioni";
import { Icon } from "./interazioni";
import s from "./forum.module.css";

/** Chrome, Edge and Samsung give the page this event when the forum can be installed. Safari and Firefox never do. */
type InstallEvent = Event & { prompt(): Promise<{ outcome: "accepted" | "dismissed" }> };
let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
const changed = (next: InstallEvent | null) => { offer = next; listeners.forEach((tell) => tell()); };
if (typeof window !== "undefined") {
  addEventListener("beforeinstallprompt", (event) => changed(event as InstallEvent));
  addEventListener("appinstalled", () => changed(null));
}
const listen = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };
const never = () => () => {};

const installed = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
// An iPad introduces itself as a Mac, but no Mac has a touch screen.
const apple = () => /iPhone|iPad|iPod/u.test(navigator.userAgent) || (/Mac/u.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const canPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const KEPT = "dvns-forum-notifiche";
const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/gu, "+").replace(/_/gu, "/")), (letter) => letter.charCodeAt(0));
const letters = (value: ArrayBuffer | null) => btoa(String.fromCharCode(...new Uint8Array(value ?? new ArrayBuffer(0)))).replace(/\+/gu, "-").replace(/\//gu, "_").replace(/=+$/u, "");

async function subscribe(publicKey: string): Promise<PushSubscription> {
  await navigator.serviceWorker.register("/forum/sw.js", { scope: "/" });
  const { pushManager } = await navigator.serviceWorker.ready;
  const kept = await pushManager.getSubscription();
  // It belongs to a key we no longer have.
  if (kept && letters(kept.options.applicationServerKey) !== publicKey) await kept.unsubscribe();
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
}

/** Whether the notices on this device were turned on by the person who is signed in now. */
const mine = (mark: string) => localStorage.getItem(KEPT)?.split(".")[0] === mark.split(".")[0];
async function disconnect() {
  const registration = await navigator.serviceWorker.getRegistration("/");
  await (await registration?.pushManager.getSubscription())?.unsubscribe();
  localStorage.removeItem(KEPT);
}

/** `mark` changes at every sign-in: the server then learns which session this phone belongs to. */
async function connect(publicKey: string, mark: string, first: boolean): Promise<string | undefined> {
  const subscription = await subscribe(publicKey);
  const seal = `${mark} ${subscription.endpoint}`;
  if (!first && localStorage.getItem(KEPT) === seal) return undefined;
  const { error } = await attivaNotifiche({ indirizzo: subscription.endpoint, p256dh: letters(subscription.getKey("p256dh")), auth: letters(subscription.getKey("auth")) }, first);
  if (!error) localStorage.setItem(KEPT, seal);
  return error;
}

/** On every page of a member: renews the notices already turned on, and writes how many are unread on the icon of the app. */
export function PhoneKeeper({ publicKey, mark, unread }: { publicKey: string; mark: string; unread: number }) {
  useEffect(() => {
    if (!canPush() || Notification.permission !== "granted" || !localStorage.getItem(KEPT)) return;
    // Someone else used this device before: their notices stop here, and whoever is in now decides for themselves.
    void (mine(mark) ? connect(publicKey, mark, false) : disconnect()).catch(() => undefined);
  }, [publicKey, mark]);
  useEffect(() => {
    if (!("setAppBadge" in navigator)) return;
    void (unread ? navigator.setAppBadge(unread) : navigator.clearAppBadge()).catch(() => undefined);
    // Signing out takes this away.
    return () => void navigator.clearAppBadge().catch(() => undefined);
  }, [unread]);
  return null;
}

export function Install() {
  const ready = useSyncExternalStore(listen, () => offer, () => null);
  const where = useSyncExternalStore(never, () => installed() ? "app" : apple() ? "apple" : /Android/u.test(navigator.userAgent) ? "android" : "computer", () => null);
  if (where === "app") return <p>Hai già installato il forum.</p>;
  if (ready) return <div><button type="button" className={s.button} onClick={() => void ready.prompt().then(() => changed(null))}><Icon sign="install" />Installa</button></div>;
  if (where === "apple") return <p>In Safari, tocca <strong>Condividi</strong> e poi <strong>Aggiungi alla schermata Home</strong>.</p>;
  if (where === "computer") return <p>Per installare il forum, apri questa pagina dal telefono.</p>;
  return <p>Apri il menu di Chrome e tocca <strong>Aggiungi a schermata Home</strong>.</p>;
}

type State = "off" | "on" | "blocked" | "unsupported" | "install-first";
export function Notices({ publicKey, mark }: { publicKey: string; mark: string }) {
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const read = async (): Promise<State> => {
      if (!canPush()) return apple() && !installed() ? "install-first" : "unsupported";
      if (Notification.permission === "denied") return "blocked";
      const registration = await navigator.serviceWorker.getRegistration("/");
      return Notification.permission === "granted" && mine(mark) && await registration?.pushManager.getSubscription() ? "on" : "off";
    };
    void read().then(setState, () => setState("unsupported"));
  }, [mark]);

  const run = (work: () => Promise<State | string>) => async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await work();
      if (["on", "off", "blocked"].includes(next)) setState(next as State);
      else setError(next);
    } catch {
      setError("Si è verificato un errore. Riprova.");
    }
    setBusy(false);
  };
  const turnOn = run(async () => {
    const answer = await Notification.requestPermission();
    if (answer !== "granted") return answer === "denied" ? "blocked" : "off";
    return await connect(publicKey, mark, true) ?? "on";
  });
  const turnOff = run(async () => {
    const registration = await navigator.serviceWorker.getRegistration("/");
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) {
      const { error: refused } = await spegniNotifiche(subscription.endpoint);
      if (refused) return refused;
    }
    await disconnect();
    return "off";
  });

  if (state === "install-first") return <p>Su iPhone e iPad devi prima installare il forum. Poi aprilo dalla schermata Home e attiva le notifiche.</p>;
  if (state === "unsupported") return <p>Questo browser non supporta le notifiche.</p>;
  if (state === "blocked") return <p>Hai bloccato le notifiche. Per riceverle, consentile nelle impostazioni del browser.</p>;
  return (
    <>
      {state === "on" && <p role="status">Le notifiche sono attive su questo dispositivo.</p>}
      {error && <p className={s.error} role="alert">{error}</p>}
      <div>{state === "on"
        ? <button type="button" className={`${s.button} ${s.quiet}`} disabled={busy} onClick={turnOff}>Disattiva le notifiche</button>
        : <button type="button" className={s.button} disabled={busy || state === null} onClick={turnOn}><Icon sign="bell" />Attiva le notifiche</button>}</div>
    </>
  );
}
