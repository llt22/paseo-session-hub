import { useSyncExternalStore } from "react";

const MINUTE_MS = 60_000;
const POLL_MS = 15_000;

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let currentMinute = floorMinute(Date.now());

function floorMinute(ts: number): number {
  return Math.floor(ts / MINUTE_MS) * MINUTE_MS;
}

function tick(): void {
  const next = floorMinute(Date.now());
  if (next === currentMinute) return;
  currentMinute = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!timer) {
    currentMinute = floorMinute(Date.now());
    timer = setInterval(tick, POLL_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

function getSnapshot(): number {
  // 时钟停着时（没有订阅者）直接读当前分钟，同一分钟内返回值稳定。
  return timer ? currentMinute : floorMinute(Date.now());
}

/** 模块级分钟时钟：所有时间文本共用一个定时器，只有它们在分钟变化时重渲染。 */
export function useMinuteClock(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
