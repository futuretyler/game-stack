import { Input } from "../../packages/sim/input.ts";

type Control = keyof typeof Input;

const KEYS: Readonly<Record<string, Control>> = {
  ArrowUp: "throttle",
  KeyW: "throttle",
  ArrowDown: "brake",
  KeyS: "brake",
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
};

const isControl = (name: string | undefined): name is Control => name !== undefined && Object.hasOwn(Input, name);

/** Keyboard and touch controls folded into one input mask per tick. */
export const createInput = (touchRoot: HTMLElement, onFirstGesture: () => void) => {
  const keys = new Map<string, Control>();
  const touches = new Map<number, Control>();

  window.addEventListener("keydown", (event) => {
    const control = KEYS[event.code];
    if (control === undefined) return;
    event.preventDefault();
    onFirstGesture();
    keys.set(event.code, control);
  });
  window.addEventListener("keyup", (event) => {
    keys.delete(event.code);
  });
  window.addEventListener("blur", () => {
    for (const el of touchRoot.querySelectorAll(".held")) el.classList.remove("held");
    keys.clear();
    touches.clear();
  });

  const release = (event: PointerEvent) => {
    touches.delete(event.pointerId);
    if (event.target instanceof HTMLElement) event.target.classList.remove("held");
  };
  for (const button of touchRoot.querySelectorAll<HTMLElement>("[data-input]")) {
    const control = button.dataset.input;
    if (!isControl(control)) continue;
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      document.body.classList.add("touched");
      onFirstGesture();
      button.setPointerCapture(event.pointerId);
      touches.set(event.pointerId, control);
      button.classList.add("held");
    });
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("lostpointercapture", release);
    button.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  return {
    mask: (): number => {
      let mask = 0;
      for (const control of keys.values()) mask |= Input[control];
      for (const control of touches.values()) mask |= Input[control];
      return mask;
    },
  };
};
